/**
 * Optional read-only workspace context for refinements and next-step suggestions.
 *
 * @module dsh-smarter-prompt/workspace-knowledge
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { charLength } from './length-gate.js'
import { escapeClosingTag, referenceBlock } from './prompts.js'

/** File name at the workspace root. Named after the plugin so its owner is obvious to a reader. */
export const KNOWLEDGE_FILE = 'SMARTER-PROMPT.md'

/** Frame of the knowledge in the first user message. */
export const KNOWLEDGE_TAG = 'workspace_knowledge'

const KNOWLEDGE_DESCRIPTION = 'Reference notes about this workspace (file ' + KNOWLEDGE_FILE + ').'

/** Read-only source for one workspace's knowledge. */
export interface KnowledgeStore {
  /** The file's text; '' when it does not exist. Rejects on any other read failure. */
  read(): Promise<string>
}

/**
 * Open a read-only source for the knowledge file of one workspace root.
 *
 * @param root - absolute workspace root directory.
 */
export function fileKnowledgeStore(root: string): KnowledgeStore {
  const path = join(root, KNOWLEDGE_FILE)
  return {
    read: async () => {
      try {
        return await readFile(path, 'utf8')
      } catch (error) {
        if ((error as { code?: unknown }).code === 'ENOENT') return ''
        throw error
      }
    },
  }
}

/**
 * Load trimmed workspace notes up to the size limit, or '' if they cannot be read.
 *
 * @param store - the workspace's store.
 * @param maxChars - the size limit in codepoints.
 */
export async function loadKnowledge(store: KnowledgeStore, maxChars: number): Promise<string> {
  let text: string
  try {
    text = (await store.read()).trim()
  } catch {
    return ''
  }
  return charLength(text) <= maxChars ? text : Array.from(text).slice(0, maxChars).join('')
}

/**
 * The knowledge as a reference block placed first in the first user message, the way
 * workspace instructions come first in an agent's conversation.
 *
 * @returns the block, or '' when there is no knowledge.
 */
export function knowledgeBlock(text: string): string {
  return text === '' ? '' : referenceBlock(KNOWLEDGE_TAG, KNOWLEDGE_DESCRIPTION, 'it', escapeClosingTag(text))
}
