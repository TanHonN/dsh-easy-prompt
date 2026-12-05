import React from 'react'
import { subscribe } from './store.js'

/** Force a re-render whenever this session's store entry changes. */
export function useSessionState(sessionId: string | undefined): number {
  const [version, setVersion] = React.useState(0)
  React.useLayoutEffect(() => {
    if (sessionId === undefined) return undefined
    return subscribe(sessionId, () => { setVersion((v: number) => v + 1) })
  }, [sessionId])
  return version
}
