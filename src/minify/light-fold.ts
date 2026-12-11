/**
 * @module minify/light-fold
 * @description Lightweight constant-folding pass that runs after structural
 * rewrites (code folding, class folding, recursion conversion, type-check
 * helpers) and before the main optimization loop.
 *
 * Folds:
 * - Arithmetic on numeric literals (2 + 3 → 5, 4 * 0 → 0)
 * - String concatenation ("a" + "b" → "ab")
 * - Boolean logic (true && false → false, !true → false)
 * - Conditional expressions with constant tests (true ? a : b → a)
 * - typeof on literals (typeof "hello" → "string")
 * - Comparisons of literals (1 === 1 → true)
 *
 * Does NOT fold expressions with potential side effects.
 */

import { foldConstants } from "./constant-fold.js";
import type { Program } from "../ast/types.js";

/**
 * Run the light constant-folding pass.
 *
 * This is the same constant-folding logic as the main pass, but positioned
 * specifically after structural rewrites to fold expressions introduced by
 * code injection, recursion conversion, and other structural transforms.
 *
 * @param program - The program AST after structural rewrites.
 * @returns A new Program with constant expressions folded.
 */
export const lightFold = (program: Program): Program => {
  return foldConstants(program);
};
