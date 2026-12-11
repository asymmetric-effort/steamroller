/**
 * @module build/developer-hints
 * @description Developer hint processing for load prioritization.
 * Accepts hints from steamroller.config.ts and Vite-style manualChunks,
 * validates against load budgets, and applies to the prioritization table.
 */

import type { PriorityEntry } from "./prioritization-table.js";
import type { BudgetMark } from "./load-budget.js";
import { DEFAULT_MARKS, checkLoadBudget } from "./load-budget.js";

/** A developer-provided priority hint. */
export interface PriorityHint {
  /** Module or chunk name to override. */
  readonly name: string;
  /** Desired tier (1=hot-path, 2=shared, 3=applet). */
  readonly tier: 1 | 2 | 3;
}

/** Result of applying hints to the prioritization table. */
export interface HintResult {
  /** The updated prioritization table. */
  readonly table: ReadonlyArray<PriorityEntry>;
  /** Warnings for hints that would violate budgets. */
  readonly warnings: ReadonlyArray<string>;
  /** Whether any hint caused a budget violation (for strict mode). */
  readonly hasBudgetViolation: boolean;
}

/**
 * Apply developer hints to a prioritization table.
 *
 * Hints that don't violate budgets are honored. Hints that would push
 * content past a budget mark generate warnings (or errors in strict mode).
 *
 * @param table - The original prioritization table.
 * @param hints - Developer-provided priority overrides.
 * @param budgetMarks - Budget marks to validate against.
 * @returns The updated table with warnings.
 */
export const applyHints = (
  table: ReadonlyArray<PriorityEntry>,
  hints: ReadonlyArray<PriorityHint>,
  budgetMarks: ReadonlyArray<BudgetMark> = DEFAULT_MARKS,
): HintResult => {
  if (hints.length === 0) {
    return { table, warnings: [], hasBudgetViolation: false };
  }

  const hintMap = new Map<string, PriorityHint>();
  for (const hint of hints) {
    hintMap.set(hint.name, hint);
  }

  // Apply hints to table entries
  const updated: PriorityEntry[] = table.map((entry) => {
    const hint = hintMap.get(entry.name);
    if (hint) {
      return { ...entry, tier: hint.tier };
    }
    return entry;
  });

  // Re-sort by tier, then by byte size within tier
  updated.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    return a.byteSize - b.byteSize;
  });

  // Validate against budgets
  const warnings: string[] = [];
  let hasBudgetViolation = false;

  // Check if the new ordering violates any budget mark
  const sizes = updated.map((e) => e.byteSize);
  const budgetResult = checkLoadBudget(sizes, budgetMarks);

  for (const violation of budgetResult.violations) {
    // Find which hint(s) contributed to this violation
    for (const hint of hints) {
      const entry = updated.find((e) => e.name === hint.name);
      if (entry) {
        warnings.push(
          `Hint '${hint.name}' would push ${violation.mark} mark to ${violation.actualBytes.toLocaleString()} bytes (budget: ${violation.budgetBytes.toLocaleString()} bytes, over by ${violation.overageBytes.toLocaleString()} bytes)`,
        );
        hasBudgetViolation = true;
      }
    }
  }

  return { table: updated, warnings, hasBudgetViolation };
};

/**
 * Convert Vite-style manualChunks to steamroller priority hints.
 *
 * @param manualChunks - Vite manualChunks config (map of chunk name → module IDs).
 * @returns Array of priority hints.
 */
export const manualChunksToHints = (
  manualChunks: Readonly<Record<string, ReadonlyArray<string>>>,
): ReadonlyArray<PriorityHint> => {
  const hints: PriorityHint[] = [];

  for (const [chunkName, _modules] of Object.entries(manualChunks)) {
    // Vite manualChunks are typically vendor/shared code → tier 2
    hints.push({ name: chunkName, tier: 2 });
  }

  return hints;
};
