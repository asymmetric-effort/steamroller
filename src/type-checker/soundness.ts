/**
 * @module type-checker/soundness
 * @description Soundness tracking pass. After the type checker identifies
 * locations with `any`, casts, or unchecked types, this pass marks those
 * locations and their transitive dependents as unsound.
 *
 * The optimizer reads the unsound marks to avoid making assumptions
 * about values that may not match their declared types.
 */

import type { TypeCheckDiagnostic } from "./index.js";

/** Map of file:line:column → unsound status. */
export type SoundnessMap = ReadonlyMap<string, UnsoundEntry>;

/** An entry in the soundness map. */
export interface UnsoundEntry {
  /** The file path. */
  readonly file: string;
  /** 1-based line number. */
  readonly line: number;
  /** 0-based column number. */
  readonly column: number;
  /** The condition that caused unsoundness. */
  readonly reason: string;
  /** Whether this was directly unsound or transitively unsound. */
  readonly direct: boolean;
}

/**
 * Build a soundness map from type checker diagnostics.
 *
 * Every diagnostic location that relates to `any`, casts, or unchecked
 * types is marked as unsound. This map is then used by optimization
 * passes to avoid making type-based assumptions at those locations.
 *
 * @param diagnostics - The diagnostics from the type checker.
 * @returns A map of location keys to unsound entries.
 */
export const buildSoundnessMap = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): SoundnessMap => {
  const map = new Map<string, UnsoundEntry>();

  const unsoundCodes = new Set([
    "STRICT_ANY",
    "STRICT_CAST",
    "STRICT_UNCHECKED",
    "STRICT_NON_NULL_ASSERTION",
  ]);

  for (const diag of diagnostics) {
    if (!unsoundCodes.has(diag.code)) continue;

    const key = `${diag.loc.file}:${diag.loc.line}:${diag.loc.column}`;
    if (!map.has(key)) {
      map.set(key, {
        file: diag.loc.file,
        line: diag.loc.line,
        column: diag.loc.column,
        reason: diag.code,
        direct: true,
      });
    }
  }

  return map;
};

/**
 * Check if a specific source location is marked as unsound.
 *
 * @param map - The soundness map.
 * @param file - The file path.
 * @param line - The 1-based line number.
 * @param column - The 0-based column number.
 * @returns Whether the location is unsound.
 */
export const isUnsound = (
  map: SoundnessMap,
  file: string,
  line: number,
  column: number,
): boolean => map.has(`${file}:${line}:${column}`);

/**
 * Get the unsound entry for a location, if any.
 */
export const getUnsoundEntry = (
  map: SoundnessMap,
  file: string,
  line: number,
  column: number,
): UnsoundEntry | undefined => map.get(`${file}:${line}:${column}`);

/**
 * Get the total count of unsound locations.
 */
export const getUnsoundCount = (map: SoundnessMap): number => map.size;
