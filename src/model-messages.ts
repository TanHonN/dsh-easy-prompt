/** Frozen host messages and assembly of streamed reply blocks for replay. */

import type { Route, StreamChunk, ToolCall } from './llm-call.js'

/** One finished content block as an adapter reports it. */
export interface StreamBlock { readonly type?: string; readonly text?: string; readonly id?: string; readonly name?: string; readonly arguments?: string }

let messageSeq = 0

/** A message id unique within this host process (adapters never send ids to the model). */
function nextMessageId(): string {
  messageSeq += 1
  return 'dsh-smarter-prompt-' + String(messageSeq)
}

function textBlock(text: string): Readonly<{ type: 'text'; text: string }> {
  return Object.freeze({ type: 'text', text })
}

function assistantMessage(route: Route, content: readonly unknown[], replayState?: unknown): unknown {
  return Object.freeze({
    id: nextMessageId(),
    role: 'assistant',
    content: Object.freeze(content),
    source: Object.freeze({ kind: 'model', provider: route.provider, model: route.model, ...(replayState !== undefined ? { replayState } : {}) }),
  })
}

/**
 * Build one user message, shape-complete for the host's `Message` contract without
 * importing the constructor.
 *
 * @param text - the full user-message body.
 * @param extra - content blocks that follow the text (images, attached files).
 * @returns a frozen user message.
 */
export function userMessage(text: string, extra: readonly unknown[] = []): unknown {
  return Object.freeze({
    id: nextMessageId(),
    role: 'user',
    content: Object.freeze([textBlock(text), ...extra]),
    source: Object.freeze({ kind: 'user' }),
  })
}

/**
 * Build an assistant message holding only text: a reply re-sent without its tool calls
 * or reasoning, to a route that takes no tools.
 *
 * @param route - the route that produced the reply.
 * @param text - the reply's visible text.
 * @returns a frozen assistant message.
 */
export function assistantTextMessage(route: Route, text: string): unknown {
  return assistantMessage(route, [textBlock(text)])
}

/**
 * Build the tool-role message answering one tool call of the previous assistant reply.
 *
 * @param callId - id of the call it answers.
 * @param text - the tool output.
 * @returns a frozen tool-result message.
 */
export function toolResultMessage(callId: string, text: string): unknown {
  return Object.freeze({
    id: nextMessageId(),
    role: 'tool',
    toolCallId: callId,
    content: Object.freeze([textBlock(text)]),
    source: Object.freeze({ kind: 'tool', callId }),
  })
}

/** One content block under assembly. */
interface PartialBlock { type: string; text: string; id: string; name: string; arguments: string; done: StreamBlock | null }

/**
 * Every block of one response, assembled from its deltas, in first-seen stream order.
 *
 * The whole response is kept, reasoning included, because it goes back to the model as
 * the assistant turn of the next call: a provider replays thinking from it, and the
 * finish chunk's replay envelope lists its entries in exactly this first-seen block order.
 * Blocks are keyed by kind and index: a compliant stream gives each index one kind, so
 * this matches the host's own assembly, while a stream that reuses an index across kinds
 * still keeps both blocks instead of gluing a tool call's arguments onto text.
 */
export class ReplyAssembler {
  private readonly blocks = new Map<string, PartialBlock>()

  /** Feed one chunk; anything but a delta or a finished block is ignored. */
  push(chunk: StreamChunk): void {
    switch (chunk.type) {
      case 'text-delta':
      case 'reasoning-delta': {
        const delta = chunk as Extract<StreamChunk, { type: 'text-delta' | 'reasoning-delta' }>
        this.at(chunk.type === 'text-delta' ? 'text' : 'reasoning', delta.index).text += delta.text
        return
      }
      case 'tool-call-delta': {
        const delta = chunk as Extract<StreamChunk, { type: 'tool-call-delta' }>
        const call = this.at('tool-call', delta.index)
        if (typeof delta.id === 'string' && delta.id !== '') call.id = delta.id
        if (typeof delta.name === 'string' && delta.name !== '') call.name = delta.name
        if (typeof delta.argumentsDelta === 'string') call.arguments += delta.argumentsDelta
        return
      }
      case 'block-end': {
        // The finished block is authoritative over the deltas it was assembled from.
        const end = chunk as Extract<StreamChunk, { type: 'block-end' }>
        if (end.block !== undefined && typeof end.block.type === 'string') this.at(end.block.type, end.index).done = end.block
        return
      }
      default:
    }
  }

  /** The visible text of the response. */
  text(): string {
    return this.list().filter((block) => block.type === 'text').map((block) => block.text).join('')
  }

  /** The tool calls of the response, in stream order. */
  toolCalls(): ToolCall[] {
    return this.list().filter((block) => block.type === 'tool-call')
      .map((call, position) => ({ id: call.id !== '' ? call.id : 'call-' + String(position), name: call.name, arguments: call.arguments }))
  }

  /**
   * The response as an assistant message.
   *
   * @param route - the route that produced it (the message's model source).
   * @param replayState - the finish chunk's replay envelope, when the adapter sent one.
   */
  message(route: Route, replayState: unknown): unknown {
    const content = this.list().map((block): unknown => {
      if (block.done !== null) return Object.freeze({ ...block.done })
      if (block.type === 'tool-call') return Object.freeze({ type: 'tool-call', id: block.id, name: block.name, arguments: block.arguments })
      return Object.freeze({ type: block.type, text: block.text })
    })
    return assistantMessage(route, content, replayState)
  }

  /** Blocks in first-seen order, finished blocks read through. */
  private list(): PartialBlock[] {
    return [...this.blocks.values()].map((block) => block.done === null ? block : {
      ...block,
      text: typeof block.done.text === 'string' ? block.done.text : block.text,
      id: typeof block.done.id === 'string' && block.done.id !== '' ? block.done.id : block.id,
      name: typeof block.done.name === 'string' && block.done.name !== '' ? block.done.name : block.name,
      arguments: typeof block.done.arguments === 'string' ? block.done.arguments : block.arguments,
    })
  }

  private at(type: string, index: number | undefined): PartialBlock {
    const key = type + ':' + String(typeof index === 'number' ? index : 0)
    let block = this.blocks.get(key)
    if (block === undefined) { block = { type, text: '', id: '', name: '', arguments: '', done: null }; this.blocks.set(key, block) }
    return block
  }
}
