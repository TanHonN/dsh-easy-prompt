/** Stop waiting for a service that may not honor the caller's signal. Observe even a late rejection. */
export declare function waitForService<T>(signal: AbortSignal, read: () => Promise<T>): Promise<T>;
