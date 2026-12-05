import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { hostSessions } from '../lib/host-sessions.js'
import { KNOWLEDGE_FILE } from '../lib/workspace-knowledge.js'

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
  assert.deepEqual(await reader.sessionMessages('s'), [logged])
  services.set('sessionQuery', { readSession: async () => { throw new Error('unavailable') } })
  assert.strictEqual(await reader.sessionMessages('s'), live)
  services.clear()
  assert.deepEqual(await reader.sessionMessages('s'), [])
})

test('workspace knowledge follows the session header and never exposes a write operation', async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), 'smarter-prompt-sessions-'))
  t.after(() => rm(workspace, { recursive: true, force: true }))
  await writeFile(join(workspace, KNOWLEDGE_FILE), 'from creation directory')
  const session = { header: { cwd: workspace }, cwd: join(workspace, 'other-directory') }
  const sessions = { get: (id) => id === 's' ? session : undefined }
  const reader = hostSessions((name) => name === 'sessions' ? sessions : undefined)
  const notes = reader.knowledge('s')
  assert.equal(await notes.read(), 'from creation directory')
  assert.equal(notes.write, undefined)
  assert.equal(reader.knowledge('missing'), undefined)
  session.header.cwd = ''
  assert.equal(reader.knowledge('s'), undefined)
})
