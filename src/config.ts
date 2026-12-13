/**
 * Plugin configuration: schema, defaults, and defensive resolution.
 *
 * @module dsh-easy-prompt/config
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import {
  CONVERSATION_EFFORT_VALUES, DEFAULT_AUTO_INSPIRATION, DEFAULT_CONVERSATION_EFFORT, DEFAULT_LOOKUP_ROUNDS, DEFAULT_MAX_QUESTIONS, DEFAULT_MODE, DEFAULT_MODEL_SOURCE, DEFAULT_MULTI_DRAFTS_ENABLED, DEFAULT_REFINE_AND_SEND,
  DEFAULT_SHOW_SIDEBAR_REFINE_STATUS, DEFAULT_COMPLETION_ANSWERS, DEFAULT_COMPLETION_ROUNDS, DEFAULT_COMPLETION_WEB_SEARCH, MAX_LOOKUP_ROUNDS, MAX_COMPLETION_ANSWERS, MAX_COMPLETION_ROUNDS,
  MIN_LOOKUP_ROUNDS, MIN_MAX_QUESTIONS, MIN_COMPLETION_ANSWERS, MIN_COMPLETION_ROUNDS, MODE_VALUES, MODEL_SOURCE_VALUES, REFINE_SHORTCUT_PATTERN, SHORTCUT_DEFAULTS, SHOW_SIDEBAR_REFINE_STATUS_FIELD, isOneOf, type ConversationEffort, type Mode, type ModelSource,
} from './settings-fields.js'
import { asRecord, trimmedText } from './values.js'

export { DEFAULT_LOOKUP_ROUNDS, DEFAULT_MAX_QUESTIONS, MAX_LOOKUP_ROUNDS, MODE_VALUES, MODEL_SOURCE_VALUES, type Mode, type ModelSource }

/** Values the settings page edits; re-read on every request so a save applies at once. */
export interface LiveSettings {
  readonly mode: Mode
  readonly modelSource: ModelSource
  readonly conversationReasoningEffort: ConversationEffort
  /** Dedicated route; both empty unless the user picked one. */
  readonly provider: string
  readonly model: string
  /** Effort for the dedicated model; empty sends none (adapter default). */
  readonly reasoningEffort: string
  /** Most follow-up questions one refinement may ask about missing information. */
  readonly maxQuestions: number
  /** Most rounds of session search/read the rewrite may run; 0 turns its lookups off. */
  readonly sessionLookupRounds: number
  /** Maximum new candidate answers returned by one Completion click. */
  readonly completionAnswers: number
  /** Maximum lookup rounds per Completion click; 0 proposes answers without searching. */
  readonly completionRounds: number
  /** Whether Completion may search the web (through DSH's web search service). */
  readonly completionWebSearch: boolean
  /** Whether inspiration prompts are generated after every agent reply, without a click. */
  readonly autoInspiration: boolean
}

/** Light-mode length ceiling: the rewrite may reach this multiple of the draft. */
export const DEFAULT_LIGHT_MAX_RATIO = 2
/**
 * Standard-mode length ceiling. 0 = uncapped (user decision): restructuring a draft
 * that needed follow-up answers was refused too often; set a positive ratio to cap it.
 */
export const DEFAULT_STANDARD_MAX_RATIO = 0

/**
 * Defaults of the loader-only fields. The schema declares them and `resolveConfig` falls
 * back to them, so both read this one table.
 */
const DEFAULTS = Object.freeze({
  lightMaxRatio: DEFAULT_LIGHT_MAX_RATIO,
  standardMaxRatio: DEFAULT_STANDARD_MAX_RATIO,
  acceptanceCriteria: false,
  temperature: 0.3,
  // Output-token cap of one call. Reasoning models count their thinking against it, so a
  // small cap can be spent on thinking alone and the reply arrives with no text (seen on
  // opencode's deepseek-v4.1-flash-free at 8192). 32000 is that model's catalog output
  // limit; the host lowers it further when the context window leaves less room.
  maxTokens: 32000,
  timeoutMs: 180000,
  maxInputChars: 20000,
  contextTurns: 3,
  contextChars: 6000,
  smartContext: true,
  fidelityGate: true,
  lengthGate: true,
  // Legacy effort for conversation-model calls outside the refinement flow.
  reasoningEffort: 'low',
  logFailures: true,
})

/** Runtime configuration after defaults are applied. */
export interface ResolvedConfig {
  readonly defaultMode: Mode
  readonly lightMaxRatio: number
  readonly standardMaxRatio: number
  readonly acceptanceCriteria: boolean
  readonly temperature: number
  readonly maxTokens: number
  readonly timeoutMs: number
  readonly maxInputChars: number
  readonly contextTurns: number
  readonly contextChars: number
  readonly smartContext: boolean
  readonly fidelityGate: boolean
  readonly lengthGate: boolean
  readonly provider: string
  readonly model: string
  readonly reasoningEffort: string
  readonly logFailures: boolean
}

/** Loader schema — every key optional. `.volatile()` is what puts a field on the DSH settings page (0.2.0+). */
export const Config = z.object({
  defaultMode: z.union(MODE_VALUES).default(DEFAULT_MODE).volatile(),
  modelSource: z.union(MODEL_SOURCE_VALUES).default(DEFAULT_MODEL_SOURCE).volatile(),
  conversationReasoningEffort: z.union(CONVERSATION_EFFORT_VALUES).default(DEFAULT_CONVERSATION_EFFORT).volatile(),
  lightMaxRatio: z.number().default(DEFAULTS.lightMaxRatio),
  standardMaxRatio: z.number().default(DEFAULTS.standardMaxRatio),
  acceptanceCriteria: z.boolean().default(DEFAULTS.acceptanceCriteria),
  temperature: z.number().default(DEFAULTS.temperature),
  maxTokens: z.number().default(DEFAULTS.maxTokens),
  timeoutMs: z.number().default(DEFAULTS.timeoutMs),
  maxInputChars: z.number().default(DEFAULTS.maxInputChars),
  contextTurns: z.number().default(DEFAULTS.contextTurns),
  contextChars: z.number().default(DEFAULTS.contextChars),
  smartContext: z.boolean().default(DEFAULTS.smartContext),
  fidelityGate: z.boolean().default(DEFAULTS.fidelityGate),
  lengthGate: z.boolean().default(DEFAULTS.lengthGate),
  provider: z.string().default('').volatile(),
  model: z.string().default('').volatile(),
  dedicatedReasoningEffort: z.string().default('').volatile(),
  maxQuestions: z.natural().min(MIN_MAX_QUESTIONS).default(DEFAULT_MAX_QUESTIONS).volatile(),
  sessionLookupRounds: z.natural().max(MAX_LOOKUP_ROUNDS).default(DEFAULT_LOOKUP_ROUNDS).volatile(),
  completionAnswers: z.natural().min(MIN_COMPLETION_ANSWERS).max(MAX_COMPLETION_ANSWERS).default(DEFAULT_COMPLETION_ANSWERS).volatile(),
  completionRounds: z.natural().max(MAX_COMPLETION_ROUNDS).default(DEFAULT_COMPLETION_ROUNDS).volatile(),
  completionWebSearch: z.boolean().default(DEFAULT_COMPLETION_WEB_SEARCH).volatile(),
  autoInspiration: z.boolean().default(DEFAULT_AUTO_INSPIRATION).volatile(),
  multiDraftsEnabled: z.boolean().default(DEFAULT_MULTI_DRAFTS_ENABLED).volatile(),
  [SHOW_SIDEBAR_REFINE_STATUS_FIELD]: z.boolean().default(DEFAULT_SHOW_SIDEBAR_REFINE_STATUS).volatile(),
  refineAndSend: z.boolean().default(DEFAULT_REFINE_AND_SEND).volatile(),
  refineShortcut: z.string().pattern(REFINE_SHORTCUT_PATTERN).default(SHORTCUT_DEFAULTS.refineShortcut).volatile(),
  refineAndSendShortcut: z.string().pattern(REFINE_SHORTCUT_PATTERN).default(SHORTCUT_DEFAULTS.refineAndSendShortcut).volatile(),
  revertShortcut: z.string().pattern(REFINE_SHORTCUT_PATTERN).default(SHORTCUT_DEFAULTS.revertShortcut).volatile(),
  retryShortcut: z.string().pattern(REFINE_SHORTCUT_PATTERN).default(SHORTCUT_DEFAULTS.retryShortcut).volatile(),
  iterateShortcut: z.string().pattern(REFINE_SHORTCUT_PATTERN).default(SHORTCUT_DEFAULTS.iterateShortcut).volatile(),
  // Not a settings-page field: the client records here that the first-use window was shown or
  // dismissed. Volatile so the browser may write it through the same entry form as the mode; kept
  // in the profile because browser storage is per origin and the DSH Web origin's port changes on
  // every launch, which brought the window back after each restart.
  onboardingSeen: z.boolean().default(false).volatile(),
  reasoningEffort: z.string().default(DEFAULTS.reasoningEffort),
  logFailures: z.boolean().default(DEFAULTS.logFailures),
})

/** Read one field that may be a volatile reference (`.get()`) or a plain value. */
function live(value: unknown): unknown {
  return value !== null && typeof value === 'object' && typeof (value as { get?: unknown }).get === 'function'
    ? (value as { get(): unknown }).get()
    : value
}

/**
 * Resolve the settings-page fields at call time.
 *
 * @param raw - config as handed to `apply` (volatile references or plain values).
 * @returns the current mode, model source, and dedicated route.
 */
export function readLiveSettings(raw: unknown): LiveSettings {
  const c = asRecord(raw)
  const mode = live(c.defaultMode)
  const source = live(c.modelSource)
  const conversationEffort = live(c.conversationReasoningEffort)
  return {
    mode: isOneOf(mode, MODE_VALUES) ? mode : DEFAULT_MODE,
    modelSource: isOneOf(source, MODEL_SOURCE_VALUES) ? source : DEFAULT_MODEL_SOURCE,
    conversationReasoningEffort: isOneOf(conversationEffort, CONVERSATION_EFFORT_VALUES) ? conversationEffort : DEFAULT_CONVERSATION_EFFORT,
    provider: trimmedText(live(c.provider)),
    model: trimmedText(live(c.model)),
    reasoningEffort: trimmedText(live(c.dedicatedReasoningEffort)),
    maxQuestions: wholeInRange(live(c.maxQuestions), MIN_MAX_QUESTIONS, Infinity, DEFAULT_MAX_QUESTIONS),
    sessionLookupRounds: wholeInRange(live(c.sessionLookupRounds), MIN_LOOKUP_ROUNDS, MAX_LOOKUP_ROUNDS, DEFAULT_LOOKUP_ROUNDS),
    completionAnswers: wholeInRange(live(c.completionAnswers), MIN_COMPLETION_ANSWERS, MAX_COMPLETION_ANSWERS, DEFAULT_COMPLETION_ANSWERS),
    completionRounds: wholeInRange(live(c.completionRounds), MIN_COMPLETION_ROUNDS, MAX_COMPLETION_ROUNDS, DEFAULT_COMPLETION_ROUNDS),
    completionWebSearch: flag(live(c.completionWebSearch), DEFAULT_COMPLETION_WEB_SEARCH),
    autoInspiration: flag(live(c.autoInspiration), DEFAULT_AUTO_INSPIRATION),
  }
}

/** A whole number within the schema's bounds, else the default (a hand-edited file may hold anything). */
function wholeInRange(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

function positive(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

function nonNegative(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/**
 * Apply defaults and reject nonsense without ever throwing at the user.
 *
 * A misconfigured plugin must still load: every field falls back independently.
 *
 * @param raw - config as handed to `apply` by the loader (possibly undefined).
 * @returns a complete, safe configuration.
 */
export function resolveConfig(raw: unknown): ResolvedConfig {
  const c = asRecord(raw)
  // The settings-page fields have one resolver; this snapshot only mirrors it.
  const settings = readLiveSettings(raw)
  const effort = trimmedText(c.reasoningEffort)
  return {
    defaultMode: settings.mode,
    lightMaxRatio: nonNegative(c.lightMaxRatio, DEFAULTS.lightMaxRatio),
    standardMaxRatio: nonNegative(c.standardMaxRatio, DEFAULTS.standardMaxRatio),
    acceptanceCriteria: flag(c.acceptanceCriteria, DEFAULTS.acceptanceCriteria),
    temperature: nonNegative(c.temperature, DEFAULTS.temperature),
    maxTokens: positive(c.maxTokens, DEFAULTS.maxTokens),
    timeoutMs: positive(c.timeoutMs, DEFAULTS.timeoutMs),
    maxInputChars: positive(c.maxInputChars, DEFAULTS.maxInputChars),
    contextTurns: nonNegative(c.contextTurns, DEFAULTS.contextTurns),
    contextChars: nonNegative(c.contextChars, DEFAULTS.contextChars),
    smartContext: flag(c.smartContext, DEFAULTS.smartContext),
    fidelityGate: flag(c.fidelityGate, DEFAULTS.fidelityGate),
    lengthGate: flag(c.lengthGate, DEFAULTS.lengthGate),
    provider: settings.provider,
    model: settings.model,
    reasoningEffort: effort !== '' ? effort : DEFAULTS.reasoningEffort,
    logFailures: flag(c.logFailures, DEFAULTS.logFailures),
  }
}

/** Ceiling for one mode. Light has its own; every restructuring mode (standard, detailed) shares standard's. */
export function maxRatioFor(config: ResolvedConfig, mode: Mode): number {
  return mode === 'light' ? config.lightMaxRatio : config.standardMaxRatio
}

/** `$DSH_HOME` (honouring an explicit env var) — web processes can disagree with homedir(). */
export function dshHome(): string {
  const fromEnv = process.env.DSH_HOME
  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : join(homedir(), '.dsh')
}
