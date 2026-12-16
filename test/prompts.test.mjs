import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { answersPrompt, buildSystemPrompt, disciplinePrompt, modePrompt, questionsPrompt } from '../lib/prompts.js'

/** Isolate user overrides from the developer's actual DSH profile. */
function promptHome(t) {
  const area = fileURLToPath(new URL('../.tmp/verification/', import.meta.url))
  mkdirSync(area, { recursive: true })
  const prefix = join(area, 'test-prompt-home-')
  const home = mkdtempSync(prefix)
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    assert.ok(home.startsWith(prefix) && dirname(home) + sep === area)
    rmSync(home, { recursive: true })
  })
  return (name, text) => {
    const target = join(home, 'dsh-easy-prompt', 'prompts', name + '.md')
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, text, 'utf8')
  }
}

test('each mode combines its own packaged rules with shared discipline, and follow-up uses native tools', (t) => {
  promptHome(t)
  const modes = ['standard', 'plan', 'argument']
  const rules = modes.map((mode) => readFileSync(new URL('../prompts/new/' + mode + '.md', import.meta.url), 'utf8').trim())
  for (const [i, mode] of modes.entries()) {
    assert.ok(rules[i], `${mode} ships a nonempty template`)
    assert.equal(modePrompt(mode), rules[i])
    const system = buildSystemPrompt(mode)
    assert.ok(system.includes(disciplinePrompt()))
    assert.ok(system.includes(rules[i]))
    for (const other of rules.filter((_, j) => j !== i)) assert.ok(!system.includes(other))
  }
  const questionSource = readFileSync(new URL('../prompts/new/questions.md', import.meta.url), 'utf8').trim()
  const answerSource = readFileSync(new URL('../prompts/new/answers.md', import.meta.url), 'utf8').trim()
  assert.match(questionSource, /`ask_user_question`/)
  assert.equal(questionsPrompt(5), questionSource.replaceAll('{{maxQuestions}}', '5'))
  assert.match(answerSource, /without delegation/)
  assert.equal(answersPrompt(), answerSource)
})

test('current overrides keep the same path; retired overrides are ignored and a blank override is intentional', (t) => {
  const override = promptHome(t)
  const packaged = readFileSync(new URL('../prompts/new/standard.md', import.meta.url), 'utf8').trim()
  override('standard', 'root override')
  override('legacy/standard', 'legacy directory override')
  assert.equal(modePrompt('standard'), packaged)
  override('new/standard', '\n new directory override \n')
  assert.equal(modePrompt('standard'), 'new directory override')
  override('new/standard', ' \n ')
  assert.equal(modePrompt('standard'), '')
})

test('a blank shared override falls back to the packaged prompt', (t) => {
  const override = promptHome(t)
  const packaged = readFileSync(new URL('../prompts/discipline.md', import.meta.url), 'utf8').trim()
  override('discipline', ' \n ')
  assert.equal(disciplinePrompt(), packaged)
  override('discipline', ' \n shared override \n ')
  assert.equal(disciplinePrompt(), 'shared override')
})
