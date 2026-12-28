/**
 * dsh-easy-prompt — client half.
 *
 * Slot entries:
 * - `conversation.input.right` — the sparkle button in the composer tool row.
 * - `conversation.input.dock` — the inspiration prompts panel (empty composer), in the composer
 *   itself above its card, like the host's message queue: it takes layout space, so the transcript
 *   is pushed up rather than covered.
 * - `conversation.input.overlay` — the floating "improved · certificate" bubble, and the
 *   first-use window that explains the star's mode slide. The host pins this slot's anchor at
 *   zero height to the top edge of the composer card, so neither takes layout space (the
 *   `conversation.input.dock` row the bubble used to sit in did).
 * - `sidebar.session.row.trailing` — the owning session's refine activity, on hosts with a row
 *   slot.
 * - `plugins.bundle.config` — the settings section, on hosts that serve settings forms.
 *
 * Slot contract verified against @deepseek-ai/dsh-client-ui-conversation 0.1.5-rc.1:
 * a session-scoped entry receives `useInput` + `inputActions` (the standard session
 * props) plus whatever `inject` adds — here the `sessionId` used for session-local mode and draft state.
 *
 * @module dsh-easy-prompt/client
 */

import React from 'react'
import { NATIVE_QUESTION_ID_PREFIX } from '../api-routes.js'
import { ImproveButton } from './composer-button.js'
import { OnboardingWindow } from './mode-views.js'
import { SidebarRefineActivity, StatusBar } from './status-views.js'
import { InspirationPopover } from './inspiration-panel.js'
import { DraftListPanel, type DraftListPanelProps } from './draft-list.js'
import { releaseParkedDraftAttachments } from './drafts.js'
import { hostModule } from './host-modules.js'
import { NS, en, zh, type TFn } from './locales.js'
import { provideModeForm } from './mode-state.js'
import { mountSidebarNavigation, type SessionNavigationFace } from './sidebar-navigation.js'
import { revokeAllSendIntents, setNativeQuestions } from './store.js'
import { STYLE_ATTR, css } from './styles.js'
import { ENTRY_ID, PACKAGE_NAME, SETTINGS_STATE_SOURCE, settingsSection, type CatalogGroup, type Primitives } from './settings.js'
import { SettingsSection } from './settings-view.js'

/** Required client services. */
export const inject = ['slots', 'locale']

/**
 * Host primitives module the settings section renders with. Loaded through the module
 * loader's `require` at apply time (see tsdown externals), never bundled.
 */
const PRIMITIVES_MODULE = '@deepseek-ai/dsh-client-ui-primitives'

/** Services the settings section needs; read with ctx.get so hosts without them still run the button. */
interface ConfigFormsFace {
  get(entryId: string): unknown
  whileServed(namespaces: readonly string[], register: () => () => void): () => void
}
type InputServiceBridge = Pick<DraftListPanelProps, 'sessionInput' | 'inputTriggers'>
type SessionScopeFace = object
interface SessionsFace { scope(sessionId: string): SessionScopeFace | undefined }
interface InputTriggersFace {
  sessionOf(context: SessionScopeFace): NonNullable<InputServiceBridge['inputTriggers']>
}
interface ConversationFace {
  serializeDraftAttachments?: (ids: readonly string[]) => Promise<{ attachments?: readonly unknown[] }>
  /** Releases browser-owned draft bytes when the plugin relinquishes parked drafts. */
  releaseDraftAttachment?: (id: string) => void
  input?: { for(context: SessionScopeFace): NonNullable<InputServiceBridge['sessionInput']> }
}

interface RemoteFace {
  $on?: (event: string, listener: () => void) => () => void
}
type ReadCatalog = () => Promise<{ ok: boolean; value?: { groups?: readonly CatalogGroup[] } }>
interface RemoteModelsFace { catalog?: ReadCatalog }

interface LocaleFace {
  register(namespace: string, dicts: { zh: Record<string, string>; en: Record<string, string> }): () => void
  bind(namespace: string): TFn
}

interface SlotsFace {
  inject(seat: string, fn: () => unknown): unknown
  register(options: {
    name: string
    id?: string
    priority?: number
    order?: number
    locale?: string
    /** Keyed slots (`plugins.bundle.config`) address the entry by key. */
    key?: string
    inject?: (sessionId: string) => unknown
  }, component: unknown): unknown
}

/** The slice of the host `uiSession` service (`@deepseek-ai/dsh-client-ui-session`) used here. */
interface UiSessionFace extends SessionNavigationFace {
  pendingInteractions?: {
    getSnapshot(): ReadonlyMap<string, { kind?: string; questions?: readonly { id?: string }[] }>
    subscribe(listener: () => void): () => void
  }
}

interface ClientContext {
  slots: SlotsFace
  locale?: LocaleFace
  effect(fn: () => unknown | (() => void), label?: string): void
  get?(name: string): unknown
  /** Cordis: run `apply` once every named service is provided, and undo it when one goes. */
  inject?(services: readonly string[], apply: (inner: ClientContext & Record<string, unknown>) => unknown): unknown
}

/** Host service that serves plugin settings forms (`@deepseek-ai/dsh-client-ui-settings`). */
const CONFIG_FORMS_SERVICE = 'configForms'

/**
 * Host service exposing the composer seat's pending interactions. Not a plugin dependency:
 * the composer button must remain available even without native question observation.
 */
const UI_SESSION_SERVICE = 'uiSession'

/** Host slots this plugin fills. */
const SLOT = Object.freeze({
  button: 'conversation.input.right',
  bar: 'conversation.input.overlay',
  dock: 'conversation.input.dock',
  sidebarActivity: 'sidebar.session.row.trailing',
  settings: 'plugins.bundle.config',
})

/** Entry id of the inspiration prompts popover in the overlay slot. */
const INSPIRATION_ENTRY_ID = 'dsh-easy-prompt-inspiration'

/** Entry id of the first-use window in the overlay slot. */
const ONBOARDING_ENTRY_ID = 'dsh-easy-prompt-onboarding'

/** Order of both composer entries within their slots: just before the host's submit action. */
const COMPOSER_ORDER = 40

/**
 * Register one session-scoped composer entry for the plugin's lifetime. A failed
 * registration is logged and leaves the rest of the plugin running.
 *
 * @param ctx - the plugin context that owns the registration.
 * @param slot - the slot name.
 * @param id - the entry id.
 * @param inject - extra props for the entry, per session.
 * @param render - the entry component.
 * @param label - the effect label.
 * @param logName - how the failure log names the entry.
 */
function registerComposerEntry(
  ctx: ClientContext,
  slot: string,
  id: string,
  inject: (sessionId: string) => unknown,
  render: (props: SlotProps) => unknown,
  label: string,
  logName: string,
): void {
  registerSlotEntry(ctx, { name: slot, id, order: COMPOSER_ORDER, locale: NS, inject }, render, label, logName)
}

/**
 * Register one slot entry while `ctx` lives. A failed registration is logged and leaves the
 * rest of the plugin running.
 *
 * @param ctx - the context that owns the registration.
 * @param options - the entry's registration options; `name` is the slot.
 * @param render - the entry component.
 * @param label - the effect label.
 * @param logName - how the failure log names the entry.
 */
function registerSlotEntry(
  ctx: ClientContext,
  options: Parameters<SlotsFace['register']>[0],
  render: (props: SlotProps) => unknown,
  label: string,
  logName: string,
): void {
  ctx.effect(() => {
    try {
      return ctx.slots.inject(options.name, function* () {
        yield ctx.slots.register(options, render)
      })
    } catch (error) {
      console.error('[dsh-easy-prompt] ' + logName + ' slot registration failed', error)
      return () => {}
    }
  }, 'dsh-easy-prompt: ' + label)
}

/** Observe the native seat without registering a replacement composer. */
function mountNativeQuestions(ctx: ClientContext, uiSession: UiSessionFace | undefined): void {
  const source = uiSession?.pendingInteractions
  if (typeof source?.getSnapshot !== 'function' || typeof source.subscribe !== 'function') return
  ctx.effect(() => {
    const sync = (): void => {
      const sessions = new Set<string>()
      for (const [sessionId, pending] of source.getSnapshot()) {
        if (pending.kind === 'question' && pending.questions?.some(({ id }) => typeof id === 'string' && id.startsWith(NATIVE_QUESTION_ID_PREFIX))) {
          sessions.add(sessionId)
        }
      }
      setNativeQuestions(sessions, true)
    }
    const stop = source.subscribe(sync)
    sync()
    return () => { stop(); setNativeQuestions(new Set(), false) }
  }, 'dsh-easy-prompt: observe native questions')
}

function loadPrimitives(): Primitives | undefined {
  const mod = hostModule(PRIMITIVES_MODULE) as Partial<Primitives> | undefined
  return mod !== undefined && typeof mod.SettingsFormModel === 'function' && typeof mod.SettingsForm === 'function'
    && typeof mod.SegmentedControl === 'function' && typeof mod.Switch === 'function' && typeof mod.settingsTextField === 'function'
    && typeof mod.settingsNumberField === 'function'
    ? mod as Primitives
    : undefined
}

type SlotProps = Record<string, unknown> & { sessionId?: string }

function sessionScope(ctx: ClientContext, sessionId: string): SessionScopeFace | undefined {
  return (ctx.get?.('sessions') as SessionsFace | undefined)?.scope(sessionId)
}

function sessionInputFor(ctx: ClientContext, scoped: SessionScopeFace): InputServiceBridge['sessionInput'] {
  return (ctx.get?.('conversation') as ConversationFace | undefined)?.input?.for(scoped)
}

/** Resolve session services through the scope the composer already owns. */
function inputBridge(ctx: ClientContext, sessionId: string): InputServiceBridge {
  const scoped = sessionScope(ctx, sessionId)
  if (scoped === undefined) return {}
  const sessionInput = sessionInputFor(ctx, scoped)
  const inputTriggers = (ctx.get?.('inputTriggers') as InputTriggersFace | undefined)?.sessionOf(scoped)
  return {
    ...(sessionInput === undefined ? {} : { sessionInput }),
    ...(inputTriggers === undefined ? {} : { inputTriggers }),
  }
}

/**
 * Attach the client half.
 *
 * @param ctx - client context carrying `slots` and `locale`.
 */
export function apply(ctx: ClientContext): void {
  // Fallback lookup: the UI must render something even if locale registration failed.
  let t: TFn = (key: string) => (en[key] !== undefined ? en[key]! : key)

  ctx.effect(() => {
    if (typeof document === 'undefined') return undefined
    document.querySelectorAll('style[data-plugin="' + STYLE_ATTR + '"]').forEach((node) => { node.remove() })
    const style = document.createElement('style')
    style.dataset.plugin = STYLE_ATTR
    style.textContent = css
    document.head.appendChild(style)
    return () => { style.remove() }
  }, 'dsh-easy-prompt: styles')

  if (ctx.locale !== undefined) {
    ctx.effect(() => ctx.locale!.register(NS, { zh, en }), 'dsh-easy-prompt: locale')
    try {
      t = ctx.locale.bind(NS)
    } catch (error) {
      console.error('[dsh-easy-prompt] locale bind failed; using the built-in English copy', error)
    }
  } else {
    console.error('[dsh-easy-prompt] no locale service; using the built-in English copy')
  }

  if (ctx.slots === undefined) {
    console.error('[dsh-easy-prompt] no slots service; composer entries not registered')
    return
  }

  // A Session's input can outlive this client plugin. Only ordinary navigation may keep its send.
  ctx.effect(() => revokeAllSendIntents, 'dsh-easy-prompt: revoke sends on client unload')

  // Parked attachments stay owned by their drafts while the plugin is mounted;
  // release only inactive ones when this client half is unloaded. The active
  // draft remains owned by DSH's native composer.
  ctx.effect(() => () => {
    const conversation = ctx.get?.('conversation') as ConversationFace | undefined
    if (typeof conversation?.releaseDraftAttachment === 'function') {
      releaseParkedDraftAttachments((id) => conversation.releaseDraftAttachment!(id))
    }
  }, 'dsh-easy-prompt: parked attachment cleanup')

  // Draft attachments in the wire form the host's own commands receive. The service is
  // read at call time and never injected: a host without it still gets the button.
  const serializeAttachments = async (ids: readonly string[]): Promise<readonly unknown[]> => {
    const conversation = ctx.get?.('conversation') as ConversationFace | undefined
    if (typeof conversation?.serializeDraftAttachments !== 'function') return []
    return (await conversation.serializeDraftAttachments(ids)).attachments ?? []
  }

  // Composer tool row: the sparkle button, immediately before the submit action.
  registerComposerEntry(ctx, SLOT.button, 'dsh-easy-prompt-button',
    (sessionId) => {
      const scope = sessionScope(ctx, sessionId)
      return { sessionId, serializeAttachments, inputSource: scope === undefined ? undefined : sessionInputFor(ctx, scope) }
    },
    (slotProps) => React.createElement(ImproveButton, Object.assign({}, slotProps, { t }) as never),
    'composer button', 'button')

  // Floating over the transcript, just above the composer card: the certificate bubble.
  registerComposerEntry(ctx, SLOT.bar, 'dsh-easy-prompt-bar',
    (sessionId) => ({ sessionId }),
    (slotProps) => {
      const sessionId = typeof slotProps?.sessionId === 'string' ? slotProps.sessionId : undefined
      // Reset the exit animation when this slot is reused for another session.
      return React.createElement(StatusBar, { key: sessionId, sessionId, t })
    },
    'status bar', 'status bar')

  // Session drafts are previews and actions; the one native composer remains the only editor.
  registerSlotEntry(ctx, { name: SLOT.dock, id: 'dsh-easy-prompt-drafts', order: 35, locale: NS,
    inject: (sessionId) => ({ sessionId, ...inputBridge(ctx, sessionId) }),
  }, (slotProps) => React.createElement(DraftListPanel, Object.assign({}, slotProps, { t }) as never),
  'draft list', 'draft list')

  // In the composer, above its card: the inspiration prompts. A dock entry rather than an overlay
  // (user decision): the panel must push the messages up, not cover them. The chat view follows the
  // composer seat's height, so a reader at the end of the messages stays there as it opens.
  registerComposerEntry(ctx, SLOT.dock, INSPIRATION_ENTRY_ID,
    (sessionId) => ({ sessionId }),
    (slotProps) => React.createElement(InspirationPopover, {
      sessionId: slotProps !== undefined && typeof slotProps.sessionId === 'string' ? slotProps.sessionId : undefined,
      t,
    } as never),
    'inspiration prompts', 'inspiration prompts')

  // A root list slot: use the row's owner props, not the active composer or a session binding.
  registerSlotEntry(ctx, { name: SLOT.sidebarActivity, id: 'dsh-easy-prompt-sidebar-activity', locale: NS },
    ({ sessionId }) => typeof sessionId === 'string' && sessionId !== ''
      ? React.createElement(SidebarRefineActivity, { sessionId, t })
      : null,
    'sidebar refine activity', 'sidebar refine activity')

  // The native card observer is optional; the composer never waits for uiSession.
  const uiSession = (owner: ClientContext): UiSessionFace | undefined => owner.get?.(UI_SESSION_SERVICE) as UiSessionFace | undefined
  if (typeof ctx.inject === 'function') {
    ctx.inject([UI_SESSION_SERVICE], (owner) => mountNativeQuestions(owner, uiSession(owner)))
    ctx.inject([UI_SESSION_SERVICE, 'layout'], (owner) => mountSidebarNavigation(owner, uiSession(owner)))
  } else {
    const session = uiSession(ctx)
    mountNativeQuestions(ctx, session)
    mountSidebarNavigation(ctx, session)
  }

  // The settings services: the star's session mode switch and the Plugins page's mode and
  // model settings. Never on the plugin's own inject list, so the composer button never waits
  // for them; without them the star keeps the default mode's icon and does not switch.
  const primitives = loadPrimitives()
  const Section = primitives !== undefined ? SettingsSection(primitives) : undefined
  const loadCatalog = async (): Promise<readonly CatalogGroup[] | undefined> => {
    // DSH 0.4 registers Remote namespaces under flat Cordis keys. Read at call time
    // so the catalog is not a dependency of the composer button.
    const models = ctx.get?.('remote:models') as RemoteModelsFace | undefined
    const response = await models?.catalog?.()
    return response?.ok === true ? response.value?.groups ?? [] : undefined
  }
  // DSH does not order client plugin start-up, so `configForms` may not exist yet when
  // this plugin applies; a one-off `ctx.get` then skipped the section for good (seen on
  // fresh installs). `ctx.inject` waits for the service instead, and withdraws the
  // section and the mode switch if the service goes away.
  const mount = (owner: ClientContext): void => {
    const configForms = owner.get?.(CONFIG_FORMS_SERVICE) as ConfigFormsFace | undefined
    mountModeSwitch(owner, configForms, t)
    if (primitives !== undefined && Section !== undefined) mountSettings(owner, configForms, primitives, Section, loadCatalog, t)
  }
  if (typeof ctx.inject === 'function') ctx.inject([CONFIG_FORMS_SERVICE], mount)
  else mount(ctx)
}

/**
 * Let the composer star switch the active session's improvement mode while the host serves settings
 * forms: hand the switch this plugin's entry form as the default-mode source, and register the
 * first-use window that explains the slide.
 *
 * @param ctx - context that owns both (disposed with the `configForms` service).
 * @param configForms - the host settings-forms service; nothing happens without it.
 * @param t - localized copy lookup.
 */
function mountModeSwitch(ctx: ClientContext, configForms: ConfigFormsFace | undefined, t: TFn): void {
  if (configForms === undefined) return
  ctx.effect(() => {
    try {
      return provideModeForm(configForms.get(ENTRY_ID))
    } catch (error) {
      console.error('[dsh-easy-prompt] mode switch unavailable; the star keeps the default mode', error)
      return () => {}
    }
  }, 'dsh-easy-prompt: mode switch')
  registerComposerEntry(ctx, SLOT.bar, ONBOARDING_ENTRY_ID,
    (sessionId) => ({ sessionId }),
    (slotProps) => React.createElement(OnboardingWindow, {
      sessionId: typeof slotProps?.sessionId === 'string' ? slotProps.sessionId : undefined, t,
    }),
    'first-use window', 'first-use window')
}

/**
 * Register the settings section on the Plugins page while the host serves its entry.
 *
 * @param ctx - context that owns the registration (disposed with it).
 * @param configForms - the host settings-forms service; nothing is registered without it.
 */
function mountSettings(
  ctx: ClientContext,
  configForms: ConfigFormsFace | undefined,
  primitives: Primitives,
  Section: ReturnType<typeof SettingsSection>,
  loadCatalog: () => Promise<readonly CatalogGroup[] | undefined>,
  t: TFn,
): void {
  if (configForms === undefined) return
  const remote = ctx.get?.('remote') as RemoteFace | undefined
  ctx.effect(() => {
    try {
      const section = settingsSection(primitives, configForms.get(ENTRY_ID), loadCatalog)
      const stopServing = configForms.whileServed([ENTRY_ID], () => ctx.slots.inject(SLOT.settings, () => ctx.slots.register({
        name: SLOT.settings,
        key: PACKAGE_NAME,
        locale: NS,
        inject: () => ({ hooks: { [SETTINGS_STATE_SOURCE]: section.store }, ...section.actions }),
      }, (props: Record<string, unknown>) => React.createElement(Section, Object.assign({}, props, { t }) as never))) as () => void)
      // Model list changes (new adapters or discovered models) re-read the catalog.
      const offAdapters = remote?.$on?.('llm/adapters-updated', section.actions.refreshCatalog)
      const offModels = remote?.$on?.('llm/models-updated', section.actions.refreshCatalog)
      return () => { stopServing(); offAdapters?.(); offModels?.(); section.dispose() }
    } catch (error) {
      console.error('[dsh-easy-prompt] settings section registration failed', error)
      return () => {}
    }
  }, 'dsh-easy-prompt: settings section')
}
