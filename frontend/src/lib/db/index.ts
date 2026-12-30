/**
 * The local-first data layer: synced collections, persistence, mutation
 * feedback and version conflicts. See each module's docs, and
 * docs/architecture.md §5.2.
 */
export { cleanupCollections, createSyncedCollection } from "./collection";
export type { SyncedCollectionConfig } from "./collection";
export { conflicts, isVersionConflict, useVersionConflict } from "./conflicts";
export type { ConflictChoice, VersionConflict } from "./conflicts";
export { reportError, setErrorTranslator, withFeedback } from "./feedback";
export type { ErrorTranslator, FeedbackOptions } from "./feedback";
export { createPersister, persistOptions, PERSIST_META } from "./persistence";
export { wipeLocalData } from "./wipe";
