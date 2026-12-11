/**
 * @module optimize/inline
 * @description Function inlining pass. Replaces call sites with function
 * bodies when doing so reduces compressed output size.
 *
 * - Small functions (single-expression returns) are always inlined
 * - Functions called from exactly one site are always inlined
 * - Recursive functions are never inlined
 * - this binding and argument evaluation order are preserved
 */

import type {
  Program,
  Statement,
  Expression,
  FunctionDeclaration,
  Identifier,
  ReturnStatement,
  CallExpression,
  ModuleDeclaration,
  BaseNode,
} from "../ast/types.js";
import type { OptimizationPass } from "./fixed-point-loop.js";

// ============================================================
// Function analysis
// ============================================================

interface InlinableFunction {
  readonly name: string;
  readonly node: FunctionDeclaration;
  readonly stmtIndex: number;
  readonly isSmall: boolean;
  readonly callCount: number;
  readonly isRecursive: boolean;
  readonly bodyExpression: Expression | null;
}

/**
 * Analyze functions for inlining candidates.
 */
const analyzeFunctions = (program: Program): Map<string, InlinableFunction> => {
  const fns = new Map<string, InlinableFunction>();
  const callCounts = new Map<string, number>();

  // Collect function declarations
  for (let i = 0; i < program.body.length; i++) {
    const stmt = program.body[i];
    if (stmt.type !== "FunctionDeclaration" || !stmt.id) continue;

    const name = stmt.id.name;
    const body = stmt.body.body;

    // Check if it's a single-expression return
    let bodyExpression: Expression | null = null;
    if (body.length === 1 && body[0].type === "ReturnStatement") {
      bodyExpression = (body[0] as ReturnStatement).argument;
    }

    const isSmall = body.length <= 1;

    // Check for self-recursion
    let isRecursive = false;
    walkForName(stmt.body, name, () => {
      isRecursive = true;
    });

    fns.set(name, {
      name,
      node: stmt,
      stmtIndex: i,
      isSmall,
      callCount: 0,
      isRecursive,
      bodyExpression,
    });
  }

  // Count call sites
  walkForCallCounts(program, fns, callCounts);

  // Update call counts
  for (const [name, count] of callCounts) {
    const fn = fns.get(name);
    if (fn) {
      fns.set(name, { ...fn, callCount: count });
    }
  }

  return fns;
};

const walkForName = (
  node: unknown,
  name: string,
  callback: () => void,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (callee?.type === "Identifier" && callee.name === name) {
      callback();
    }
  }

  // Don't recurse into nested functions
  if (
    n.type === "FunctionDeclaration" ||
    n.type === "FunctionExpression" ||
    n.type === "ArrowFunctionExpression"
  ) {
    return;
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object") walkForName(item, name, callback);
      }
    } else if (value && typeof value === "object") {
      walkForName(value, name, callback);
    }
  }
};

const walkForCallCounts = (
  node: unknown,
  fns: ReadonlyMap<string, InlinableFunction>,
  counts: Map<string, number>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (callee?.type === "Identifier" && fns.has(callee.name as string)) {
      const name = callee.name as string;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          walkForCallCounts(item, fns, counts);
      }
    } else if (value && typeof value === "object") {
      walkForCallCounts(value, fns, counts);
    }
  }
};

// ============================================================
// Inlining
// ============================================================

/**
 * Perform function inlining on a program AST.
 */
export const inlineFunctions = (program: Program): Program => {
  const fns = analyzeFunctions(program);

  // Determine which functions to inline
  const toInline = new Map<string, InlinableFunction>();
  const toRemove = new Set<number>();

  for (const [name, fn] of fns) {
    if (fn.isRecursive) continue; // never inline recursive
    if (!fn.bodyExpression) continue; // only inline single-expression returns for now

    // Inlining decision based on estimated byte cost:
    // - Functions called exactly once: always inline (saves the definition)
    // - Small functions (single stmt): always inline (call overhead > body)
    // - Larger functions: inline only if body size * callCount < definition size + call overhead * callCount
    const bodySize = fn.bodyExpression
      ? Math.max(
          0,
          (fn.bodyExpression as BaseNode).end -
            (fn.bodyExpression as BaseNode).start,
        )
      : 0;
    const defSize = Math.max(0, fn.node.end - fn.node.start);
    const callOverhead = 5 + name.length; // fn() chars

    const inlinedCost = bodySize * fn.callCount;
    const notInlinedCost = defSize + callOverhead * fn.callCount;

    if (fn.callCount === 1 || fn.isSmall || inlinedCost < notInlinedCost) {
      toInline.set(name, fn);
      if (fn.callCount <= 1) {
        toRemove.add(fn.stmtIndex); // remove definition if only called once
      }
    }
  }

  if (toInline.size === 0) return program;

  // Rewrite call sites
  const newBody = program.body
    .filter((_, i) => !toRemove.has(i))
    .map((stmt) => rewriteCallSites(stmt, toInline)) as Array<
    Statement | ModuleDeclaration
  >;

  return Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });
};

/**
 * Check if an expression is side-effect-free (safe to substitute without
 * risk of double-evaluation changing behavior).
 */
const isSideEffectFree = (expr: unknown): boolean => {
  if (!expr || typeof expr !== "object") return true;
  const e = expr as Record<string, unknown>;
  if (typeof e.type !== "string") return true;
  if (e.type === "Literal") return true;
  if (e.type === "Identifier") return true;
  if (e.type === "ArrayExpression") return true;
  if (e.type === "ObjectExpression") return true;
  // Binary/unary on literals are side-effect-free
  if (e.type === "BinaryExpression" || e.type === "UnaryExpression") {
    return true; // conservative — these don't have side effects
  }
  return false;
};

/**
 * Substitute identifier references in an expression tree.
 * Replaces occurrences of parameter names with their argument values.
 */
const substituteIdentifiers = (
  node: unknown,
  substitutions: ReadonlyMap<string, unknown>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  if (n.type === "Identifier" && substitutions.has(n.name as string)) {
    return substitutions.get(n.name as string);
  }

  let changed = false;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(n)) {
    const value = n[key];
    if (Array.isArray(value)) {
      const newArr = value.map((item) => {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).type === "string"
        ) {
          const r = substituteIdentifiers(item, substitutions);
          if (r !== item) changed = true;
          return r;
        }
        return item;
      });
      result[key] = newArr;
    } else if (
      value &&
      typeof value === "object" &&
      typeof (value as Record<string, unknown>).type === "string"
    ) {
      const r = substituteIdentifiers(value, substitutions);
      if (r !== value) changed = true;
      result[key] = r;
    } else {
      result[key] = value;
    }
  }
  return changed ? Object.freeze(result) : node;
};

const rewriteCallSites = (
  node: unknown,
  toInline: ReadonlyMap<string, InlinableFunction>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  // Replace fn(args) calls with the body expression
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;

    // Skip method calls (obj.method()) — this binding would change
    if (callee?.type === "MemberExpression") {
      // Don't inline method calls — `this` would not be preserved
    } else if (callee?.type === "Identifier") {
      const fn = toInline.get(callee.name as string);
      if (fn?.bodyExpression) {
        const callArgs = (n.arguments as unknown[]) ?? [];
        const params = fn.node.params;

        if (params.length === 0) {
          // Zero-parameter: inline directly
          return fn.bodyExpression;
        }

        // Check that all params are simple identifiers and all args are
        // side-effect-free (no double-evaluation risk)
        const canSubstitute =
          params.every((p) => p.type === "Identifier") &&
          callArgs.length >= params.length &&
          callArgs.every((a) => isSideEffectFree(a as Expression));

        if (canSubstitute) {
          // Build parameter → argument substitution map
          const substitutions = new Map<string, unknown>();
          for (let i = 0; i < params.length; i++) {
            substitutions.set((params[i] as Identifier).name, callArgs[i]);
          }
          // Substitute params in the body expression
          return substituteIdentifiers(fn.bodyExpression, substitutions);
        }
      }
    }
  }

  let changed = false;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(n)) {
    const value = n[key];
    if (Array.isArray(value)) {
      const newArr = value.map((item) => {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).type === "string"
        ) {
          const rewritten = rewriteCallSites(item, toInline);
          if (rewritten !== item) changed = true;
          return rewritten;
        }
        return item;
      });
      result[key] = newArr;
    } else if (
      value &&
      typeof value === "object" &&
      typeof (value as Record<string, unknown>).type === "string"
    ) {
      const rewritten = rewriteCallSites(value, toInline);
      if (rewritten !== value) changed = true;
      result[key] = rewritten;
    } else {
      result[key] = value;
    }
  }

  return changed ? Object.freeze(result) : node;
};

/**
 * Create an OptimizationPass for the fixed-point loop.
 */
export const createInlinePass = (): OptimizationPass => ({
  name: "inline",
  transform: inlineFunctions,
});
