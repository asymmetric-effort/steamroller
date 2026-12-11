/**
 * @module diagnostics/formatter
 * @description Unified diagnostic message formatter. All warnings and errors
 * are routed through this module. Supports terminal (ANSI) and plain-text modes.
 *
 * Every diagnostic includes: what, where, why, how-to-fix, and a unique code.
 */

/** Severity level for diagnostics. */
export type DiagnosticSeverity = "error" | "warning" | "info";

/** A structured diagnostic message. */
export interface Diagnostic {
  /** Unique code (e.g., "SR001"). */
  readonly code: string;
  /** Severity level. */
  readonly severity: DiagnosticSeverity;
  /** What is wrong — concise description. */
  readonly what: string;
  /** File path. */
  readonly file?: string;
  /** Line number (1-based). */
  readonly line?: number;
  /** Column number (1-based). */
  readonly column?: number;
  /** Source code context (the line of code). */
  readonly source?: string;
  /** Why this matters. */
  readonly why: string;
  /** How to fix the issue. */
  readonly fix: string;
  /** Package name (for dependency warnings). */
  readonly packageName?: string;
  /** Byte cost of the unoptimizable pattern. */
  readonly byteCost?: number;
}

/** Diagnostic code registry — maps SR codes to string error codes. */
export const DIAGNOSTIC_CODES: Readonly<Record<string, string>> = {
  SR001: "EVAL",
  SR002: "FUNCTION_CONSTRUCTOR",
  SR003: "WITH_STATEMENT",
  SR004: "DYNAMIC_IMPORT",
  SR005: "DYNAMIC_REQUIRE",
  SR006: "COMPUTED_EXPORTS",
  SR007: "TOP_LEVEL_SIDE_EFFECT",
  SR008: "CIRCULAR_DEPENDENCY",
  SR009: "MISSING_EXPORT",
  SR010: "UNRESOLVED_IMPORT",
  SR011: "EMPTY_BUNDLE",
  SR012: "MIXED_EXPORTS",
  SR013: "DEPRECATED_FEATURE",
  SR014: "UNKNOWN_OPTION",
  SR015: "TYPE_ERROR",
};

/** Reverse lookup: string code → SR code. */
const REVERSE_CODES = new Map<string, string>();
for (const [sr, code] of Object.entries(DIAGNOSTIC_CODES)) {
  REVERSE_CODES.set(code, sr);
}

/**
 * Get the SR code for a string error code.
 */
export const getSRCode = (code: string): string => {
  return REVERSE_CODES.get(code) ?? code;
};

/** Collected diagnostics, sorted by file then line. */
const collected: Diagnostic[] = [];

/**
 * Emit a diagnostic. Collected for later formatting.
 */
export const emitDiagnostic = (diag: Diagnostic): void => {
  collected.push(diag);
};

/**
 * Get all collected diagnostics, sorted by file then line.
 */
export const getCollectedDiagnostics = (): ReadonlyArray<Diagnostic> => {
  return [...collected].sort((a, b) => {
    const fileComp = (a.file ?? "").localeCompare(b.file ?? "");
    if (fileComp !== 0) return fileComp;
    return (a.line ?? 0) - (b.line ?? 0);
  });
};

/**
 * Clear all collected diagnostics.
 */
export const clearDiagnostics = (): void => {
  collected.length = 0;
};

/** Output mode for the formatter. */
export type FormatMode = "terminal" | "plain";

/**
 * Format a single diagnostic as a string.
 *
 * @param diag - The diagnostic to format.
 * @param mode - Output mode (terminal with ANSI codes, or plain text).
 * @returns Formatted string.
 */
export const formatDiagnostic = (
  diag: Diagnostic,
  mode: FormatMode = "terminal",
): string => {
  const isTerminal = mode === "terminal";
  const lines: string[] = [];

  // Header: severity + code
  const sevLabel =
    diag.severity === "error"
      ? isTerminal
        ? "\x1b[31merror\x1b[0m"
        : "error"
      : diag.severity === "warning"
        ? isTerminal
          ? "\x1b[33mwarning\x1b[0m"
          : "warning"
        : isTerminal
          ? "\x1b[36minfo\x1b[0m"
          : "info";
  const codeStr = isTerminal
    ? `\x1b[90m[${diag.code}]\x1b[0m`
    : `[${diag.code}]`;
  lines.push(`${sevLabel} ${codeStr} ${diag.what}`);

  // Where: file:line:column
  if (diag.file) {
    const loc = diag.line
      ? diag.column
        ? `${diag.file}:${diag.line}:${diag.column}`
        : `${diag.file}:${diag.line}`
      : diag.file;
    const locStr = isTerminal ? `  \x1b[36m→\x1b[0m ${loc}` : `  → ${loc}`;
    lines.push(locStr);
  }

  // Context: source code with caret
  if (diag.source && diag.column) {
    const prefix = isTerminal ? "  \x1b[90m" : "  ";
    const suffix = isTerminal ? "\x1b[0m" : "";
    lines.push(`${prefix}${diag.source}${suffix}`);
    const caret = " ".repeat(diag.column - 1 + 2) + "^";
    const caretStr = isTerminal ? `\x1b[31m${caret}\x1b[0m` : caret;
    lines.push(caretStr);
  } else if (diag.source) {
    const prefix = isTerminal ? "  \x1b[90m" : "  ";
    const suffix = isTerminal ? "\x1b[0m" : "";
    lines.push(`${prefix}${diag.source}${suffix}`);
  }

  // Why
  const whyStr = isTerminal
    ? `  \x1b[33mWhy:\x1b[0m ${diag.why}`
    : `  Why: ${diag.why}`;
  lines.push(whyStr);

  // Fix
  const fixStr = isTerminal
    ? `  \x1b[32mFix:\x1b[0m ${diag.fix}`
    : `  Fix: ${diag.fix}`;
  lines.push(fixStr);

  // Byte cost
  if (diag.byteCost !== undefined) {
    const costStr = isTerminal
      ? `  \x1b[90mByte cost: ${diag.byteCost} bytes\x1b[0m`
      : `  Byte cost: ${diag.byteCost} bytes`;
    lines.push(costStr);
  }

  return lines.join("\n");
};

/**
 * Format all collected diagnostics.
 */
export const formatAllDiagnostics = (mode: FormatMode = "terminal"): string => {
  const sorted = getCollectedDiagnostics();
  return sorted.map((d) => formatDiagnostic(d, mode)).join("\n\n");
};

/** Log level for filtering output. */
export type LogLevel = "quiet" | "normal" | "verbose";

/**
 * Filter diagnostics by log level.
 * - quiet: errors only
 * - normal: errors + warnings
 * - verbose: errors + warnings + info
 */
export const filterByLogLevel = (
  diagnostics: ReadonlyArray<Diagnostic>,
  level: LogLevel,
): ReadonlyArray<Diagnostic> => {
  if (level === "verbose") return diagnostics;
  if (level === "quiet") {
    return diagnostics.filter((d) => d.severity === "error");
  }
  return diagnostics.filter((d) => d.severity !== "info");
};
