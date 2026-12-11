import { type Exchange, type FollowUpDesk } from './follow-up.js';
import type { InspirationOutcome } from './inspiration.js';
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
    startRefine(input: Record<string, unknown>, signal: AbortSignal): Promise<Exchange>;
    desk: Pick<FollowUpDesk, 'answer' | 'cancel' | 'completion'>;
    inspiration(sessionId: string, more: boolean, signal: AbortSignal): Promise<InspirationOutcome>;
    warn(message: string): void;
}
export declare function createHttpRoute(ops: RouteOperations): {
    kind: string;
    path: string;
    handler: (req: HttpRequest, res: HttpResponse) => Promise<void>;
};
export {};
