/** HTTP boundary: JSON framing, command validation and request cancellation. */
import { API_PREFIX, POST, INSPIRATION_REQUEST, apiPath, isRefineClientId, type PostEndpoint } from './api-routes.js'
import type { InspirationOutcome } from './inspiration.js'
import { ERR, type ImproveOutcome } from './orchestrate.js'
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
  startRefine(input: Record<string, unknown>, signal: AbortSignal, nativeInteractionAllowed: boolean, clientId: string | undefined): Promise<ImproveOutcome>
  inspiration(sessionId: string, more: boolean, signal: AbortSignal): Promise<InspirationOutcome>
  warn(message: string): void
}

export function createHttpRoute(ops: RouteOperations) {
  return {
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (req: HttpRequest, res: HttpResponse, peer?: { principal?: { kind?: string }; interactions?: string }) => {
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
      const reply = (payload: unknown): void => { if (!controller.signal.aborted) sendJson(res, 200, payload) }

      try {
        if (endpoint === POST.improve) {
          if (input.feedback !== undefined && (typeof input.feedback !== 'string' || input.feedback.trim() === '')) {
            reply(badBody('feedback must be a non-empty string when supplied'))
            return
          }
          const rawClientId = input.clientId
          const clientId = isRefineClientId(rawClientId) ? rawClientId : undefined
          if (rawClientId !== undefined && clientId === undefined) {
            reply(badBody('invalid refinement clientId'))
            return
          }
          const started = Date.now()
          // A caller must be admitted as the owner to put a card on a Session's composer.
          const outcome = await ops.startRefine(input, controller.signal, peer?.principal?.kind === 'owner' && peer.interactions === 'answer', clientId)
          if (!outcome.ok) ops.warn(outcome.code + ' (' + String(Date.now() - started) + 'ms): ' + outcome.message)
          reply(outcome)
          return
        }
        const sessionId = trimmedText(input.sessionId)
        if (sessionId === '' || !isOneOf(input.request, INSPIRATION_REQUESTS)) {
          reply(badBody('sessionId and a request of "get" or "more" are required'))
          return
        }
        const outcome = await ops.inspiration(sessionId, input.request === INSPIRATION_REQUEST.more, controller.signal)
        if (!outcome.ok && outcome.code !== ERR.ABORTED) ops.warn('inspiration ' + outcome.code + ': ' + outcome.message)
        reply(outcome)
      } catch (error) {
        if (controller.signal.aborted) return
        const message = errorMessage(error)
        ops.warn(message)
        sendJson(res, 200, { ok: false, code: ERR.UNKNOWN, message })
      }
    },
  }
}

function badBody(message: string): { ok: false; code: string; message: string } {
  return { ok: false, code: ERR.BAD_BODY, message }
}
