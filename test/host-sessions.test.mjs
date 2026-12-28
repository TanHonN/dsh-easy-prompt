import assert from 'node:assert/strict'
import test from 'node:test'
import { hostSessions } from '../lib/host-sessions.js'

test('the session model reader sees late services, prefers a pending pick and falls back to the last used model', () => {
  const services = new Map()
  const reader = hostSessions((name) => services.get(name))
  assert.equal(reader.conversationModel('s'), undefined)

  const session = {}
  const pending = { provider: 'p', model: 'pending' }
  const lastUsed = { provider: 'p', model: 'last' }
  const selection = { pending, lastUsed }
  services.set('sessions', { get: (id) => id === 's' ? session : undefined })
  services.set('sessionProjections', { stateOf: (owner, key) => {
    assert.strictEqual(owner, session)
    assert.equal(key, 'modelSelection')
    return selection
  } })
  assert.deepEqual(reader.conversationModel('s'), pending)
  selection.pending = null
  assert.deepEqual(reader.conversationModel('s'), lastUsed)
  assert.equal(reader.conversationModel('missing'), undefined)
  services.delete('sessionProjections')
  assert.equal(reader.conversationModel('s'), undefined)
})

test('lookups prefer the full log, fall back to live messages on query failure, and tolerate absent services', async () => {
  const live = [{ role: 'user', content: 'live' }]
  const logged = { role: 'user', content: 'before compaction' }
  const services = new Map([
    ['sessions', { get: () => ({ deriveMessages: () => live }) }],
    ['sessionQuery', { readSession: async (id) => {
      assert.equal(id, 's')
      return { events: [{ type: 'user/message', data: logged }] }
    } }],
  ])
  const reader = hostSessions((name) => services.get(name))
  assert.deepEqual(await reader.sessionMessages('s'), { messages: [logged], source: 'log' })
  services.set('sessionQuery', { readSession: async () => { throw new Error('unavailable') } })
  const fallback = await reader.sessionMessages('s')
  assert.strictEqual(fallback.messages, live)
  assert.equal(fallback.source, undefined)
  services.delete('sessionQuery')
  assert.deepEqual(await reader.sessionMessages('s'), { messages: live, source: 'live' })
  services.clear()
  assert.deepEqual(await reader.sessionMessages('s'), { messages: undefined, source: undefined })
})
