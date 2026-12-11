/**
 * @module transforms/array-bounds
 * @description Array bounds checking guards. At runtime, throws when an
 * array index is out of bounds (negative, >= length, non-integer, NaN).
 *
 * At build time, literal out-of-bounds accesses are flagged as errors
 * in strict mode and warnings in default mode.
 */

import { SteamrollerRangeError } from "./number-guards.js";
import type {
  Program,
  Expression,
  Statement,
  ModuleDeclaration,
} from "../ast/types.js";

// ============================================================
// Runtime bounds check
// ============================================================

/**
 * Runtime guard for array index access.
 * Throws SteamrollerRangeError when:
 * - index < 0
 * - index >= arr.length
 * - index is not an integer (fractional, NaN, Infinity)
 *
 * @param arr - The array being accessed.
 * @param index - The index to check.
 * @returns The index unchanged if valid.
 * @throws {SteamrollerRangeError} If the index is out of bounds.
 */
export const __sr_checkBounds = (
  arr: ReadonlyArray<unknown>,
  index: unknown,
): number => {
  if (typeof index !== "number" || !Number.isFinite(index)) {
    throw new SteamrollerRangeError(
      `Array index must be a finite number, got ${typeof index === "number" ? (Number.isNaN(index) ? "NaN" : String(index)) : typeof index}: ${String(index)}`,
    );
  }

  if (!Number.isInteger(index)) {
    throw new SteamrollerRangeError(
      `Array index must be an integer, got ${index}`,
    );
  }

  if (index < 0) {
    throw new SteamrollerRangeError(
      `Array index ${index} is negative (array length: ${arr.length})`,
    );
  }

  if (index >= arr.length) {
    throw new SteamrollerRangeError(
      `Array index ${index} is out of bounds (array length: ${arr.length})`,
    );
  }

  return index;
};

// ============================================================
// Build-time out-of-bounds detection
// ============================================================

/** Diagnostic for build-time OOB detection. */
export interface BoundsDiagnostic {
  readonly kind: "out-of-bounds";
  readonly arrayName: string;
  readonly index: number;
  readonly arrayLength: number;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

/**
 * Detect literal out-of-bounds array accesses at build time.
 * e.g., `const a = [1, 2]; a[5]` → index 5 >= length 2.
 */
export const detectBuildTimeBoundsErrors = (
  program: Program,
  file: string = "unknown",
): ReadonlyArray<BoundsDiagnostic> => {
  const diagnostics: BoundsDiagnostic[] = [];

  // Track array literals and their lengths
  const arrayLengths = new Map<string, number>();

  for (const stmt of program.body) {
    if (stmt.type === "VariableDeclaration") {
      for (const decl of stmt.declarations) {
        if (
          decl.id.type === "Identifier" &&
          decl.init?.type === "ArrayExpression"
        ) {
          arrayLengths.set(decl.id.name, decl.init.elements.length);
        }
      }
    }
  }

  // Find literal index accesses on known arrays
  walkForBoundsErrors(program, arrayLengths, file, diagnostics);

  return diagnostics;
};

const walkForBoundsErrors = (
  node: unknown,
  arrayLengths: ReadonlyMap<string, number>,
  file: string,
  diagnostics: BoundsDiagnostic[],
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // Check for arr[literal] where arr has known length
  if (n.type === "MemberExpression" && n.computed === true) {
    const obj = n.object as Record<string, unknown>;
    const prop = n.property as Record<string, unknown>;

    if (obj?.type === "Identifier" && prop?.type === "Literal") {
      const arrayName = obj.name as string;
      const index = prop.value as number;
      const length = arrayLengths.get(arrayName);

      if (length !== undefined && typeof index === "number") {
        if (index < 0 || index >= length) {
          const loc = (
            n as { loc?: { start?: { line: number; column: number } } }
          ).loc?.start;
          diagnostics.push({
            kind: "out-of-bounds",
            arrayName,
            index,
            arrayLength: length,
            file,
            line: loc?.line ?? 0,
            column: loc?.column ?? 0,
            message: `Array "${arrayName}" access at index ${index} is out of bounds (length: ${length})`,
          });
        }
      }
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          walkForBoundsErrors(item, arrayLengths, file, diagnostics);
      }
    } else if (value && typeof value === "object") {
      walkForBoundsErrors(value, arrayLengths, file, diagnostics);
    }
  }
};
