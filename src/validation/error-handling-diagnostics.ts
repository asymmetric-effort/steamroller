/**
 * @module validation/error-handling-diagnostics
 * @description Detects error-handling anti-patterns in the AST:
 * 1. Empty catch blocks (hide failures)
 * 2. Non-Error throw statements (throw "oops" instead of throw new Error())
 * 3. Return inside finally blocks (suppresses exceptions)
 * 4. Throw inside finally blocks (replaces original exception)
 *
 * Detection only — the AST is never rewritten. Each pattern is raised
 * through the condition table: warning by default, error in strict mode.
 */

import type {
  Program,
  Statement,
  Expression,
  BlockStatement,
  TryStatement,
  ThrowStatement,
  ReturnStatement,
  ModuleDeclaration,
} from "../ast/types.js";

// ============================================================
// Types
// ============================================================

export type ErrorPattern =
  "empty-catch" | "non-error-throw" | "return-in-finally" | "throw-in-finally";

export interface ErrorHandlingDiagnostic {
  readonly pattern: ErrorPattern;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly message: string;
  readonly suggestedFix?: string;
}

// ============================================================
// Detection
// ============================================================

/**
 * Run error-handling diagnostics on a program AST.
 * Detects anti-patterns without modifying the AST.
 *
 * @param program - The program AST to check.
 * @param file - Source file path for diagnostics.
 * @returns Array of diagnostics for each detected pattern.
 */
export const detectErrorHandlingIssues = (
  program: Program,
  file: string = "unknown",
): ReadonlyArray<ErrorHandlingDiagnostic> => {
  const diagnostics: ErrorHandlingDiagnostic[] = [];
  walkForIssues(program, file, diagnostics, false);
  return diagnostics;
};

/**
 * Walk the AST looking for error-handling anti-patterns.
 * @param inFinally - Whether we're currently inside a finally block.
 */
const walkForIssues = (
  node: unknown,
  file: string,
  diagnostics: ErrorHandlingDiagnostic[],
  inFinally: boolean,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // Check for try/catch/finally patterns
  if (n.type === "TryStatement") {
    const handler = n.handler as Record<string, unknown> | null;
    const finalizer = n.finalizer as Record<string, unknown> | null;

    // Check for empty catch
    if (handler) {
      const catchBody = handler.body as Record<string, unknown>;
      if (catchBody?.type === "BlockStatement") {
        const stmts = catchBody.body as unknown[];
        if (!stmts || stmts.length === 0) {
          const loc = getLoc(handler);
          diagnostics.push({
            pattern: "empty-catch",
            file,
            line: loc.line,
            column: loc.column,
            message:
              "Empty catch block silently swallows errors. Add error handling or re-throw.",
            suggestedFix:
              "Add `console.error(e)` or `throw e` inside the catch block.",
          });
        }
      }
    }

    // Walk the try block normally
    walkForIssues(n.block, file, diagnostics, inFinally);

    // Walk the catch handler normally
    if (handler) {
      walkForIssues(handler.body, file, diagnostics, inFinally);
    }

    // Walk the finally block with inFinally = true
    if (finalizer) {
      walkForIssues(finalizer, file, diagnostics, true);
    }

    return; // Don't recurse further — we handled children above
  }

  // Check for throw statements
  if (n.type === "ThrowStatement") {
    const argument = n.argument as Record<string, unknown> | null;

    // throw-in-finally
    if (inFinally) {
      const loc = getLoc(n);
      diagnostics.push({
        pattern: "throw-in-finally",
        file,
        line: loc.line,
        column: loc.column,
        message:
          "Throw inside a finally block replaces the original exception being propagated.",
        suggestedFix: "Move the throw outside the finally block.",
      });
    }

    // non-Error throw
    if (argument && !isErrorInstance(argument)) {
      const loc = getLoc(n);
      diagnostics.push({
        pattern: "non-error-throw",
        file,
        line: loc.line,
        column: loc.column,
        message: `Throwing a non-Error value loses the stack trace. Use \`throw new Error(...)\` instead.`,
        suggestedFix:
          "Wrap the value in `new Error()` to preserve the stack trace.",
      });
    }

    return; // No children to recurse into for throw
  }

  // Check for return-in-finally
  if (n.type === "ReturnStatement" && inFinally) {
    const loc = getLoc(n);
    diagnostics.push({
      pattern: "return-in-finally",
      file,
      line: loc.line,
      column: loc.column,
      message:
        "Return inside a finally block suppresses any exception that was being propagated.",
      suggestedFix:
        "Remove the return from the finally block, or move the logic before the try statement.",
    });
    return;
  }

  // Don't recurse into nested function scopes for finally tracking —
  // a return inside a nested function is NOT a return-in-finally
  if (
    inFinally &&
    (n.type === "FunctionDeclaration" ||
      n.type === "FunctionExpression" ||
      n.type === "ArrowFunctionExpression")
  ) {
    // Walk with inFinally = false (nested function scope)
    walkForIssues(n.body, file, diagnostics, false);
    return;
  }

  // Recurse into children
  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          walkForIssues(item, file, diagnostics, inFinally);
      }
    } else if (value && typeof value === "object") {
      walkForIssues(value, file, diagnostics, inFinally);
    }
  }
};

// ============================================================
// Helpers
// ============================================================

/**
 * Check if a throw argument is an Error instance.
 * Returns true for `new Error(...)`, `new TypeError(...)`, etc.
 * Returns false for strings, numbers, null, plain objects.
 */
const isErrorInstance = (node: Record<string, unknown>): boolean => {
  // new Error("msg"), new TypeError("msg"), etc.
  if (node.type === "NewExpression") {
    const callee = node.callee as Record<string, unknown>;
    if (callee?.type === "Identifier") {
      const name = callee.name as string;
      return (
        name === "Error" ||
        name === "TypeError" ||
        name === "RangeError" ||
        name === "ReferenceError" ||
        name === "SyntaxError" ||
        name === "URIError" ||
        name === "EvalError" ||
        name === "SteamrollerRangeError"
      );
    }
  }

  // Variable reference — could be an Error, we give benefit of the doubt
  if (node.type === "Identifier") {
    return true;
  }

  // Call expression — could return an Error, we give benefit of the doubt
  if (node.type === "CallExpression") {
    return true;
  }

  return false;
};

/**
 * Extract line/column from a node's loc property.
 */
const getLoc = (
  node: Record<string, unknown>,
): { line: number; column: number } => {
  const loc = node.loc as
    { start?: { line: number; column: number } } | undefined;
  return {
    line: loc?.start?.line ?? 0,
    column: loc?.start?.column ?? 0,
  };
};
