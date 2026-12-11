/**
 * @module build/load-budget
 * @description Build-time load budget verification. Checks output stream
 * byte offsets against three marks:
 * - ~8 KB (visible/1s): title, background, spinner visible
 * - ~40 KB (interactive/5s): app is interactive
 * - ~80 KB (lazy-loading/10s): all lazy-loaded code available
 *
 * Uses 8 KB/s as the assumed connection speed.
 */

/** Budget mark definition. */
export interface BudgetMark {
  readonly name: string;
  readonly bytes: number;
  readonly description: string;
}

/** Budget violation report. */
export interface BudgetViolation {
  readonly mark: string;
  readonly budgetBytes: number;
  readonly actualBytes: number;
  readonly overageBytes: number;
  readonly message: string;
}

/** Budget check result. */
export interface BudgetCheckResult {
  readonly passed: boolean;
  readonly violations: ReadonlyArray<BudgetViolation>;
  readonly marks: ReadonlyArray<{
    readonly name: string;
    readonly budgetBytes: number;
    readonly actualBytes: number;
    readonly passed: boolean;
  }>;
}

/** Default budget marks at 8 KB/s. */
export const DEFAULT_MARKS: ReadonlyArray<BudgetMark> = [
  {
    name: "visible",
    bytes: 8192,
    description: "Visible loading indicator (1s at 8KB/s)",
  },
  {
    name: "interactive",
    bytes: 40960,
    description: "App is interactive (5s at 8KB/s)",
  },
  {
    name: "lazy-loading",
    bytes: 81920,
    description: "All lazy code loaded (10s at 8KB/s)",
  },
];

/** Connection speed assumption: 8192 bytes per second. */
export const BYTES_PER_SECOND = 8192;

/**
 * Validate budget mark configuration.
 *
 * @param marks - The budget marks to validate.
 * @throws {Error} If any mark has invalid values.
 */
export const validateBudgetMarks = (marks: ReadonlyArray<BudgetMark>): void => {
  for (const mark of marks) {
    if (typeof mark.bytes !== "number" || !Number.isFinite(mark.bytes)) {
      throw new Error(
        `Budget mark "${mark.name}" has non-numeric bytes value: ${String(mark.bytes)}`,
      );
    }
    if (mark.bytes <= 0) {
      throw new Error(
        `Budget mark "${mark.name}" has non-positive bytes value: ${mark.bytes}`,
      );
    }
  }
};

/**
 * Check output against load budget marks.
 *
 * @param streamSizes - Array of content sizes in bytes, in stream order.
 *   streamSizes[0] = first-paint content, etc.
 * @param marks - Budget marks to check against. Defaults to DEFAULT_MARKS.
 * @returns The budget check result with any violations.
 */
export const checkLoadBudget = (
  streamSizes: ReadonlyArray<number>,
  marks: ReadonlyArray<BudgetMark> = DEFAULT_MARKS,
): BudgetCheckResult => {
  validateBudgetMarks(marks);

  // Compute cumulative byte offsets
  const cumulativeBytes: number[] = [];
  let total = 0;
  for (const size of streamSizes) {
    total += size;
    cumulativeBytes.push(total);
  }

  const totalBytes = total;
  const violations: BudgetViolation[] = [];
  const markResults: Array<{
    name: string;
    budgetBytes: number;
    actualBytes: number;
    passed: boolean;
  }> = [];

  for (const mark of marks) {
    const actual = totalBytes;
    const passed = actual <= mark.bytes;

    markResults.push({
      name: mark.name,
      budgetBytes: mark.bytes,
      actualBytes: actual,
      passed,
    });

    if (!passed) {
      violations.push({
        mark: mark.name,
        budgetBytes: mark.bytes,
        actualBytes: actual,
        overageBytes: actual - mark.bytes,
        message: `Load budget exceeded: ${mark.name} mark at ${actual.toLocaleString()} bytes (budget: ${mark.bytes.toLocaleString()} bytes, over by ${(actual - mark.bytes).toLocaleString()} bytes)`,
      });
    }
  }

  return {
    passed: violations.length === 0,
    violations,
    marks: markResults,
  };
};
