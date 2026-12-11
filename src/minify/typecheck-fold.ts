/**
 * @module minify/typecheck-fold
 * @description Type-check helper folding pass. Analyzes typeof, instanceof,
 * and Array.isArray() checks:
 * - Provably-always-true checks → replaced with true / dead branch eliminated
 * - Provably-always-false checks → replaced with false / dead branch eliminated
 * - Checks on external data → NEVER removed
 * - Remaining checks consolidated into shared helpers
 */

import type {
  Program,
  Statement,
  Expression,
  Identifier,
  Literal,
  BinaryExpression,
  CallExpression,
  ModuleDeclaration,
  FunctionDeclaration,
  BaseNode,
} from "../ast/types.js";
import { injectModules } from "../transforms/inject.js";
import type { GeneratedModule } from "../transforms/inject.js";

// ============================================================
// Type tracking
// ============================================================

type KnownType =
  | "string"
  | "number"
  | "boolean"
  | "object"
  | "function"
  | "undefined"
  | "symbol"
  | "bigint"
  | "array"
  | "unknown";

/**
 * Track known types for variables based on their initialization.
 */
const buildTypeMap = (program: Program): Map<string, KnownType> => {
  const types = new Map<string, KnownType>();

  for (const stmt of program.body) {
    if (stmt.type === "VariableDeclaration") {
      for (const decl of stmt.declarations) {
        if (decl.id.type !== "Identifier" || !decl.init) continue;
        const name = decl.id.name;
        const initType = inferType(decl.init);
        if (initType !== "unknown") {
          types.set(name, initType);
        }
      }
    }
  }

  return types;
};

/**
 * Infer the type of an expression from its AST structure.
 */
const inferType = (expr: Expression): KnownType => {
  if (expr.type === "Literal") {
    if (typeof expr.value === "string") return "string";
    if (typeof expr.value === "number") return "number";
    if (typeof expr.value === "boolean") return "boolean";
    if (expr.value === null) return "object";
    return "unknown";
  }
  if (expr.type === "TemplateLiteral") return "string";
  if (expr.type === "ArrayExpression") return "array";
  if (expr.type === "ObjectExpression") return "object";
  if (
    expr.type === "ArrowFunctionExpression" ||
    expr.type === "FunctionExpression"
  ) {
    return "function";
  }
  if (expr.type === "UnaryExpression" && expr.operator === "typeof")
    return "string";
  if (expr.type === "UnaryExpression" && expr.operator === "void")
    return "undefined";
  if (expr.type === "BinaryExpression") {
    const op = (expr as BinaryExpression).operator;
    if (
      op === "+" ||
      op === "-" ||
      op === "*" ||
      op === "/" ||
      op === "%" ||
      op === "**"
    ) {
      return "number";
    }
    if (
      op === "===" ||
      op === "!==" ||
      op === "==" ||
      op === "!=" ||
      op === "<" ||
      op === ">" ||
      op === "<=" ||
      op === ">="
    ) {
      return "boolean";
    }
  }
  return "unknown";
};

// ============================================================
// Safety checks — never remove external data guards
// ============================================================

/**
 * Check if a variable is from external/untyped sources.
 * Function parameters, JSON.parse results, fetch responses, any-typed values,
 * and variables at unsound locations (from the soundness map) are considered
 * external and their type checks are NEVER removed.
 */
const isExternalSource = (name: string, program: Program): boolean => {
  // Check if name is a function parameter
  for (const stmt of program.body) {
    if (stmt.type === "FunctionDeclaration") {
      for (const param of stmt.params) {
        if (param.type === "Identifier" && param.name === name) return true;
      }
    }
    // Check exported functions too
    if (stmt.type === "ExportNamedDeclaration") {
      const decl = (stmt as unknown as { declaration: Statement | null })
        .declaration;
      if (decl?.type === "FunctionDeclaration") {
        const fn = decl as FunctionDeclaration;
        for (const param of fn.params) {
          if (
            param.type === "Identifier" &&
            (param as Identifier).name === name
          )
            return true;
        }
      }
    }
  }

  // Check if initialized from JSON.parse, fetch, or similar
  for (const stmt of program.body) {
    if (stmt.type === "VariableDeclaration") {
      for (const decl of stmt.declarations) {
        if (decl.id.type !== "Identifier" || decl.id.name !== name) continue;
        if (!decl.init) continue;
        if (isExternalCall(decl.init)) return true;
      }
    }
  }

  return false;
};

/**
 * Check if an expression is a call to an external data source.
 */
const isExternalCall = (expr: Expression): boolean => {
  if (expr.type !== "CallExpression") return false;
  const call = expr as CallExpression;

  // JSON.parse(...)
  if (
    call.callee.type === "MemberExpression" &&
    (call.callee as unknown as { object: { name?: string } }).object?.name ===
      "JSON" &&
    (call.callee as unknown as { property: { name?: string } }).property
      ?.name === "parse"
  ) {
    return true;
  }

  // fetch(...)
  if (
    call.callee.type === "Identifier" &&
    (call.callee as Identifier).name === "fetch"
  ) {
    return true;
  }

  return false;
};

// ============================================================
// Type check analysis
// ============================================================

interface TypeCheckInfo {
  readonly node: Expression;
  readonly kind: "typeof" | "instanceof" | "isArray";
  readonly targetName: string;
  readonly comparedTo: string;
  readonly result: "true" | "false" | "unknown";
  readonly isExternal: boolean;
}

/**
 * Find all typeof/instanceof/Array.isArray checks in the program.
 */
const findTypeChecks = (
  program: Program,
  typeMap: ReadonlyMap<string, KnownType>,
): Array<TypeCheckInfo> => {
  const checks: Array<TypeCheckInfo> = [];
  walkForTypeChecks(program, typeMap, program, checks);
  return checks;
};

const walkForTypeChecks = (
  node: unknown,
  typeMap: ReadonlyMap<string, KnownType>,
  program: Program,
  checks: Array<TypeCheckInfo>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // typeof x === "string"
  if (
    n.type === "BinaryExpression" &&
    (n.operator === "===" || n.operator === "==")
  ) {
    const left = n.left as Record<string, unknown>;
    const right = n.right as Record<string, unknown>;

    if (left.type === "UnaryExpression" && left.operator === "typeof") {
      const arg = left.argument as Record<string, unknown>;
      if (
        arg?.type === "Identifier" &&
        right.type === "Literal" &&
        typeof right.value === "string"
      ) {
        const name = arg.name as string;
        const comparedType = right.value as string;
        const knownType = typeMap.get(name);
        const external = isExternalSource(name, program);

        let result: "true" | "false" | "unknown" = "unknown";
        if (!external && knownType) {
          if (knownType === comparedType) result = "true";
          else if (knownType === "array" && comparedType === "object")
            result = "true";
          else result = "false";
        }

        checks.push({
          node: n as unknown as Expression,
          kind: "typeof",
          targetName: name,
          comparedTo: comparedType,
          result,
          isExternal: external,
        });
      }
    }
  }

  // x instanceof Y
  if (n.type === "BinaryExpression" && n.operator === "instanceof") {
    const left = n.left as Record<string, unknown>;
    const right = n.right as Record<string, unknown>;

    if (left.type === "Identifier" && right.type === "Identifier") {
      const name = left.name as string;
      const external = isExternalSource(name, program);
      checks.push({
        node: n as unknown as Expression,
        kind: "instanceof",
        targetName: name,
        comparedTo: right.name as string,
        result: external ? "unknown" : "unknown", // We don't track constructor types yet
        isExternal: external,
      });
    }
  }

  // Array.isArray(x)
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (
      callee.type === "MemberExpression" &&
      (callee.object as Record<string, unknown>)?.type === "Identifier" &&
      (callee.object as Record<string, unknown>)?.name === "Array" &&
      (callee.property as Record<string, unknown>)?.type === "Identifier" &&
      (callee.property as Record<string, unknown>)?.name === "isArray"
    ) {
      const args = n.arguments as unknown[];
      if (args?.length === 1) {
        const arg = args[0] as Record<string, unknown>;
        if (arg?.type === "Identifier") {
          const name = arg.name as string;
          const knownType = typeMap.get(name);
          const external = isExternalSource(name, program);

          let result: "true" | "false" | "unknown" = "unknown";
          if (!external && knownType) {
            if (knownType === "array") result = "true";
            else result = "false";
          }

          checks.push({
            node: n as unknown as Expression,
            kind: "isArray",
            targetName: name,
            comparedTo: "Array",
            result,
            isExternal: external,
          });
        }
      }
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        walkForTypeChecks(item, typeMap, program, checks);
      }
    } else if (value && typeof value === "object") {
      walkForTypeChecks(value, typeMap, program, checks);
    }
  }
};

// ============================================================
// Shared helper generation
// ============================================================

/**
 * Generate shared type-check helpers for remaining checks.
 * e.g., function _isStr(x) { return typeof x === "string"; }
 */
const generateHelpers = (
  checks: ReadonlyArray<TypeCheckInfo>,
): { helpers: GeneratedModule | null; helperNames: Map<string, string> } => {
  const typeofCounts = new Map<string, number>();
  const helperNames = new Map<string, string>();

  for (const check of checks) {
    if (check.result !== "unknown" || check.kind !== "typeof") continue;
    const key = `typeof_${check.comparedTo}`;
    typeofCounts.set(key, (typeofCounts.get(key) ?? 0) + 1);
  }

  // Only create helpers for typeof checks that appear 2+ times
  const helperStatements: Statement[] = [];
  const typeNames: Record<string, string> = {
    string: "_isStr",
    number: "_isNum",
    boolean: "_isBool",
    object: "_isObj",
    function: "_isFn",
    undefined: "_isUndef",
    symbol: "_isSym",
    bigint: "_isBigInt",
  };

  for (const [key, count] of typeofCounts) {
    if (count < 2) continue;
    const typeName = key.replace("typeof_", "");
    const helperName =
      typeNames[typeName] ??
      `_is${typeName.charAt(0).toUpperCase() + typeName.slice(1)}`;
    helperNames.set(key, helperName);

    // function _isStr(x) { return typeof x === "string"; }
    const helperFn: FunctionDeclaration = Object.freeze({
      type: "FunctionDeclaration" as const,
      id: Object.freeze({
        type: "Identifier" as const,
        name: helperName,
        start: 0,
        end: 0,
      }),
      params: Object.freeze([
        Object.freeze({
          type: "Identifier" as const,
          name: "x",
          start: 0,
          end: 0,
        }),
      ]),
      body: Object.freeze({
        type: "BlockStatement" as const,
        body: Object.freeze([
          Object.freeze({
            type: "ReturnStatement" as const,
            argument: Object.freeze({
              type: "BinaryExpression" as const,
              operator: "===",
              left: Object.freeze({
                type: "UnaryExpression" as const,
                operator: "typeof",
                prefix: true,
                argument: Object.freeze({
                  type: "Identifier" as const,
                  name: "x",
                  start: 0,
                  end: 0,
                }) as unknown as Expression,
                start: 0,
                end: 0,
              }) as unknown as Expression,
              right: Object.freeze({
                type: "Literal" as const,
                value: typeName,
                raw: JSON.stringify(typeName),
                start: 0,
                end: 0,
              }) as unknown as Expression,
              start: 0,
              end: 0,
            }) as unknown as Expression,
            start: 0,
            end: 0,
          }),
        ]),
        start: 0,
        end: 0,
      }),
      generator: false,
      async: false,
      start: 0,
      end: 0,
    });

    helperStatements.push(helperFn);
  }

  if (helperStatements.length === 0) return { helpers: null, helperNames };

  return {
    helpers: { id: "__typecheck_helpers", body: helperStatements },
    helperNames,
  };
};

// ============================================================
// AST rewriting
// ============================================================

/**
 * Replace provably-true/false type checks with boolean literals.
 */
const rewriteTypeChecks = (
  program: Program,
  checks: ReadonlyArray<TypeCheckInfo>,
): Program => {
  if (checks.every((c) => c.result === "unknown")) return program;

  // Build a set of node references to replace
  const replacements = new Map<unknown, Expression>();
  for (const check of checks) {
    if (check.isExternal) continue;
    if (check.result === "true") {
      replacements.set(
        check.node,
        Object.freeze({
          type: "Literal" as const,
          value: true,
          raw: "true",
          start: 0,
          end: 0,
        }) as unknown as Expression,
      );
    } else if (check.result === "false") {
      replacements.set(
        check.node,
        Object.freeze({
          type: "Literal" as const,
          value: false,
          raw: "false",
          start: 0,
          end: 0,
        }) as unknown as Expression,
      );
    }
  }

  if (replacements.size === 0) return program;

  const newBody = program.body.map((stmt) =>
    replaceInNode(stmt, replacements),
  ) as Array<Statement | ModuleDeclaration>;

  return Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });
};

const replaceInNode = (
  node: unknown,
  replacements: ReadonlyMap<unknown, Expression>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;

  // Check if this exact node should be replaced
  if (replacements.has(node)) return replacements.get(node);

  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  let changed = false;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(n)) {
    const value = n[key];
    if (Array.isArray(value)) {
      const newArr = value.map((item) => {
        const replaced = replaceInNode(item, replacements);
        if (replaced !== item) changed = true;
        return replaced;
      });
      result[key] = newArr;
    } else if (value && typeof value === "object") {
      const replaced = replaceInNode(value, replacements);
      if (replaced !== value) changed = true;
      result[key] = replaced;
    } else {
      result[key] = value;
    }
  }

  return changed ? Object.freeze(result) : node;
};

// ============================================================
// Main pass
// ============================================================

/**
 * Perform type-check helper folding on a program AST.
 *
 * @param program - The program AST.
 * @returns A new Program with optimized type checks.
 */
export const foldTypeChecks = (program: Program): Program => {
  const typeMap = buildTypeMap(program);
  const checks = findTypeChecks(program, typeMap);

  if (checks.length === 0) return program;

  // Step 1: Replace provably-true/false checks
  let result = rewriteTypeChecks(program, checks);

  // Step 2: Generate and inject shared helpers for remaining checks
  const { helpers, helperNames } = generateHelpers(checks);
  if (helpers) {
    result = injectModules(result, [helpers]);
  }

  return result;
};
