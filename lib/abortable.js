/** Stop waiting for a service that may not honor the caller's signal. Observe even a late rejection. */
export async function waitForService(signal, read) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
        const abort = () => { reject(signal.reason); };
        const cleanup = () => { signal.removeEventListener('abort', abort); };
        signal.addEventListener('abort', abort, { once: true });
        void Promise.resolve().then(() => {
            signal.throwIfAborted();
            return read();
        }).then((value) => { cleanup(); resolve(value); }, (error) => { cleanup(); reject(error); });
    });
}
//# sourceMappingURL=abortable.js.map