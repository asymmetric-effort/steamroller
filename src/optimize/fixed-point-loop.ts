/**
 * @module optimize/fixed-point-loop
 * @description Seeded fixed-point optimization loop. Runs a list of
 * optimization passes in a deterministic order derived from a numeric seed
 * until no pass produces a smaller output (convergence) or a hard pass cap
 * is reached. Multiple seeds can be tried, selecting the one that produces
 * the smallest compressed output.
 *
 * The loop is purely iterative (no recursion). No wall-clock time budget
 * influences which result is selected — only byte-size comparison.
 */

import type { Program } from "../ast/types.js";

// ============================================================
// Types
// ============================================================

/**
 * An optimization pass that transforms a Program AST.
 */
export interface OptimizationPass {
  /** Unique name for the pass (used in diagnostics). */
  readonly name: string;
  /** Transform function. Must be pure and deterministic. */
  readonly transform: (program: Program) => Program;
}

/**
 * Options for the fixed-point loop.
 */
export interface FixedPointOptions {
  /** Maximum iterations per seed before forced termination. Default: 100 */
  readonly maxIterations?: number;
  /** Number of seeds to try. Default: 1 */
  readonly seeds?: number;
  /** Function to estimate output size (e.g., compressed byte count). */
  readonly sizeEstimator?: (program: Program) => number;
}

/**
 * Result of a fixed-point loop run.
 */
export interface FixedPointResult {
  /** The optimized program AST. */
  readonly program: Program;
  /** The winning seed value. */
  readonly winningSeed: number;
  /** Total iterations across all seeds. */
  readonly totalIterations: number;
  /** Final estimated size. */
  readonly finalSize: number;
}

// ============================================================
// Default size estimator
// ============================================================

/**
 * Estimate the size of a program by summing the span of all top-level
 * statements. This is a rough proxy for compressed output size.
 */
const defaultSizeEstimator = (program: Program): number => {
  let size = 0;
  for (const stmt of program.body) {
    size += Math.max(0, stmt.end - stmt.start);
  }
  // Account for program structure overhead
  return Math.max(size, program.body.length * 10);
};

// ============================================================
// Deterministic shuffle
// ============================================================

/**
 * Create a deterministic permutation of pass indices based on a seed.
 * Uses a simple linear congruential generator for reproducibility.
 */
const shuffleIndices = (count: number, seed: number): ReadonlyArray<number> => {
  const indices = Array.from({ length: count }, (_, i) => i);

  // LCG: state = (a * state + c) mod m
  let state = seed;
  const a = 1664525;
  const c = 1013904223;
  const m = 2 ** 32;

  for (let i = count - 1; i > 0; i--) {
    state = ((a * state + c) >>> 0) % m;
    const j = state % (i + 1);
    // Swap
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  return indices;
};

// ============================================================
// Fixed-point loop
// ============================================================

/**
 * Run the seeded fixed-point optimization loop.
 *
 * For each seed, the passes are shuffled into a deterministic order
 * and applied iteratively until convergence (no size reduction) or
 * the hard pass cap is reached. The seed producing the smallest final
 * output is selected.
 *
 * @param program - The input program AST.
 * @param passes - The optimization passes to apply.
 * @param options - Configuration for the loop.
 * @returns The optimized result with the winning seed.
 */
export const runFixedPointLoop = (
  program: Program,
  passes: ReadonlyArray<OptimizationPass>,
  options?: FixedPointOptions,
): FixedPointResult => {
  const maxIterations = options?.maxIterations ?? 100;
  const seedCount = options?.seeds ?? 1;
  const estimateSize = options?.sizeEstimator ?? defaultSizeEstimator;

  if (passes.length === 0) {
    return {
      program,
      winningSeed: 0,
      totalIterations: 0,
      finalSize: estimateSize(program),
    };
  }

  let bestProgram = program;
  let bestSize = estimateSize(program);
  let bestSeed = 0;
  let totalIterations = 0;

  // Try each seed
  for (let seed = 0; seed < seedCount; seed++) {
    const order = shuffleIndices(passes.length, seed);

    let current = program;
    let currentSize =
      bestSize === estimateSize(program) ? bestSize : estimateSize(current);
    let iterations = 0;

    // Fixed-point loop: iterate until convergence or cap
    let improved = true;
    while (improved && iterations < maxIterations) {
      improved = false;
      iterations++;

      // Apply each pass in the seed-determined order
      for (let i = 0; i < order.length; i++) {
        const passIdx = order[i];
        const pass = passes[passIdx];
        const transformed = pass.transform(current);

        const newSize = estimateSize(transformed);
        if (newSize < currentSize) {
          current = transformed;
          currentSize = newSize;
          improved = true;
        }
      }
    }

    totalIterations += iterations;

    if (currentSize < bestSize) {
      bestProgram = current;
      bestSize = currentSize;
      bestSeed = seed;
    }
  }

  return {
    program: bestProgram,
    winningSeed: bestSeed,
    totalIterations,
    finalSize: bestSize,
  };
};
