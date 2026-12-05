/** Translate optional DSH navigation services to the session actually visible in the main area. */
import { setVisibleRefineSession } from './store.js'

interface Observable<Snapshot> {
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
}

export interface SessionNavigationFace {
  adapter?: { current?: Observable<{ key?: string }> }
}

interface LayoutFace {
  panelInfo?: Observable<{ activePanelId: string | null }>
}

interface NavigationOwner {
  get?(name: string): unknown
  effect(fn: () => () => void, label: string): void
}

/** A selected session can stay bound behind a global panel; listen to both sources. */
export function mountSidebarNavigation(owner: NavigationOwner, session: SessionNavigationFace | undefined): void {
  const current = session?.adapter?.current
  if (typeof current?.getSnapshot !== 'function' || typeof current.subscribe !== 'function') return
  const panel = (owner.get?.('layout') as LayoutFace | undefined)?.panelInfo
  if (typeof panel?.getSnapshot !== 'function' || typeof panel.subscribe !== 'function') return

  owner.effect(() => {
    const sync = (): void => setVisibleRefineSession(panel.getSnapshot().activePanelId === null
      ? current.getSnapshot().key ?? null : null)
    const stopCurrent = current.subscribe(sync)
    const stopPanel = panel.subscribe(sync)
    sync()
    return () => {
      stopCurrent()
      stopPanel()
      setVisibleRefineSession(undefined)
    }
  }, 'dsh-smarter-prompt: sidebar unread navigation')
}
