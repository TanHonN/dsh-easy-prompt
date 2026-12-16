import type { InspirationOutcome } from './inspiration.js';
import { type ImproveOutcome } from './orchestrate.js';
interface HttpRequest {
    method?: string;
    url?: string;
    on(event: string, listener: (...args: unknown[]) => void): unknown;
}
interface HttpResponse {
    writeHead(status: number, headers?: Record<string, string>): unknown;
    end(body?: string): unknown;
    on(event: string, listener: (...args: unknown[]) => void): unknown;
    readonly writableEnded?: boolean;
}
interface RouteOperations {
    publicConfig(): unknown;
    maxImageBytes(): number | undefined;
    startRefine(input: Record<string, unknown>, signal: AbortSignal, nativeInteractionAllowed: boolean, clientId: string | undefined): Promise<ImproveOutcome>;
    inspiration(sessionId: string, more: boolean, signal: AbortSignal): Promise<InspirationOutcome>;
    warn(message: string): void;
}
export declare function createHttpRoute(ops: RouteOperations): {
    kind: string;
    path: string;
    handler: (req: HttpRequest, res: HttpResponse, peer?: {
        principal?: {
            kind?: string;
        };
        interactions?: string;
    }) => Promise<void>;
};
export {};
