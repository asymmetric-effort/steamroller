/**
 * @module build/lazy-loader
 * @description Interaction-driven lazy loading runtime. Detects user interaction
 * events and re-prioritizes loading. Idle prefetch loads shared code by priority
 * table order. Parallel streams start after 5 seconds.
 */

import type { PriorityEntry } from "./prioritization-table.js";

/** Lazy loader configuration. */
export interface LazyLoaderConfig {
  /** The prioritization table from the build. */
  readonly priorityTable: ReadonlyArray<PriorityEntry>;
  /** Milliseconds before parallel streams are allowed. Default: 5000 */
  readonly parallelDelay?: number;
  /** Function to fetch a chunk by name. */
  readonly fetchChunk: (
    name: string,
    priority: "high" | "low",
  ) => Promise<string>;
}

/** State of the lazy loader. */
export interface LazyLoaderState {
  /** Chunks that have been loaded. */
  readonly loaded: ReadonlySet<string>;
  /** Chunks currently being fetched. */
  readonly inFlight: ReadonlySet<string>;
  /** Whether parallel streams are allowed. */
  readonly parallelAllowed: boolean;
  /** Time since page load in ms. */
  readonly elapsedMs: number;
}

/**
 * Create a lazy loader instance.
 *
 * The loader manages chunk loading with two modes:
 * - Before 5s: sequential loading by priority, no parallel streams
 * - After 5s: parallel streams for event-driven and idle prefetch
 *
 * User interaction events promote the needed module to high priority.
 */
export const createLazyLoader = (
  config: LazyLoaderConfig,
): {
  /** Request a specific chunk (event-driven, high priority). */
  requestChunk: (name: string) => Promise<string>;
  /** Start idle prefetch of remaining chunks. */
  startIdlePrefetch: () => void;
  /** Get current loader state. */
  getState: () => LazyLoaderState;
} => {
  const loaded = new Set<string>();
  const inFlight = new Set<string>();
  const parallelDelay = config.parallelDelay ?? 5000;
  const startTime = Date.now();
  let idlePrefetchStarted = false;

  const isParallelAllowed = (): boolean => {
    return Date.now() - startTime >= parallelDelay;
  };

  const getState = (): LazyLoaderState => ({
    loaded: new Set(loaded),
    inFlight: new Set(inFlight),
    parallelAllowed: isParallelAllowed(),
    elapsedMs: Date.now() - startTime,
  });

  const requestChunk = async (name: string): Promise<string> => {
    if (loaded.has(name)) return "";
    if (inFlight.has(name)) {
      // Wait for in-flight request (simplified — return empty)
      return "";
    }

    inFlight.add(name);
    try {
      const result = await config.fetchChunk(name, "high");
      loaded.add(name);
      return result;
    } finally {
      inFlight.delete(name);
    }
  };

  const startIdlePrefetch = (): void => {
    if (idlePrefetchStarted) return;
    idlePrefetchStarted = true;

    const prefetchNext = async (): Promise<void> => {
      for (const entry of config.priorityTable) {
        if (loaded.has(entry.name) || inFlight.has(entry.name)) continue;

        // Wait for parallel to be allowed before fetching idle
        if (!isParallelAllowed()) {
          setTimeout(prefetchNext, 1000);
          return;
        }

        inFlight.add(entry.name);
        try {
          await config.fetchChunk(entry.name, "low");
          loaded.add(entry.name);
        } finally {
          inFlight.delete(entry.name);
        }
      }
    };

    // Start prefetch after parallel delay
    setTimeout(prefetchNext, parallelDelay);
  };

  return { requestChunk, startIdlePrefetch, getState };
};
