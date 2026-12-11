/**
 * @module build/stream-order
 * @description Stream ordering for zstd compression. Orders chunks so shared
 * material comes first (building an implicit dictionary) and later content
 * back-references it, improving compression ratio.
 *
 * Hot-path code (bootstrap, entry-point, critical render) is kept within
 * its byte-budget mark.
 */

/** A chunk in the output with its metadata. */
export interface StreamChunk {
  readonly id: string;
  readonly content: string;
  readonly dependencies: ReadonlyArray<string>;
  readonly isShared: boolean;
  readonly isHotPath: boolean;
  readonly isEntry: boolean;
}

/** Result of stream ordering. */
export interface OrderedStream {
  readonly chunks: ReadonlyArray<StreamChunk>;
  readonly warnings: ReadonlyArray<string>;
}

/** Budget marks in bytes. */
export interface BudgetMarks {
  readonly visible: number; // ~8 KB (1s at 8KB/s)
  readonly interactive: number; // ~40 KB (5s)
  readonly lazyLoading: number; // ~80 KB (10s)
}

export const DEFAULT_BUDGET: BudgetMarks = {
  visible: 8192,
  interactive: 40960,
  lazyLoading: 81920,
};

/**
 * Order chunks for optimal zstd compression.
 *
 * Strategy:
 * 1. Hot-path chunks first (within visible budget)
 * 2. Shared chunks next (they serve as implicit dictionary)
 * 3. Entry-point chunks
 * 4. Remaining chunks sorted by dependency order
 *
 * @param chunks - The unordered chunks.
 * @param budget - Byte budget marks.
 * @returns The ordered stream with any budget warnings.
 */
export const orderStream = (
  chunks: ReadonlyArray<StreamChunk>,
  budget: BudgetMarks = DEFAULT_BUDGET,
): OrderedStream => {
  if (chunks.length === 0) {
    return { chunks: [], warnings: [] };
  }

  if (chunks.length === 1) {
    // Still check budget for single-chunk apps
    const singleWarnings: string[] = [];
    if (chunks[0].isHotPath) {
      const bytes = new TextEncoder().encode(chunks[0].content).length;
      if (bytes > budget.visible) {
        singleWarnings.push(
          `Hot-path code is ${bytes} bytes, exceeding visible budget of ${budget.visible} bytes by ${bytes - budget.visible} bytes`,
        );
      }
    }
    return { chunks: [...chunks], warnings: singleWarnings };
  }

  const warnings: string[] = [];
  const ordered: StreamChunk[] = [];
  const placed = new Set<string>();

  // Phase 1: Hot-path chunks (bootstrap, entry critical render)
  for (const chunk of chunks) {
    if (chunk.isHotPath && !placed.has(chunk.id)) {
      ordered.push(chunk);
      placed.add(chunk.id);
    }
  }

  // Check hot-path budget
  let hotPathBytes = 0;
  for (const chunk of ordered) {
    hotPathBytes += new TextEncoder().encode(chunk.content).length;
  }
  if (hotPathBytes > budget.visible) {
    warnings.push(
      `Hot-path code is ${hotPathBytes} bytes, exceeding visible budget of ${budget.visible} bytes by ${hotPathBytes - budget.visible} bytes`,
    );
  }

  // Phase 2: Shared chunks (dependencies before dependents)
  const shared = chunks.filter((c) => c.isShared && !placed.has(c.id));
  // Topological sort shared by dependencies
  const sortedShared = topologicalSort(shared, placed);
  for (const chunk of sortedShared) {
    if (!placed.has(chunk.id)) {
      ordered.push(chunk);
      placed.add(chunk.id);
    }
  }

  // Phase 3: Entry-point chunks
  for (const chunk of chunks) {
    if (chunk.isEntry && !placed.has(chunk.id)) {
      ordered.push(chunk);
      placed.add(chunk.id);
    }
  }

  // Phase 4: Remaining chunks
  for (const chunk of chunks) {
    if (!placed.has(chunk.id)) {
      ordered.push(chunk);
      placed.add(chunk.id);
    }
  }

  return { chunks: ordered, warnings };
};

/**
 * Topological sort of chunks by dependencies.
 * Handles circular dependencies gracefully.
 */
const topologicalSort = (
  chunks: ReadonlyArray<StreamChunk>,
  alreadyPlaced: ReadonlySet<string>,
): ReadonlyArray<StreamChunk> => {
  const chunkMap = new Map<string, StreamChunk>();
  for (const c of chunks) chunkMap.set(c.id, c);

  const result: StreamChunk[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>(); // cycle detection

  const visit = (id: string): void => {
    if (visited.has(id) || alreadyPlaced.has(id)) return;
    if (visiting.has(id)) return; // cycle — break it
    visiting.add(id);

    const chunk = chunkMap.get(id);
    if (!chunk) return;

    for (const dep of chunk.dependencies) {
      visit(dep);
    }

    visiting.delete(id);
    visited.add(id);
    result.push(chunk);
  };

  for (const chunk of chunks) {
    visit(chunk.id);
  }

  return result;
};
