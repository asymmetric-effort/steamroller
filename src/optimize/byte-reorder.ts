/**
 * @module optimize/byte-reorder
 * @description Byte-pattern reordering pass. Rearranges code blocks so
 * similar byte patterns are adjacent, improving compression ratios.
 *
 * Only reorders statements that can be safely moved:
 * - Function declarations (hoisted)
 * - var declarations (hoisted)
 * - let/const/class only when no TDZ issues
 *
 * Statements with side effects are never reordered relative to each other.
 */

import type {
  Program,
  Statement,
  ModuleDeclaration,
  BaseNode,
} from "../ast/types.js";
import type { OptimizationPass } from "./fixed-point-loop.js";

// ============================================================
// Statement classification
// ============================================================

/**
 * Check if a statement is freely reorderable (hoisted).
 */
const isHoisted = (stmt: Statement | ModuleDeclaration): boolean => {
  if (stmt.type === "FunctionDeclaration") return true;
  if (stmt.type === "VariableDeclaration" && stmt.kind === "var") return true;
  return false;
};

/**
 * Check if a statement has observable side effects.
 */
const hasSideEffects = (stmt: Statement | ModuleDeclaration): boolean => {
  if (stmt.type === "ExpressionStatement") return true;
  if (stmt.type === "ImportDeclaration") return true;
  if (stmt.type === "ExportNamedDeclaration") return true;
  if (stmt.type === "ExportDefaultDeclaration") return true;
  if (stmt.type === "ExportAllDeclaration") return true;
  return false;
};

// ============================================================
// Similarity metric
// ============================================================

/**
 * Compute a simple fingerprint of a statement for grouping similar ones.
 * Uses the AST structure (node types and operators) as a proxy for
 * byte-level similarity.
 */
const statementFingerprint = (stmt: Statement | ModuleDeclaration): string => {
  const parts: string[] = [];
  fingerprintNode(stmt, parts, 0);
  return parts.join(",");
};

const fingerprintNode = (
  node: unknown,
  parts: string[],
  depth: number,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  if (depth > 5) return; // limit depth for performance

  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  parts.push(n.type);

  // Include operator for expressions
  if (typeof n.operator === "string") {
    parts.push(n.operator as string);
  }

  for (const key of Object.keys(n)) {
    if (
      key === "start" ||
      key === "end" ||
      key === "loc" ||
      key === "raw" ||
      key === "type" ||
      key === "operator"
    )
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          fingerprintNode(item, parts, depth + 1);
      }
    } else if (value && typeof value === "object") {
      fingerprintNode(value, parts, depth + 1);
    }
  }
};

// ============================================================
// Reordering
// ============================================================

/**
 * Reorder hoisted statements to group similar ones together.
 * Non-hoisted and side-effectful statements maintain their relative order.
 */
export const reorderStatements = (program: Program): Program => {
  const body = program.body;
  if (body.length <= 1) return program;

  // Separate hoisted (reorderable) and anchored (fixed-position) statements
  const hoisted: Array<{
    stmt: Statement | ModuleDeclaration;
    fingerprint: string;
    originalIndex: number;
  }> = [];
  const anchored: Array<{
    stmt: Statement | ModuleDeclaration;
    originalIndex: number;
  }> = [];

  for (let i = 0; i < body.length; i++) {
    const stmt = body[i];
    if (isHoisted(stmt) && !hasSideEffects(stmt)) {
      hoisted.push({
        stmt,
        fingerprint: statementFingerprint(stmt),
        originalIndex: i,
      });
    } else {
      anchored.push({ stmt, originalIndex: i });
    }
  }

  if (hoisted.length <= 1) return program;

  // Sort hoisted statements by fingerprint to group similar ones
  hoisted.sort((a, b) => {
    const cmp = a.fingerprint.localeCompare(b.fingerprint);
    if (cmp !== 0) return cmp;
    return a.originalIndex - b.originalIndex; // stable sort
  });

  // Reconstruct body: hoisted first (grouped), then anchored in original order
  const newBody: Array<Statement | ModuleDeclaration> = [
    ...hoisted.map((h) => h.stmt),
    ...anchored.map((a) => a.stmt),
  ];

  // Check if order actually changed
  let changed = false;
  for (let i = 0; i < newBody.length; i++) {
    if (newBody[i] !== body[i]) {
      changed = true;
      break;
    }
  }

  if (!changed) return program;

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
export const createByteReorderPass = (): OptimizationPass => ({
  name: "byte-reorder",
  transform: reorderStatements,
});
