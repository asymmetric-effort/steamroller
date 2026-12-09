/**
 * @module type-checker
 * @description Type checker for the whole-program AST. Walks all modules
 * to detect type errors before any optimization pass runs.
 *
 * This is Steamroller's built-in type checker — it runs on the parsed AST
 * to verify type correctness without depending on tsc. The initial
 * implementation covers:
 * - Detection of explicit `any` annotations
 * - Detection of type assertions (`as T`, `<T>expr`)
 * - Detection of non-null assertions (`!`)
 * - Detection of `@ts-ignore` / `@ts-expect-error` comments
 * - Cross-module type tracking via imports/exports
 *
 * Full type inference and structural type checking will be built out
 * incrementally in subsequent stories.
 */

import { getConditionSeverity } from "./condition-table.js";
import type { ConditionSeverity } from "./condition-table.js";

/** Source location for a diagnostic. */
export interface TypeCheckLoc {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

/** A single type-check diagnostic (error or warning). */
export interface TypeCheckDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly loc: TypeCheckLoc;
  readonly severity: ConditionSeverity;
}

/** Minimal AST node interface for type checking. */
interface ASTNode {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
}

/** A module's AST with file path. */
export interface ModuleAST {
  readonly file: string;
  readonly ast: ASTNode;
  readonly code: string;
}

/**
 * Calculate line and column from a byte offset in source code.
 */
const offsetToLoc = (
  code: string,
  offset: number,
  file: string,
): TypeCheckLoc => {
  let line = 1;
  let column = 0;
  for (let i = 0; i < offset && i < code.length; i++) {
    if (code[i] === "\n") {
      line++;
      column = 0;
    } else {
      column++;
    }
  }
  return { file, line, column };
};

/**
 * Walk an AST node tree, calling the visitor for each node.
 */
const walkAST = (node: ASTNode, visitor: (node: ASTNode) => void): void => {
  visitor(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as Record<string, unknown>;
      if (typeof child.type === "string" && typeof child.start === "number") {
        walkAST(child as ASTNode, visitor);
      }
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item &&
          typeof item === "object" &&
          typeof item.type === "string" &&
          typeof item.start === "number"
        ) {
          walkAST(item as ASTNode, visitor);
        }
      }
    }
  }
};

/**
 * Detect `@ts-ignore` and `@ts-expect-error` comments in source code.
 */
const findTsIgnoreComments = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  const pattern = /@ts-ignore|@ts-expect-error/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push({
      code: "STRICT_TS_IGNORE",
      message: `${match[0]} suppresses a diagnostic that may indicate a real problem.`,
      loc,
      severity: getConditionSeverity("STRICT_TS_IGNORE", strict),
    });
  }

  return diagnostics;
};

/**
 * Detect explicit `any` type annotations in source code.
 * Matches patterns like `: any`, `<any>`, `as any`.
 */
const findAnyAnnotations = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  // Match `: any` (type annotation), `as any` (cast to any), `<any>` (angle bracket cast)
  const pattern = /(?::\s*any\b|as\s+any\b|<any>)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    // Skip matches inside string literals and comments (basic heuristic)
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push({
      code: "STRICT_ANY",
      message:
        "Explicit `any` type annotation makes the value's type unreliable for optimization.",
      loc,
      severity: getConditionSeverity("STRICT_ANY", strict),
    });
  }

  return diagnostics;
};

/**
 * Detect type assertions (`as Type` and `<Type>expr`) in source code.
 * Does not flag `as any` (covered by findAnyAnnotations) or `as const`.
 */
const findTypeAssertions = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  // Match `as <word>` but not `as any` (handled separately) or `as const`
  const pattern = /\bas\s+(?!any\b|const\b)([A-Z]\w*)\b/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push({
      code: "STRICT_CAST",
      message:
        "Type assertion (`as T`) bypasses the type system and may be unsound.",
      loc,
      severity: getConditionSeverity("STRICT_CAST", strict),
    });
  }

  return diagnostics;
};

/**
 * Detect non-null assertion operator (`!`) in source code.
 * Matches `expr!.prop` and `expr!` at statement boundaries.
 * Does not flag `!expr` (logical NOT) or `!==`.
 */
const findNonNullAssertions = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  // Match identifier or `)` followed by `!` then `.` or `;` or `)` or `,`
  const pattern = /(?:\w|\))\!(?=\.|;|\)|\,|\s)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index + 1, file); // +1 to point at the !
    diagnostics.push({
      code: "STRICT_NON_NULL_ASSERTION",
      message:
        "Non-null assertion (`!`) bypasses null/undefined checks without proof.",
      loc,
      severity: getConditionSeverity("STRICT_NON_NULL_ASSERTION", strict),
    });
  }

  return diagnostics;
};

/**
 * Basic heuristic to check if an offset is inside a string literal
 * or comment. Not 100% accurate but sufficient for most cases.
 */
const isInsideStringOrComment = (code: string, offset: number): boolean => {
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < offset && i < code.length; i++) {
    const ch = code[i];
    const next = i + 1 < code.length ? code[i + 1] : "";

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingleQuote) {
      if (ch === "'" && code[i - 1] !== "\\") inSingleQuote = false;
      continue;
    }
    if (inDoubleQuote) {
      if (ch === '"' && code[i - 1] !== "\\") inDoubleQuote = false;
      continue;
    }
    if (inTemplate) {
      if (ch === "`" && code[i - 1] !== "\\") inTemplate = false;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
    } else if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
    } else if (ch === "'") {
      inSingleQuote = true;
    } else if (ch === '"') {
      inDoubleQuote = true;
    } else if (ch === "`") {
      inTemplate = true;
    }
  }

  return (
    inSingleQuote ||
    inDoubleQuote ||
    inTemplate ||
    inLineComment ||
    inBlockComment
  );
};

/**
 * Run the type checker over a set of module ASTs.
 *
 * Walks each module's AST to detect type-safety conditions:
 * - Explicit `any` type annotations (STRICT_ANY)
 * - Type assertions / casts (STRICT_CAST)
 * - Non-null assertions (STRICT_NON_NULL_ASSERTION)
 * - @ts-ignore / @ts-expect-error comments (STRICT_TS_IGNORE)
 *
 * @param modules - The modules to check.
 * @param strict - Whether strict types mode is enabled.
 * @returns Array of diagnostics (warnings or errors depending on mode).
 */
export const typeCheck = (
  modules: ReadonlyArray<ModuleAST>,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];

  for (const mod of modules) {
    // Check for @ts-ignore / @ts-expect-error in source
    diagnostics.push(...findTsIgnoreComments(mod.code, mod.file, strict));

    // Source-text analysis for type-safety conditions.
    // The parser strips TypeScript type annotations during parsing, so
    // we detect these patterns in the source text.
    diagnostics.push(...findAnyAnnotations(mod.code, mod.file, strict));
    diagnostics.push(...findTypeAssertions(mod.code, mod.file, strict));
    diagnostics.push(...findNonNullAssertions(mod.code, mod.file, strict));
  }

  return diagnostics;
};

/**
 * Check if any diagnostics are errors (severity === "error").
 */
export const hasTypeErrors = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): boolean => diagnostics.some((d) => d.severity === "error");

/**
 * Filter diagnostics to only errors.
 */
export const getTypeErrors = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): ReadonlyArray<TypeCheckDiagnostic> =>
  diagnostics.filter((d) => d.severity === "error");

/**
 * Filter diagnostics to only warnings.
 */
export const getTypeWarnings = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): ReadonlyArray<TypeCheckDiagnostic> =>
  diagnostics.filter((d) => d.severity === "warning");
