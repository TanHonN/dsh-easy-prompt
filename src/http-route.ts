/** HTTP boundary: JSON framing, command validation and request cancellation. */
import { API_PREFIX, POST, INSPIRATION_REQUEST, apiPath, type PostEndpoint } from './api-routes.js'
import { NO_RUN, type Exchange, type FollowUpDesk } from './follow-up.js'
import type { InspirationOutcome } from './inspiration.js'
import { ERR } from './orchestrate.js'
import type { SeamAnswer } from './questions.js'
import { isOneOf } from './settings-fields.js'
import { asRecord, errorMessage, trimmedText } from './values.js'

const POST_ENDPOINTS = Object.values(POST)
const INSPIRATION_REQUESTS = Object.values(INSPIRATION_REQUEST)

function matches(url: string, endpoint: PostEndpoint | 'config'): boolean {
  const path = apiPath(endpoint)
  return url === path || url === path + '/'
}

/** Request body cap without images; the composer limit is far lower, this only stops abuse. */
const MAX_TEXT_BODY_BYTES = 512 * 1024

/** Encoded size per raw byte in base64 (4 characters per 3 bytes). */
const BASE64_EXPANSION = 4 / 3

/**
 * Body cap for a request that may carry the draft's images as base64: the host's own
 * per-message image limit (what the composer can send at all), expanded by base64.
 */
function maxBodyBytes(images: number | undefined): number {
  return typeof images === 'number' && Number.isFinite(images) && images > 0
    ? MAX_TEXT_BODY_BYTES + Math.ceil(images * BASE64_EXPANSION)
    : MAX_TEXT_BODY_BYTES
}

interface HttpRequest {
  method?: string
  url?: string
  on(event: string, listener: (...args: unknown[]) => void): unknown
}

interface HttpResponse {
  writeHead(status: number, headers?: Record<string, string>): unknown
  end(body?: string): unknown
  on(event: string, listener: (...args: unknown[]) => void): unknown
  readonly writableEnded?: boolean
}

function sendJson(res: HttpResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

function readBody(req: HttpRequest, maxBytes: number, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted()
  let abort: () => void
  return new Promise<string>((resolve, reject) => {
    let size = 0
    let failed = false
    const chunks: Buffer[] = []
    function fail(error: unknown): void {
      if (failed) return
      failed = true
      chunks.length = 0
      reject(error)
    }
    abort = () => fail(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    req.on('data', (...args: unknown[]) => {
      if (failed) return
      const chunk = args[0] as Buffer
      size += chunk.length
      if (size > maxBytes) { fail(new Error('body too large')); return }
      chunks.push(chunk)
    })
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks).toString('utf8')) })
    req.on('error', (error: unknown) => { fail(error instanceof Error ? error : new Error(String(error))) })
  }).finally(() => { signal.removeEventListener('abort', abort) })
}

interface RouteOperations {
  publicConfig(): unknown
  maxImageBytes(): number | undefined
  startRefine(input: Record<string, unknown>, signal: AbortSignal): Promise<Exchange>
  desk: Pick<FollowUpDesk, 'answer' | 'cancel' | 'completion'>
  inspiration(sessionId: string, more: boolean, signal: AbortSignal): Promise<InspirationOutcome>
  warn(message: string): void
}

export function createHttpRoute(ops: RouteOperations) {
  /** The JSON reply for one exchange; every refusal is logged with how long the request took. */
  function exchangePayload(exchange: Exchange, started: number): unknown {
    if (exchange.kind === 'ask') return { ok: true, ask: { runId: exchange.runId, questions: exchange.questions.map(({ id, question }) => ({ id, question })) } }
    if (!exchange.outcome.ok) ops.warn(exchange.outcome.code + ' (' + String(Date.now() - started) + 'ms): ' + exchange.outcome.message)
    return exchange.outcome
  }

  return {
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (req: HttpRequest, res: HttpResponse) => {
      const url = typeof req.url === 'string' ? req.url : ''
      if (req.method === 'GET' && matches(url, 'config')) {
        sendJson(res, 200, ops.publicConfig())
        return
      }
      const endpoint = POST_ENDPOINTS.find((candidate) => matches(url, candidate))
      if (endpoint === undefined) {
        sendJson(res, 404, { ok: false, code: ERR.UNKNOWN, message: 'unknown route: ' + url })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, code: ERR.UNKNOWN, message: 'POST required' })
        return
      }

      // A disconnect cancels both an unfinished upload and subsequent model work.
      const controller = new AbortController()
      res.on('close', () => {
        if (res.writableEnded !== true) controller.abort()
      })
      let body: unknown
      try {
        body = JSON.parse(await readBody(req, maxBodyBytes(ops.maxImageBytes()), controller.signal)) as unknown
      } catch (error) {
        if (!controller.signal.aborted) {
          sendJson(res, 400, { ok: false, code: ERR.BAD_BODY, message: error instanceof Error ? error.message : 'invalid JSON' })
        }
        return
      }
      if (controller.signal.aborted) return
      const input = asRecord(body)
      const started = Date.now()
      const reply = (payload: unknown): void => { if (!controller.signal.aborted) sendJson(res, 200, payload) }

      try {
        switch (endpoint) {
          case POST.improve: {
            const exchange = await ops.startRefine(input, controller.signal)
            // Questions nobody received can never be answered: end that refinement now.
            if (controller.signal.aborted && exchange.kind === 'ask') ops.desk.cancel(exchange.runId)
            reply(exchangePayload(exchange, started))
            return
          }
          case POST.completion: {
            const runId = trimmedText(input.runId)
            const questionId = trimmedText(input.questionId)
            if (runId === '' || questionId === '') { reply(badBody(BAD_BODY_MESSAGE.completion)); return }
            reply(await ops.desk.completion(runId, questionId, controller.signal))
            return
          }
          case POST.answer: {
            const runId = trimmedText(input.runId)
            if (runId === '' || !Array.isArray(input.answers)) { reply(badBody(BAD_BODY_MESSAGE.answer)); return }
            // Entries are read field by field downstream; anything but an object is no answer.
            const items = (input.answers as unknown[]).filter((item) => item !== null && typeof item === 'object')
            const next = ops.desk.answer(runId, { answers: items as SeamAnswer['answers'] }, controller.signal)
            reply(next !== undefined ? exchangePayload(await next, started) : NO_RUN)
            return
          }
          case POST.inspiration: {
            const sessionId = trimmedText(input.sessionId)
            if (sessionId === '' || !isOneOf(input.request, INSPIRATION_REQUESTS)) { reply(badBody(BAD_BODY_MESSAGE.inspiration)); return }
            const outcome = await ops.inspiration(sessionId, input.request === INSPIRATION_REQUEST.more, controller.signal)
            if (!outcome.ok && outcome.code !== ERR.ABORTED) ops.warn('inspiration ' + outcome.code + ': ' + outcome.message)
            reply(outcome)
            return
          }
          case POST.cancel: {
            const runId = trimmedText(input.runId)
            if (runId === '') { reply(badBody(BAD_BODY_MESSAGE.cancel)); return }
            reply(ops.desk.cancel(runId) ? { ok: true } : NO_RUN)
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return
        const message = errorMessage(error)
        ops.warn(message)
        sendJson(res, 200, { ok: false, code: ERR.UNKNOWN, message })
      }
    },
  }
}

/** What a follow-up request body is missing. */
const BAD_BODY_MESSAGE = Object.freeze({
  completion: 'runId and questionId are required',
  answer: 'runId and an answers array are required',
  cancel: 'runId is required',
  inspiration: 'sessionId and a request of "get" or "more" are required',
})

function badBody(message: string): { ok: false; code: string; message: string } {
  return { ok: false, code: ERR.BAD_BODY, message }
}
