// Load the pinned upstream build for request-by-request comparison with the current build.
import { readFileSync } from 'node:fs'

const fixture = new URL('../fixtures/upstream-v1.0.1/', import.meta.url)

export function readBaselinePrompt(name) {
  return readFileSync(new URL(`prompts/${name}.md`, fixture), 'utf8')
}

/**
 * Translate only the retired follow-up-answer feature names in the pinned oracle into the
 * current vocabulary. This keeps behavioral differential tests useful without editing the
 * immutable upstream fixture or masking unrelated prompt/flow changes.
 */
export function normalizeBaselineFeatureNames(value) {
  if (Array.isArray(value)) return value.map(normalizeBaselineFeatureNames)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key === 'ideas' ? 'candidateAnswers' : key,
      normalizeBaselineFeatureNames(item),
    ]))
  }
  if (typeof value !== 'string') return value
  return value
    .replace(/# Ideas for a follow-up question \(Stardea\)/g, '# Completion: candidate answers for a follow-up question')
    .replace('While your follow-up questions are open, the user may ask you for ideas for answering one of them.', 'While your follow-up questions are open, the user may ask you for candidate answers to one of them.')
    .replace(/For an idea request/gi, 'For a candidate-answer request')
    .replace(/<stardea_request\b/gi, '<completion_request')
    .replace(/<\/stardea_request\s*>/gi, '</completion_request>')
    .replace(/<ideas>/gi, '<candidate_answers>')
    .replace(/<\/ideas>/gi, '</candidate_answers>')
    .replace(/<idea(?=\s|>)/gi, '<candidate_answer')
    .replace(/<\/idea>/gi, '</candidate_answer>')
    .replace(/Stardea\s*\(星念\)/gi, 'Complete')
    .replace(/Stardea/gi, 'Complete')
    .replace(/星念/g, '补全')
    .replace(/模型没有给出想法/g, '模型没有给出候选答案')
    .replace(/\bIdeas\b/g, 'Candidate answers')
    .replace(/\bideas\b/g, 'candidate answers')
    .replace(/\bIdea\b/g, 'Candidate answer')
    .replace(/\bidea\b/g, 'candidate answer')
    .replace(/\bcandidate answer request(s)?\b/gi, 'candidate-answer request$1')
    .replace(/(^|-)i(\d+)$/g, '$1answer-$2')
}

/** Compare prompt semantics while ignoring only Markdown line wrapping. */
export function normalizePromptText(value) {
  return normalizeBaselineFeatureNames(value).replace(/\s+/g, ' ').trim()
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
