// Scripted models and HTTP route fixture for current refinement rounds.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { apply } from '../../lib/index.js'

/** A step is a reply string or an object with text, usage, tools, an error, or an abort controller. */
export function stubLlm(script) {
  const calls = []
  return {
    calls,
    stream(options) {
      calls.push(JSON.parse(JSON.stringify(options)))
      const step = script.shift() ?? ''
      return (async function* () {
        if (step.throw !== undefined) throw new Error(step.throw)
        if (step.abort !== undefined) { step.abort.abort(); return }
        const text = typeof step === 'string' ? step : step.text ?? ''
        if (text !== '') yield { type: 'text-delta', index: 0, text }
        for (const [i, { id, name, args }] of (step.tools ?? []).entries()) {
          const index = i + 1
          const raw = JSON.stringify(args)
          yield { type: 'tool-call-delta', index, id, name, argumentsDelta: raw }
          yield { type: 'block-end', index, block: { type: 'tool-call', id, name, arguments: raw } }
        }
        if (step.usage !== undefined) yield { type: 'usage', usage: step.usage }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
}

export const API = '/dsh-easy-prompt/api'

/** Apply the plugin with stub host services and a scripted model. */
export function mountRoute({ raw = {}, script = [], services: extra } = {}) {
  const llm = stubLlm(script)
  const routes = []
  const services = { llm, agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) }, ...extra }
  const ctx = {
    ...services,
    logger: { warn() {}, error() {}, info() {}, debug() {} },
    on() {},
    effect(fn) { return fn() },
    get: (name) => services[name],
    webServer: { register(route) { routes.push(route); return () => {} } },
  }
  apply(ctx, raw)
  assert.equal(routes.length, 1, 'the plugin registers one route')
  return { route: routes[0], llm }
}

/** POST a JSON body to one endpoint of the route. */
export function post(route, endpoint, payload, { peer, signal } = {}) {
  const req = new EventEmitter()
  req.method = 'POST'
  req.url = API + '/' + endpoint
  req.headers = { 'content-type': 'application/json' }
  const res = new EventEmitter()
  const reply = { status: 0, json: null }
  res.writableEnded = false
  res.writeHead = (status) => { reply.status = status; return res }
  res.end = (text) => { res.writableEnded = true; res.writableFinished = true; reply.json = typeof text === 'string' && text !== '' ? JSON.parse(text) : null }
  const disconnect = () => res.emit('close')
  signal?.addEventListener('abort', disconnect, { once: true })
  const done = Promise.resolve(route.handler(req, res, peer)).then(() => reply)
    .finally(() => signal?.removeEventListener('abort', disconnect))
  req.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'))
  req.emit('end')
  return done
}
