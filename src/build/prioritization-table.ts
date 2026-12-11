/**
 * @module build/prioritization-table
 * @description Builds a ranked priority table from the module/chunk graph.
 * Uses static analysis heuristics only — no dynamic data collection.
 *
 * Three tiers:
 * 1. Hot-path code (bootstrap, entry point, on-load handlers)
 * 2. Shared SpecifyJS core components
 * 3. Applets sorted smallest-first by byte size
 */

/** A single entry in the prioritization table. */
export interface PriorityEntry {
  /** Chunk or module name/id. */
  readonly name: string;
  /** Priority tier: 1 (hot-path), 2 (shared core), 3 (applets). */
  readonly tier: 1 | 2 | 3;
  /** Byte size of the chunk. */
  readonly byteSize: number;
}

/** Input chunk descriptor for prioritization. */
export interface ChunkDescriptor {
  readonly name: string;
  readonly byteSize: number;
  readonly isEntry: boolean;
  readonly isBootstrap: boolean;
  readonly isShared: boolean;
  readonly hasOnLoadHandler: boolean;
}

/**
 * Build a prioritization table from chunk descriptors.
 *
 * @param chunks - The chunks to prioritize.
 * @returns An ordered array of priority entries, highest priority first.
 */
export const buildPrioritizationTable = (
  chunks: ReadonlyArray<ChunkDescriptor>,
): ReadonlyArray<PriorityEntry> => {
  const tier1: PriorityEntry[] = [];
  const tier2: PriorityEntry[] = [];
  const tier3: PriorityEntry[] = [];

  for (const chunk of chunks) {
    if (chunk.isBootstrap || chunk.isEntry || chunk.hasOnLoadHandler) {
      tier1.push({ name: chunk.name, tier: 1, byteSize: chunk.byteSize });
    } else if (chunk.isShared) {
      tier2.push({ name: chunk.name, tier: 2, byteSize: chunk.byteSize });
    } else {
      tier3.push({ name: chunk.name, tier: 3, byteSize: chunk.byteSize });
    }
  }

  // Within each tier, sort by byte size (smallest first for faster loading)
  tier1.sort((a, b) => a.byteSize - b.byteSize);
  tier2.sort((a, b) => a.byteSize - b.byteSize);
  tier3.sort((a, b) => a.byteSize - b.byteSize);

  return [...tier1, ...tier2, ...tier3];
};
