/**
 * @module harnesses/golden-output
 * @description Golden-output test harness. Builds an input file with a fixed
 * seed and compares the output bytes against a stored snapshot. Fails with a
 * clear diff message when output changes.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";

/** Result of a golden-output comparison. */
export interface GoldenResult {
  /** Whether the output matched the snapshot. */
  readonly passed: boolean;
  /** The actual output bytes. */
  readonly actual: Uint8Array;
  /** The expected output bytes (from snapshot), or null if no snapshot exists. */
  readonly expected: Uint8Array | null;
  /** Human-readable diff message on mismatch. */
  readonly message: string;
  /** Byte offset of the first divergence, or -1 if matched. */
  readonly firstDivergence: number;
}

/**
 * Find the byte offset of the first difference between two byte arrays.
 * Returns -1 if they are identical (same length and contents).
 */
const findFirstDivergence = (a: Uint8Array, b: Uint8Array): number => {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return i;
  }
  if (a.length !== b.length) return len;
  return -1;
};

/**
 * Format a byte value as a hex string for display.
 */
const hexByte = (b: number): string => `0x${b.toString(16).padStart(2, "0")}`;

/**
 * Compare actual output bytes against a stored golden snapshot.
 *
 * If no snapshot exists and UPDATE_SNAPSHOTS is set, creates it.
 * If the snapshot exists and doesn't match, returns a detailed diff.
 *
 * @param snapshotPath - Path to the golden snapshot file.
 * @param actual - The actual output bytes from the build.
 * @returns A GoldenResult with pass/fail status and diff details.
 */
export const compareGolden = (
  snapshotPath: string,
  actual: Uint8Array,
): GoldenResult => {
  const updateMode = process.env["UPDATE_SNAPSHOTS"] === "1";

  if (!existsSync(snapshotPath)) {
    if (updateMode) {
      mkdirSync(dirname(snapshotPath), { recursive: true });
      writeFileSync(snapshotPath, actual);
      return {
        passed: true,
        actual,
        expected: null,
        message: `Snapshot created at ${snapshotPath} (${actual.length} bytes)`,
        firstDivergence: -1,
      };
    }
    return {
      passed: false,
      actual,
      expected: null,
      message: `No snapshot found at ${snapshotPath}. Run with UPDATE_SNAPSHOTS=1 to create it.`,
      firstDivergence: 0,
    };
  }

  const expected = new Uint8Array(readFileSync(snapshotPath));

  if (updateMode) {
    writeFileSync(snapshotPath, actual);
    return {
      passed: true,
      actual,
      expected,
      message: `Snapshot updated at ${snapshotPath} (${actual.length} bytes)`,
      firstDivergence: -1,
    };
  }

  const offset = findFirstDivergence(actual, expected);

  if (offset === -1) {
    return {
      passed: true,
      actual,
      expected,
      message: `Golden output matches (${actual.length} bytes)`,
      firstDivergence: -1,
    };
  }

  const actualByte = offset < actual.length ? hexByte(actual[offset]) : "EOF";
  const expectedByte =
    offset < expected.length ? hexByte(expected[offset]) : "EOF";

  return {
    passed: false,
    actual,
    expected,
    message:
      `Golden output mismatch:\n` +
      `  Expected: ${expected.length} bytes\n` +
      `  Actual:   ${actual.length} bytes\n` +
      `  First divergence at byte offset ${offset}: ` +
      `expected ${expectedByte}, got ${actualByte}`,
    firstDivergence: offset,
  };
};
