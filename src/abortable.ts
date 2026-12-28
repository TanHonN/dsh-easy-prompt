/** Stop waiting for a service that may not honor the caller's signal. Observe even a late rejection. */
export async function waitForService<T>(signal: AbortSignal, read: () => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => { reject(signal.reason) }
    const cleanup = (): void => { signal.removeEventListener('abort', abort) }
    signal.addEventListener('abort', abort, { once: true })
    void Promise.resolve().then(() => {
      signal.throwIfAborted()
      return read()
    }).then((value) => { cleanup(); resolve(value) }, (error: unknown) => { cleanup(); reject(error) })
  })
}
