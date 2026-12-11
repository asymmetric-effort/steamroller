/**
 * @module optimize/aggressive-shake
 * @description Aggressive tree-shaking pass for the optimization loop.
 * Extends the base tree-shaking engine to identify and remove statically-proven
 * unused classes, functions, and variables. Emits structured warnings for
 * retained symbols that could not be proven unused.
 */

import type {
  Program,
  Statement,
  Expression,
  Identifier,
  ModuleDeclaration,
  BaseNode,
} from "../ast/types.js";
import type { OptimizationPass } from "./fixed-point-loop.js";

// ============================================================
// Usage analysis
// ============================================================

interface BindingInfo {
  readonly name: string;
  readonly stmtIndex: number;
  readonly kind: "function" | "class" | "variable";
  readonly isExported: boolean;
  readonly isSideEffectFree: boolean;
}

/**
 * Collect all top-level bindings and their usage.
 */
const analyzeBindings = (
  program: Program,
): {
  bindings: Map<string, BindingInfo>;
  usedNames: Set<string>;
} => {
  const bindings = new Map<string, BindingInfo>();
  const usedNames = new Set<string>();

  // Collect declarations
  for (let i = 0; i < program.body.length; i++) {
    const stmt = program.body[i];

    if (stmt.type === "FunctionDeclaration" && stmt.id) {
      bindings.set(stmt.id.name, {
        name: stmt.id.name,
        stmtIndex: i,
        kind: "function",
        isExported: false,
        isSideEffectFree: true,
      });
    }

    if (stmt.type === "ClassDeclaration" && stmt.id) {
      bindings.set(stmt.id.name, {
        name: stmt.id.name,
        stmtIndex: i,
        kind: "class",
        isExported: false,
        isSideEffectFree: !hasConstructorSideEffects(stmt),
      });
    }

    if (stmt.type === "VariableDeclaration") {
      for (const decl of stmt.declarations) {
        if (decl.id.type === "Identifier") {
          bindings.set(decl.id.name, {
            name: decl.id.name,
            stmtIndex: i,
            kind: "variable",
            isExported: false,
            isSideEffectFree: !hasExpressionSideEffects(decl.init),
          });
        }
      }
    }

    if (stmt.type === "ExportNamedDeclaration") {
      const decl = (stmt as unknown as { declaration: Statement | null })
        .declaration;
      if (decl?.type === "FunctionDeclaration" && (decl as any).id) {
        const name = (decl as any).id.name;
        bindings.set(name, {
          name,
          stmtIndex: i,
          kind: "function",
          isExported: true,
          isSideEffectFree: true,
        });
      }
    }
  }

  // Collect all identifier references (excluding declarations)
  collectReferences(program, bindings, usedNames);

  return { bindings, usedNames };
};

/**
 * Walk the AST and collect all identifier references.
 * Skips dead branches: consequent of `if (false)` and alternate of `if (true)`.
 */
const collectReferences = (
  node: unknown,
  bindings: ReadonlyMap<string, BindingInfo>,
  used: Set<string>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (n.type === "Identifier") {
    const name = n.name as string;
    if (bindings.has(name)) {
      used.add(name);
    }
  }

  // Handle IfStatement: skip dead branches for constant test literals
  if (n.type === "IfStatement") {
    const test = n.test as Record<string, unknown> | null | undefined;
    const isLiteralFalse =
      test !== null &&
      test !== undefined &&
      test.type === "Literal" &&
      test.value === false;
    const isLiteralTrue =
      test !== null &&
      test !== undefined &&
      test.type === "Literal" &&
      test.value === true;

    // Always collect references from the test expression
    collectReferences(test, bindings, used);

    if (isLiteralFalse) {
      // consequent is dead — skip it; walk alternate if present
      collectReferences(n.alternate, bindings, used);
    } else if (isLiteralTrue) {
      // alternate is dead — skip it; walk consequent
      collectReferences(n.consequent, bindings, used);
    } else {
      // Normal branch: walk both sides
      collectReferences(n.consequent, bindings, used);
      collectReferences(n.alternate, bindings, used);
    }
    return;
  }

  for (const key of Object.keys(n)) {
    if (
      key === "start" ||
      key === "end" ||
      key === "loc" ||
      key === "raw" ||
      key === "id"
    )
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          collectReferences(item, bindings, used);
      }
    } else if (value && typeof value === "object") {
      collectReferences(value, bindings, used);
    }
  }
};

const hasConstructorSideEffects = (node: unknown): boolean => {
  const n = node as Record<string, unknown>;
  if (!n || n.type !== "ClassDeclaration") return false;
  const body = (n.body as Record<string, unknown>)?.body as unknown[];
  if (!body) return false;
  return body.some(
    (m: any) => m.type === "MethodDefinition" && m.kind === "constructor",
  );
};

const hasExpressionSideEffects = (expr: Expression | null): boolean => {
  if (!expr) return false;
  if (expr.type === "Literal") return false;
  if (expr.type === "Identifier") return false;
  if (expr.type === "ArrayExpression") return false;
  if (expr.type === "ObjectExpression") return false;
  if (expr.type === "ArrowFunctionExpression") return false;
  if (expr.type === "FunctionExpression") return false;
  // Call expressions, new expressions, etc. have side effects
  return true;
};

// ============================================================
// Diagnostic warnings
// ============================================================

export interface ShakeWarning {
  readonly symbol: string;
  readonly file: string;
  readonly line: number;
  readonly reason: string;
}

// ============================================================
// Main pass
// ============================================================

/**
 * Collect warnings for symbols that are retained (not removed)
 * despite potentially being unused, with the reason for retention.
 */
export const collectRetainedWarnings = (
  program: Program,
): ReadonlyArray<ShakeWarning> => {
  const { bindings, usedNames } = analyzeBindings(program);
  const warnings: ShakeWarning[] = [];

  for (const [name, info] of bindings) {
    if (info.isExported) continue; // exported — no warning
    if (usedNames.has(name)) continue; // used — no warning

    if (!info.isSideEffectFree) {
      // Retained because of side effects
      const loc = program.body[info.stmtIndex]?.loc;
      warnings.push({
        symbol: name,
        file: loc?.source ?? "unknown",
        line: loc?.start?.line ?? 0,
        reason: `retained: ${info.kind} "${name}" has potential side effects`,
      });
    }
  }

  return warnings;
};

/**
 * Check if a statement has a #__PURE__ annotation in leading comments.
 */
const hasPureAnnotation = (stmt: Statement | ModuleDeclaration): boolean => {
  const comments = (
    stmt as unknown as { leadingComments?: ReadonlyArray<{ value: string }> }
  ).leadingComments;
  if (!comments) return false;
  return comments.some(
    (c) => c.value.includes("#__PURE__") || c.value.includes("@__PURE__"),
  );
};

/**
 * Perform aggressive tree-shaking on a program AST.
 * Removes unused bindings that are proven unreachable.
 * Statements with #__PURE__ annotations are treated as side-effect-free.
 */
export const aggressiveShake = (program: Program): Program => {
  const { bindings, usedNames } = analyzeBindings(program);

  // Find removable statements
  const removableIndices = new Set<number>();
  for (const [name, info] of bindings) {
    if (usedNames.has(name)) continue; // used

    const stmt = program.body[info.stmtIndex];
    // Exported bindings are normally kept (they are the public API).
    // Exception: if the binding has a #__PURE__ annotation AND is not referenced
    // by any non-export code within this module, it may be removed because the
    // annotation declares it has no side effects and the module-level tree-shaker
    // can safely drop it.
    if (info.isExported && !hasPureAnnotation(stmt)) continue;

    // Side-effect-free OR has #__PURE__ annotation → removable
    if (info.isSideEffectFree || hasPureAnnotation(stmt)) {
      removableIndices.add(info.stmtIndex);
    }
  }

  if (removableIndices.size === 0) return program;

  const newBody: Array<Statement | ModuleDeclaration> = [];
  for (let i = 0; i < program.body.length; i++) {
    if (!removableIndices.has(i)) {
      newBody.push(program.body[i]);
    }
  }

  return Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });
};

/**
 * Create an OptimizationPass for the fixed-point loop.
 */
export const createAggressiveShakePass = (): OptimizationPass => ({
  name: "aggressive-shake",
  transform: aggressiveShake,
});
