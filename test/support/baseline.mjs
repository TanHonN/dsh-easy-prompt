// Load the pinned upstream build for request-by-request comparison with the current build.
import { readFileSync } from 'node:fs'

const fixture = new URL('../fixtures/upstream-v1.0.1/', import.meta.url)

export function readBaselinePrompt(name) {
  return readFileSync(new URL(`prompts/${name}.md`, fixture), 'utf8')
}

export async function loadBaseline() {
  const load = (name) => import(new URL(`lib/${name}.js`, fixture).href)
  const [orchestrate, config, prompts, memory] = await Promise.all([
    load('orchestrate'), load('config'), load('prompts'), load('answer-memory'),
  ])
  return {
    improveDraft: orchestrate.improveDraft,
    resolveConfig: config.resolveConfig,
    buildSystemPrompt: prompts.buildSystemPrompt,
    modePrompt: prompts.modePrompt,
    AnswerMemory: memory.AnswerMemory,
  }
}
