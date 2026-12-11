/**
 * @module transforms/number-guards
 * @description Number safety guards. At runtime, throws when a numeric value
 * is NaN, Infinity, or an unsafe integer (outside Number.MIN_SAFE_INTEGER to
 * Number.MAX_SAFE_INTEGER for integer-typed values).
 *
 * At build time, expressions proven to produce NaN or Infinity are flagged
 * as errors in strict mode and warnings in default mode.
 *
 * A large float that is not verified as an integer does NOT trigger the
 * safe-integer check — only NaN/Infinity checks apply.
 */

/**
 * Custom error class for Steamroller range violations.
 */
export class SteamrollerRangeError extends RangeError {
  readonly steamrollerGuard: boolean = true;

  constructor(message: string) {
    super(message);
    this.name = "SteamrollerRangeError";
  }
}

/**
 * Runtime guard for numeric values.
 *
 * Checks:
 * 1. Value must be typeof "number" (rejects strings, undefined, null, etc.)
 * 2. Value must not be NaN
 * 3. Value must not be Infinity or -Infinity
 * 4. If `isIntegerContext` is true, value must be a safe integer
 *
 * A large float (e.g., 1e300) in a non-integer context passes checks 1-3.
 *
 * @param value - The value to check.
 * @param isIntegerContext - Whether the value is used as an integer (array index, counter).
 * @returns The value unchanged if all checks pass.
 * @throws {SteamrollerRangeError} If any check fails.
 */
export const __sr_checkNum = (
  value: unknown,
  isIntegerContext: boolean = false,
): number => {
  if (typeof value !== "number") {
    throw new SteamrollerRangeError(
      `Expected a number but received ${typeof value}: ${String(value)}`,
    );
  }

  if (Number.isNaN(value)) {
    throw new SteamrollerRangeError(`NaN is not a valid numeric value`);
  }

  if (!Number.isFinite(value)) {
    throw new SteamrollerRangeError(`Infinity is not a valid numeric value`);
  }

  if (isIntegerContext && !Number.isSafeInteger(value)) {
    throw new SteamrollerRangeError(
      `Value ${value} is not a safe integer (outside Number.MIN_SAFE_INTEGER to Number.MAX_SAFE_INTEGER)`,
    );
  }

  return value;
};

// ============================================================
// Build-time NaN/Infinity detection
// ============================================================

import type {
  Program,
  Expression,
  Statement,
  BinaryExpression,
  Literal,
  ModuleDeclaration,
} from "../ast/types.js";

/** Diagnostic for build-time NaN/Infinity detection. */
export interface NumberDiagnostic {
  readonly kind: "NaN" | "Infinity";
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

/**
 * Detect expressions proven to produce NaN or Infinity at build time.
 * Checks literal division: 0/0 → NaN, n/0 → Infinity.
 */
export const detectBuildTimeNumberErrors = (
  program: Program,
  file: string = "unknown",
): ReadonlyArray<NumberDiagnostic> => {
  const diagnostics: NumberDiagnostic[] = [];
  walkForNumberErrors(program, file, diagnostics);
  return diagnostics;
};

const walkForNumberErrors = (
  node: unknown,
  file: string,
  diagnostics: NumberDiagnostic[],
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (n.type === "BinaryExpression" && n.operator === "/") {
    const left = n.left as Record<string, unknown>;
    const right = n.right as Record<string, unknown>;

    // Check for literal 0/0 → NaN
    if (
      left.type === "Literal" &&
      right.type === "Literal" &&
      (right as { value: unknown }).value === 0
    ) {
      const leftVal = (left as { value: unknown }).value;
      const loc = (n as { loc?: { start?: { line: number; column: number } } })
        .loc?.start;

      if (leftVal === 0) {
        diagnostics.push({
          kind: "NaN",
          file,
          line: loc?.line ?? 0,
          column: loc?.column ?? 0,
          message: "Division 0/0 produces NaN",
        });
      } else {
        diagnostics.push({
          kind: "Infinity",
          file,
          line: loc?.line ?? 0,
          column: loc?.column ?? 0,
          message: `Division ${String(leftVal)}/0 produces Infinity`,
        });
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
          walkForNumberErrors(item, file, diagnostics);
      }
    } else if (value && typeof value === "object") {
      walkForNumberErrors(value, file, diagnostics);
    }
  }
};
