/** The refinement-local question tool and its independent budget. No Agent tools are registered. */
import type { ToolCall } from './llm-call.js';
import { type AnsweredQuestion, type SeamAnswer } from './questions.js';
export declare const QUESTION_TOOL: {
    name: string;
    description: string;
    parameters: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            questions: {
                type: string;
                minItems: number;
                maxItems: number;
                items: {
                    type: string;
                    additionalProperties: boolean;
                    required: string[];
                    properties: {
                        question: {
                            type: string;
                            maxLength: number;
                        };
                        options: {
                            type: string;
                            maxItems: number;
                            items: {
                                type: string;
                                maxLength: number;
                            };
                            description: string;
                        };
                    };
                };
            };
        };
    };
};
export interface NativeQuestion {
    readonly id: string;
    readonly question: string;
    readonly options?: readonly {
        readonly label: string;
    }[];
}
export type NativeAsk = (questions: readonly NativeQuestion[], signal: AbortSignal) => Promise<SeamAnswer>;
/** Closing the card cancels the refinement; it is not a skipped answer batch. */
export declare class NativeQuestionCancelled extends Error {
}
/** Parses one model batch, calls the answerer, and reports only answers the user submitted. */
export declare class NativeQuestions {
    private readonly max;
    private readonly ask;
    private readonly remember;
    private stopped;
    private readonly seen;
    readonly confirmed: AnsweredQuestion[];
    asked: number;
    constructor(max: number, ask: NativeAsk, remember: (asked: number, answered: readonly AnsweredQuestion[]) => void, recalled?: readonly AnsweredQuestion[]);
    private left;
    refusal(status: string): string;
    run(call: ToolCall, signal: AbortSignal): Promise<{
        output: string;
        displayed: boolean;
    }>;
}
