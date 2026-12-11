/**
 * @module diagnostics/dynamic-code
 * @description Detects dynamic code patterns that prevent optimization.
 * Emits structured warnings via the diagnostic formatter for:
 * eval(), Function(), with, dynamic import(), dynamic require(),
 * computed exports, and top-level side effects.
 */

import type { Diagnostic } from "./formatter.js";
import { emitDiagnostic } from "./formatter.js";

/** Patterns to detect and their diagnostic metadata. */
interface DynamicPattern {
  readonly regex: RegExp;
  readonly code: string;
  readonly what: string;
  readonly why: string;
  readonly fix: string;
}

const PATTERNS: ReadonlyArray<DynamicPattern> = [
  {
    regex: /\beval\s*\(/g,
    code: "SR001",
    what: "Use of eval()",
    why: "eval() prevents static analysis, tree-shaking, and minification of all reachable code",
    fix: "Replace eval() with a static alternative (JSON.parse, Function constructor with known input, or a lookup table)",
  },
  {
    regex: /\bnew\s+Function\s*\(/g,
    code: "SR002",
    what: "Use of Function() constructor",
    why: "The Function constructor creates code from strings at runtime, preventing static analysis",
    fix: "Replace with a regular function declaration or arrow function",
  },
  {
    regex: /\bwith\s*\(/g,
    code: "SR003",
    what: "Use of with statement",
    why: "with statements prevent scope analysis and all variable access within the block is deoptimized",
    fix: "Remove the with statement and use explicit property access instead",
  },
  {
    regex: /\bimport\s*\(\s*[^'"`\s)]/g,
    code: "SR004",
    what: "Dynamic import() with non-literal argument",
    why: "Non-literal import() arguments prevent code splitting and static chunk generation",
    fix: "Use a string literal in import() or refactor to a static import map",
  },
  {
    regex: /\brequire\s*\(\s*[^'"`\s)]/g,
    code: "SR005",
    what: "Dynamic require() with non-literal argument",
    why: "Non-literal require() cannot be statically resolved or converted to ES imports",
    fix: "Use a string literal in require() or convert to a static ES import",
  },
  {
    regex: /\bexports\s*\[[^\]]*[^'"`\d\]]/g,
    code: "SR006",
    what: "Computed property access on exports",
    why: "Computed exports prevent static analysis of which names are exported, blocking tree-shaking",
    fix: "Use static named exports instead of computed property assignment",
  },
];

/**
 * Get the source line containing the given position.
 */
const getSourceLine = (
  source: string,
  offset: number,
): { line: number; column: number; text: string } => {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === "\n") {
      line++;
      lineStart = i + 1;
    }
  }
  let lineEnd = source.indexOf("\n", offset);
  if (lineEnd === -1) lineEnd = source.length;
  return {
    line,
    column: offset - lineStart + 1,
    text: source.slice(lineStart, lineEnd),
  };
};

/**
 * Extract package name from a file path in node_modules.
 */
const getPackageName = (filePath: string): string | undefined => {
  const nmIdx = filePath.lastIndexOf("node_modules/");
  if (nmIdx === -1) return undefined;
  const afterNm = filePath.slice(nmIdx + 13);
  if (afterNm.startsWith("@")) {
    const parts = afterNm.split("/");
    return `${parts[0]}/${parts[1]}`;
  }
  return afterNm.split("/")[0];
};

/**
 * Estimate byte cost of a dynamic pattern occurrence.
 * Returns the length of the containing statement.
 */
const estimateByteCost = (source: string, matchStart: number): number => {
  // Find statement boundaries (semicolons or newlines)
  let start = matchStart;
  while (start > 0 && source[start - 1] !== "\n" && source[start - 1] !== ";") {
    start--;
  }
  let end = matchStart;
  while (end < source.length && source[end] !== "\n" && source[end] !== ";") {
    end++;
  }
  return end - start;
};

/** Config for dynamic code warning suppression. */
export interface DynamicCodeConfig {
  /** File patterns or package names to suppress warnings for. */
  readonly suppress?: ReadonlyArray<string>;
}

/**
 * Detect dynamic code patterns in source and emit diagnostics.
 *
 * @param source - The module source code.
 * @param filePath - The file path of the module.
 * @param config - Optional suppression config.
 * @returns Array of diagnostics emitted.
 */
export const detectDynamicCode = (
  source: string,
  filePath: string,
  config?: DynamicCodeConfig,
): ReadonlyArray<Diagnostic> => {
  const results: Diagnostic[] = [];
  const packageName = getPackageName(filePath);

  // Check suppression
  if (config?.suppress) {
    for (const pattern of config.suppress) {
      if (filePath.includes(pattern)) return results;
      if (packageName && packageName === pattern) return results;
    }
  }

  for (const pattern of PATTERNS) {
    const regex = new RegExp(pattern.regex.source, pattern.regex.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(source)) !== null) {
      const loc = getSourceLine(source, match.index);
      const byteCost = estimateByteCost(source, match.index);
      const diag: Diagnostic = {
        code: pattern.code,
        severity: "warning",
        what: pattern.what,
        file: filePath,
        line: loc.line,
        column: loc.column,
        source: loc.text.trim(),
        why: pattern.why,
        fix: pattern.fix,
        packageName,
        byteCost,
      };
      emitDiagnostic(diag);
      results.push(diag);
    }
  }

  // Detect top-level side effects (function calls at module top level)
  detectTopLevelSideEffects(source, filePath, packageName, results);

  return results;
};

/**
 * Detect top-level side-effectful statements that prevent tree-shaking.
 * Looks for bare function calls, IIFE, and assignments to globals at the top level.
 */
const detectTopLevelSideEffects = (
  source: string,
  filePath: string,
  packageName: string | undefined,
  results: Diagnostic[],
): void => {
  // Simple heuristic: top-level bare function calls (not assignments, not exports)
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // Skip empty, comments, imports, exports, declarations
    if (
      !line ||
      line.startsWith("//") ||
      line.startsWith("/*") ||
      line.startsWith("*") ||
      line.startsWith("import ") ||
      line.startsWith("export ") ||
      line.startsWith("const ") ||
      line.startsWith("let ") ||
      line.startsWith("var ") ||
      line.startsWith("function ") ||
      line.startsWith("class ") ||
      line.startsWith("type ") ||
      line.startsWith("interface ") ||
      line.startsWith("enum ") ||
      line.startsWith("declare ") ||
      line.startsWith("if ") ||
      line.startsWith("for ") ||
      line.startsWith("while ") ||
      line.startsWith("switch ") ||
      line.startsWith("try ") ||
      line.startsWith("return ") ||
      line.startsWith("}")
    ) {
      continue;
    }

    // Bare function call: identifier(args) or expression(); at top level
    if (/^[a-zA-Z_$][\w$]*\s*\(/.test(line) && !line.startsWith("module.")) {
      const byteCost = line.length;
      const diag: Diagnostic = {
        code: "SR007",
        severity: "warning",
        what: "Top-level side effect prevents tree-shaking",
        file: filePath,
        line: i + 1,
        column: 1,
        source: line,
        why: "This statement executes when the module is imported, preventing the module from being tree-shaken",
        fix: "Move the side effect into a function and call it explicitly, or mark the module as side-effect-free",
        packageName,
        byteCost,
      };
      emitDiagnostic(diag);
      results.push(diag);
    }
  }
};
