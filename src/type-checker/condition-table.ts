/**
 * @module type-checker/condition-table
 * @description Single source of truth for condition codes and their
 * severities in default and strict modes. Every pipeline stage that
 * raises a type-related condition looks up its severity here.
 *
 * Adding a new condition requires only adding a row to CONDITION_TABLE.
 * No pipeline stage code needs to change.
 */

/** Severity level for a condition. */
export type ConditionSeverity = "warning" | "error" | "off";

/** A single entry in the condition table. */
export interface ConditionEntry {
  /** Unique condition code (matches error codes in error-codes.ts). */
  readonly code: string;
  /** Human-readable description of the condition. */
  readonly description: string;
  /** Severity when strict mode is off (default). */
  readonly defaultSeverity: ConditionSeverity;
  /** Severity when strict mode is on. */
  readonly strictSeverity: ConditionSeverity;
}

/**
 * The condition table — maps each type-safety condition to its severity
 * in default and strict modes. This is the single source of truth for
 * condition severity across the entire pipeline.
 *
 * Section 5 of the spec defines these conditions:
 * - `any` annotations make types unreliable
 * - Type casts (`as T`, `<T>expr`) bypass the type system
 * - Unchecked types (inferred from untyped external code) are unsound
 * - Non-null assertions (`!`) bypass null checks
 * - `@ts-ignore` / `@ts-expect-error` suppress diagnostics
 */
export const CONDITION_TABLE: ReadonlyArray<ConditionEntry> = [
  {
    code: "STRICT_ANY",
    description:
      "Explicit `any` type annotation makes the value's type unreliable for optimization.",
    defaultSeverity: "warning",
    strictSeverity: "error",
  },
  {
    code: "STRICT_CAST",
    description:
      "Type assertion (`as T` or `<T>expr`) bypasses the type system and may be unsound.",
    defaultSeverity: "warning",
    strictSeverity: "error",
  },
  {
    code: "STRICT_UNCHECKED",
    description:
      "Value originates from untyped external code and cannot be verified at build time.",
    defaultSeverity: "warning",
    strictSeverity: "error",
  },
  {
    code: "STRICT_NON_NULL_ASSERTION",
    description:
      "Non-null assertion (`!`) bypasses null/undefined checks without proof.",
    defaultSeverity: "warning",
    strictSeverity: "error",
  },
  {
    code: "STRICT_TS_IGNORE",
    description:
      "`@ts-ignore` or `@ts-expect-error` suppresses a diagnostic that may indicate a real problem.",
    defaultSeverity: "warning",
    strictSeverity: "error",
  },
];

/**
 * Index of condition entries by code for O(1) lookup.
 */
const conditionIndex: ReadonlyMap<string, ConditionEntry> = new Map(
  CONDITION_TABLE.map((entry) => [entry.code, entry]),
);

/**
 * Look up the severity of a condition code in the given mode.
 *
 * @param code - The condition code (e.g., "STRICT_ANY").
 * @param strict - Whether strict mode is enabled.
 * @returns The severity ("warning", "error", or "off").
 * @throws {Error} If the condition code is not found in the table.
 */
export const getConditionSeverity = (
  code: string,
  strict: boolean,
): ConditionSeverity => {
  const entry = conditionIndex.get(code);
  if (!entry) {
    throw new Error(
      `Unknown condition code: "${code}". ` +
        `Add it to CONDITION_TABLE in src/type-checker/condition-table.ts.`,
    );
  }
  return strict ? entry.strictSeverity : entry.defaultSeverity;
};

/**
 * Get all condition codes defined in the table.
 */
export const getConditionCodes = (): ReadonlyArray<string> =>
  CONDITION_TABLE.map((entry) => entry.code);

/**
 * Get a condition entry by its code.
 */
export const getConditionEntry = (code: string): ConditionEntry | undefined =>
  conditionIndex.get(code);
