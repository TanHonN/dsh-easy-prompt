/**
 * Optional read-only workspace context for refinements and next-step suggestions.
 *
 * @module dsh-smarter-prompt/workspace-knowledge
 */
/** File name at the workspace root. Named after the plugin so its owner is obvious to a reader. */
export declare const KNOWLEDGE_FILE = "SMARTER-PROMPT.md";
/** Frame of the knowledge in the first user message. */
export declare const KNOWLEDGE_TAG = "workspace_knowledge";
/** Read-only source for one workspace's knowledge. */
export interface KnowledgeStore {
    /** The file's text; '' when it does not exist. Rejects on any other read failure. */
    read(): Promise<string>;
}
/**
 * Open a read-only source for the knowledge file of one workspace root.
 *
 * @param root - absolute workspace root directory.
 */
export declare function fileKnowledgeStore(root: string): KnowledgeStore;
/**
 * Load trimmed workspace notes up to the size limit, or '' if they cannot be read.
 *
 * @param store - the workspace's store.
 * @param maxChars - the size limit in codepoints.
 */
export declare function loadKnowledge(store: KnowledgeStore, maxChars: number): Promise<string>;
/**
 * The knowledge as a reference block placed first in the first user message, the way
 * workspace instructions come first in an agent's conversation.
 *
 * @returns the block, or '' when there is no knowledge.
 */
export declare function knowledgeBlock(text: string): string;
