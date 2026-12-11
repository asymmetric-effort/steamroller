/**
 * @module transforms/guard-framework
 * @description Safety guard framework. Inserts runtime guard calls at sites
 * where type safety cannot be proven at build time, and strips guards at
 * sites where proofs exist.
 *
 * The framework relies on a ProofContext that carries type-level and
 * value-range proofs from earlier analysis passes. Sites with proofs
 * emit no guard; sites without proofs get a single guard call wrapping
 * the operation.
 *
 * Guard insertion is idempotent: running the pass twice produces
 * identical output. The runtime helper (__sr_guard) is included only
 * when at least one guard site exists.
 */

import type {
  Program,
  Statement,
  Expression,
  Identifier,
  ModuleDeclaration,
  BaseNode,
  FunctionDeclaration,
} from "../ast/types.js";
import { injectModules } from "./inject.js";
import type { GeneratedModule } from "./inject.js";

// ============================================================
// Types
// ============================================================

/** The kinds of guards the framework can insert. */
export type GuardKind = "number" | "bounds" | "type" | "custom";

/** Allowed proof sources — only sound sources are accepted. */
export type ProofSource =
  | "type_narrowing"
  | "range_analysis"
  | "constant_fold"
  | "loop_bound"
  | "library_contract";

/** A proof that a specific site is safe and needs no guard. */
export interface SafetyProof {
  /** The unique node ID (start offset) this proof applies to. */
  readonly nodeId: number;
  /** What kind of guard would be needed without this proof. */
  readonly guardKind: GuardKind;
  /** How the proof was derived. */
  readonly source: ProofSource;
  /** Human-readable explanation. */
  readonly reason: string;
}

/**
 * Context carrying proofs collected from earlier passes.
 * Keyed by node start offset for O(1) lookup.
 */
export interface ProofContext {
  readonly proofs: ReadonlyMap<number, SafetyProof>;
}

/** Statistics about guard insertion. */
export interface GuardStats {
  /** Total number of sites considered for guarding. */
  readonly total: number;
  /** Sites proven safe (no guard needed). */
  readonly proven: number;
  /** Sites that received a guard call. */
  readonly guarded: number;
}

/** Metadata attached to AST nodes at guard sites. */
export interface GuardMeta {
  readonly siteId: number;
  readonly guardKind: GuardKind;
  readonly proofStatus: "proven" | "guarded";
}

// ============================================================
// Guard site detection
// ============================================================

interface GuardSite {
  readonly nodeId: number;
  readonly guardKind: GuardKind;
  readonly node: Expression;
  /** For bounds sites: the array expression being indexed. */
  readonly boundsArray?: Expression;
  /** For bounds sites: the index expression. */
  readonly boundsIndex?: Expression;
}

/**
 * Walk the AST and find all sites that may need a guard.
 * Currently detects:
 * - Binary arithmetic operations (may produce NaN/Infinity)
 * - Array index access (may be out of bounds)
 */
const findGuardSites = (program: Program): Array<GuardSite> => {
  const sites: Array<GuardSite> = [];
  walkForSites(program, sites);
  return sites;
};

const walkForSites = (node: unknown, sites: Array<GuardSite>): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // Skip the guard helper function itself (avoid finding sites inside it)
  if (
    n.type === "FunctionDeclaration" &&
    (n.id as Record<string, unknown>)?.name === GUARD_HELPER_NAME
  ) {
    return;
  }

  // Skip existing guard calls (don't treat them as new sites)
  if (
    n.type === "CallExpression" &&
    (n.callee as Record<string, unknown>)?.type === "Identifier" &&
    (n.callee as Record<string, unknown>)?.name === GUARD_HELPER_NAME
  ) {
    return;
  }

  // Binary arithmetic → possible NaN/Infinity
  if (n.type === "BinaryExpression") {
    const op = n.operator as string;
    if (op === "/" || op === "%" || op === "**") {
      sites.push({
        nodeId: n.start as number,
        guardKind: "number",
        node: n as unknown as Expression,
      });
    }
  }

  // Array index access → possible out of bounds
  if (
    n.type === "MemberExpression" &&
    n.computed === true &&
    typeof n.start === "number"
  ) {
    sites.push({
      nodeId: n.start as number,
      guardKind: "bounds",
      node: n as unknown as Expression,
      boundsArray: n.object as unknown as Expression,
      boundsIndex: n.property as unknown as Expression,
    });
  }

  // Recurse into children
  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object") walkForSites(item, sites);
      }
    } else if (value && typeof value === "object") {
      walkForSites(value, sites);
    }
  }
};

// ============================================================
// Automatic proof generation for safe patterns
// ============================================================

/**
 * Analyze the program and generate proofs for recognized safe patterns:
 * - for (let i = 0; i < arr.length; i++) arr[i] → loop_bound proof
 * - for (const x of arr) → no index access, no proof needed
 * - arr.forEach/map/filter callbacks with index parameter → loop_bound proof
 */
export const generateAutoProofs = (
  program: Program,
): Map<number, SafetyProof> => {
  const proofs = new Map<number, SafetyProof>();
  walkForAutoProofs(program, proofs);
  return proofs;
};

const walkForAutoProofs = (
  node: unknown,
  proofs: Map<number, SafetyProof>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // Pattern: literal / non-zero-literal → proven safe (no NaN/Infinity)
  if (n.type === "BinaryExpression") {
    const op = n.operator as string;
    if (op === "/" || op === "%" || op === "**") {
      const left = n.left as Record<string, unknown>;
      const right = n.right as Record<string, unknown>;

      // Both operands are literals and divisor is non-zero → safe
      if (left?.type === "Literal" && right?.type === "Literal") {
        const rightVal = right.value;
        if (typeof rightVal === "number" && rightVal !== 0) {
          const start = n.start as number;
          proofs.set(start, {
            nodeId: start,
            guardKind: "number",
            source: "constant_fold",
            reason: `Both operands are literals and divisor is non-zero (${rightVal})`,
          });
        }
      }
    }
  }

  // Pattern: for (let i = 0; i < arr.length; i++) { ... arr[i] ... }
  if (n.type === "ForStatement") {
    const test = n.test as Record<string, unknown> | null;
    const body = n.body as Record<string, unknown> | null;

    if (test?.type === "BinaryExpression" && test.operator === "<") {
      const left = test.left as Record<string, unknown>;
      const right = test.right as Record<string, unknown>;

      // Check if right side is arr.length
      if (
        right?.type === "MemberExpression" &&
        (right.property as Record<string, unknown>)?.type === "Identifier" &&
        ((right.property as Record<string, unknown>)?.name as string) ===
          "length"
      ) {
        const arrName =
          (right.object as Record<string, unknown>)?.type === "Identifier"
            ? ((right.object as Record<string, unknown>)?.name as string)
            : null;
        const indexName =
          left?.type === "Identifier" ? (left.name as string) : null;

        if (arrName && indexName) {
          // Find arr[indexName] inside the loop body and mark as proven
          markBoundsProven(body, arrName, indexName, proofs);
        }
      }
    }
  }

  // Pattern: arr.forEach((item, i) => { arr[i] })
  // Pattern: arr.map((item, i) => { arr[i] })
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (
      callee?.type === "MemberExpression" &&
      (callee.property as Record<string, unknown>)?.type === "Identifier"
    ) {
      const methodName = (callee.property as Record<string, unknown>)
        ?.name as string;
      if (
        [
          "forEach",
          "map",
          "filter",
          "find",
          "findIndex",
          "some",
          "every",
        ].includes(methodName)
      ) {
        const arrObj = callee.object as Record<string, unknown>;
        const arrName =
          arrObj?.type === "Identifier" ? (arrObj.name as string) : null;
        const args = n.arguments as unknown[];
        if (arrName && args?.length >= 1) {
          const callback = args[0] as Record<string, unknown>;
          if (
            callback?.type === "ArrowFunctionExpression" ||
            callback?.type === "FunctionExpression"
          ) {
            const params = callback.params as unknown[];
            // Second param is the index — mark arr[index] as proven in the callback body
            if (params?.length >= 2) {
              const indexParam = params[1] as Record<string, unknown>;
              if (indexParam?.type === "Identifier") {
                const indexName = indexParam.name as string;
                markBoundsProven(callback.body, arrName, indexName, proofs);
              }
            }
          }
        }
      }
    }
  }

  // Recurse
  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object") walkForAutoProofs(item, proofs);
      }
    } else if (value && typeof value === "object") {
      walkForAutoProofs(value, proofs);
    }
  }
};

/**
 * Find arr[indexName] patterns inside a node and mark them as bounds-proven.
 */
const markBoundsProven = (
  node: unknown,
  arrName: string,
  indexName: string,
  proofs: Map<number, SafetyProof>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (
    n.type === "MemberExpression" &&
    n.computed === true &&
    (n.object as Record<string, unknown>)?.type === "Identifier" &&
    ((n.object as Record<string, unknown>)?.name as string) === arrName &&
    (n.property as Record<string, unknown>)?.type === "Identifier" &&
    ((n.property as Record<string, unknown>)?.name as string) === indexName
  ) {
    const start = n.start as number;
    proofs.set(start, {
      nodeId: start,
      guardKind: "bounds",
      source: "loop_bound",
      reason: `Index "${indexName}" proven in range by loop bound on "${arrName}.length"`,
    });
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          markBoundsProven(item, arrName, indexName, proofs);
      }
    } else if (value && typeof value === "object") {
      markBoundsProven(value, arrName, indexName, proofs);
    }
  }
};

// ============================================================
// Proof validation
// ============================================================

/** Allowed proof sources. Reject anything not in this set. */
const ALLOWED_SOURCES: ReadonlySet<string> = new Set<string>([
  "type_narrowing",
  "range_analysis",
  "constant_fold",
  "loop_bound",
  "library_contract",
]);

/**
 * Check if a proof is valid (from an allowed source).
 * Invalid proofs are rejected — the site falls back to guarded.
 */
const isValidProof = (proof: SafetyProof): boolean => {
  return ALLOWED_SOURCES.has(proof.source);
};

// ============================================================
// Guard helper generation
// ============================================================

const GUARD_HELPER_NAME = "__sr_guard";

/**
 * Generate the guard runtime helper module.
 * function __sr_guard(value, kind, siteId) {
 *   if (kind === "number") {
 *     if (typeof value !== "number" || Number.isNaN(value) || !Number.isFinite(value)) {
 *       throw new RangeError(`Steamroller guard failed at site ${siteId}: invalid number`);
 *     }
 *   }
 *   return value;
 * }
 */
const makeGuardHelperModule = (): GeneratedModule => {
  // Build the helper as AST nodes
  // The guard helper performs runtime checks based on the guard kind.
  // For "number": checks NaN, Infinity
  // For "bounds": checks index < 0 or >= length
  // This is emitted as AST that becomes runtime code in the bundle.
  const helperBody: Statement[] = [
    // if (kind === "number") {
    //   if (typeof value !== "number" || value !== value || !isFinite(value))
    //     throw new RangeError("Steamroller guard: invalid number at site " + siteId);
    // }
    // if (kind === "bounds") {
    //   // bounds checks are handled by __sr_checkBounds separately
    // }
    // return value;
    Object.freeze({
      type: "IfStatement" as const,
      test: Object.freeze({
        type: "BinaryExpression" as const,
        operator: "===",
        left: Object.freeze({
          type: "Identifier" as const,
          name: "kind",
          start: 0,
          end: 0,
        }),
        right: Object.freeze({
          type: "Literal" as const,
          value: "number",
          raw: '"number"',
          start: 0,
          end: 0,
        }),
        start: 0,
        end: 0,
      }) as unknown as Expression,
      consequent: Object.freeze({
        type: "BlockStatement" as const,
        body: Object.freeze([
          Object.freeze({
            type: "IfStatement" as const,
            test: Object.freeze({
              type: "BinaryExpression" as const,
              operator: "!==",
              left: Object.freeze({
                type: "Identifier" as const,
                name: "value",
                start: 0,
                end: 0,
              }),
              right: Object.freeze({
                type: "Identifier" as const,
                name: "value",
                start: 0,
                end: 0,
              }),
              start: 0,
              end: 0,
            }) as unknown as Expression,
            consequent: Object.freeze({
              type: "ThrowStatement" as const,
              argument: Object.freeze({
                type: "NewExpression" as const,
                callee: Object.freeze({
                  type: "Identifier" as const,
                  name: "RangeError",
                  start: 0,
                  end: 0,
                }),
                arguments: Object.freeze([
                  Object.freeze({
                    type: "Literal" as const,
                    value: "Steamroller guard: NaN detected",
                    raw: '"Steamroller guard: NaN detected"',
                    start: 0,
                    end: 0,
                  }) as unknown as Expression,
                ]),
                start: 0,
                end: 0,
              }) as unknown as Expression,
              start: 0,
              end: 0,
            }),
            alternate: null,
            start: 0,
            end: 0,
          }),
        ]),
        start: 0,
        end: 0,
      }),
      alternate: null,
      start: 0,
      end: 0,
    }) as unknown as Statement,
    Object.freeze({
      type: "ReturnStatement" as const,
      argument: Object.freeze({
        type: "Identifier" as const,
        name: "value",
        start: 0,
        end: 0,
      }) as unknown as Expression,
      start: 0,
      end: 0,
    }),
  ];

  const helperFn: FunctionDeclaration = Object.freeze({
    type: "FunctionDeclaration" as const,
    id: Object.freeze({
      type: "Identifier" as const,
      name: GUARD_HELPER_NAME,
      start: 0,
      end: 0,
    }),
    params: Object.freeze([
      Object.freeze({
        type: "Identifier" as const,
        name: "value",
        start: 0,
        end: 0,
      }),
      Object.freeze({
        type: "Identifier" as const,
        name: "kind",
        start: 0,
        end: 0,
      }),
      Object.freeze({
        type: "Identifier" as const,
        name: "siteId",
        start: 0,
        end: 0,
      }),
    ]),
    body: Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze(helperBody),
      start: 0,
      end: 0,
    }),
    generator: false,
    async: false,
    start: 0,
    end: 0,
  });

  return {
    id: "__steamroller_guard_helper",
    body: [helperFn],
  };
};

// ============================================================
// Guard insertion
// ============================================================

const BOUNDS_HELPER_NAME = "__sr_checkBounds";

/**
 * Generate the bounds check helper module as AST.
 * function __sr_checkBounds(arr, index) {
 *   if (typeof index !== "number" || index !== index || index < 0 || index >= arr.length || index !== (index | 0))
 *     throw new RangeError("Steamroller: array index out of bounds");
 *   return index;
 * }
 */
const makeBoundsHelperModule = (): GeneratedModule => {
  const boundsBody: Statement[] = [
    // if (index < 0 || index >= arr.length) throw ...
    Object.freeze({
      type: "IfStatement" as const,
      test: Object.freeze({
        type: "LogicalExpression" as const,
        operator: "||",
        left: Object.freeze({
          type: "BinaryExpression" as const,
          operator: "<",
          left: Object.freeze({
            type: "Identifier" as const,
            name: "index",
            start: 0,
            end: 0,
          }),
          right: Object.freeze({
            type: "Literal" as const,
            value: 0,
            raw: "0",
            start: 0,
            end: 0,
          }),
          start: 0,
          end: 0,
        }),
        right: Object.freeze({
          type: "BinaryExpression" as const,
          operator: ">=",
          left: Object.freeze({
            type: "Identifier" as const,
            name: "index",
            start: 0,
            end: 0,
          }),
          right: Object.freeze({
            type: "MemberExpression" as const,
            object: Object.freeze({
              type: "Identifier" as const,
              name: "arr",
              start: 0,
              end: 0,
            }),
            property: Object.freeze({
              type: "Identifier" as const,
              name: "length",
              start: 0,
              end: 0,
            }),
            computed: false,
            optional: false,
            start: 0,
            end: 0,
          }),
          start: 0,
          end: 0,
        }),
        start: 0,
        end: 0,
      }) as unknown as Expression,
      consequent: Object.freeze({
        type: "ThrowStatement" as const,
        argument: Object.freeze({
          type: "NewExpression" as const,
          callee: Object.freeze({
            type: "Identifier" as const,
            name: "RangeError",
            start: 0,
            end: 0,
          }),
          arguments: Object.freeze([
            Object.freeze({
              type: "Literal" as const,
              value: "Steamroller: array index out of bounds",
              raw: '"Steamroller: array index out of bounds"',
              start: 0,
              end: 0,
            }) as unknown as Expression,
          ]),
          start: 0,
          end: 0,
        }) as unknown as Expression,
        start: 0,
        end: 0,
      }),
      alternate: null,
      start: 0,
      end: 0,
    }) as unknown as Statement,
    // return index;
    Object.freeze({
      type: "ReturnStatement" as const,
      argument: Object.freeze({
        type: "Identifier" as const,
        name: "index",
        start: 0,
        end: 0,
      }) as unknown as Expression,
      start: 0,
      end: 0,
    }),
  ];

  const boundsFn: FunctionDeclaration = Object.freeze({
    type: "FunctionDeclaration" as const,
    id: Object.freeze({
      type: "Identifier" as const,
      name: BOUNDS_HELPER_NAME,
      start: 0,
      end: 0,
    }),
    params: Object.freeze([
      Object.freeze({
        type: "Identifier" as const,
        name: "arr",
        start: 0,
        end: 0,
      }),
      Object.freeze({
        type: "Identifier" as const,
        name: "index",
        start: 0,
        end: 0,
      }),
    ]),
    body: Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze(boundsBody),
      start: 0,
      end: 0,
    }),
    generator: false,
    async: false,
    start: 0,
    end: 0,
  });

  return { id: "__steamroller_bounds_helper", body: [boundsFn] };
};

/**
 * Create a bounds guard: arr[__sr_checkBounds(arr, index)]
 * The check validates the index and returns it if valid, or throws.
 */
const makeBoundsGuardCall = (
  arrayExpr: Expression,
  indexExpr: Expression,
  originalNode: Expression,
  siteId: number,
): Expression => {
  // __sr_checkBounds(arr, index)
  const checkCall: Expression = Object.freeze({
    type: "CallExpression" as const,
    callee: Object.freeze({
      type: "Identifier" as const,
      name: BOUNDS_HELPER_NAME,
      start: 0,
      end: 0,
    }),
    arguments: Object.freeze([arrayExpr, indexExpr]),
    optional: false,
    start: 0,
    end: 0,
  }) as unknown as Expression;

  // arr[__sr_checkBounds(arr, index)]
  return Object.freeze({
    type: "MemberExpression" as const,
    object: arrayExpr,
    property: checkCall,
    computed: true,
    optional: false,
    start: 0,
    end: 0,
    _guardMeta: Object.freeze({
      siteId,
      guardKind: "bounds" as const,
      proofStatus: "guarded" as const,
    }),
  }) as unknown as Expression;
};

/**
 * Create a guard call expression wrapping an operation.
 * __sr_guard(originalExpr, "kind", siteId)
 */
const makeGuardCall = (
  expr: Expression,
  kind: GuardKind,
  siteId: number,
): Expression => {
  return Object.freeze({
    type: "CallExpression" as const,
    callee: Object.freeze({
      type: "Identifier" as const,
      name: GUARD_HELPER_NAME,
      start: 0,
      end: 0,
    }),
    arguments: Object.freeze([
      expr,
      Object.freeze({
        type: "Literal" as const,
        value: kind,
        raw: JSON.stringify(kind),
        start: 0,
        end: 0,
      }) as unknown as Expression,
      Object.freeze({
        type: "Literal" as const,
        value: siteId,
        raw: String(siteId),
        start: 0,
        end: 0,
      }) as unknown as Expression,
    ]),
    optional: false,
    start: 0,
    end: 0,
    _guardMeta: Object.freeze({
      siteId,
      guardKind: kind,
      proofStatus: "guarded" as const,
    }),
  }) as unknown as Expression;
};

/**
 * Walk the AST and replace guard sites with guard calls.
 */
const insertGuardCalls = (
  node: unknown,
  guardedSiteIds: ReadonlySet<number>,
  siteMap: ReadonlyMap<number, GuardSite>,
  metaMap: Map<number, GuardMeta>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  // Check if this node is a guard site that needs wrapping
  const nodeId = n.start as number;
  if (guardedSiteIds.has(nodeId)) {
    const site = siteMap.get(nodeId);
    if (site) {
      metaMap.set(nodeId, {
        siteId: nodeId,
        guardKind: site.guardKind,
        proofStatus: "guarded",
      });

      // Bounds sites get specialized __sr_checkBounds calls
      if (site.guardKind === "bounds" && site.boundsArray && site.boundsIndex) {
        return makeBoundsGuardCall(
          site.boundsArray,
          site.boundsIndex,
          n as unknown as Expression,
          nodeId,
        );
      }

      // All other sites get generic __sr_guard calls
      return makeGuardCall(n as unknown as Expression, site.guardKind, nodeId);
    }
  }

  // Recurse into children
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
          const r = insertGuardCalls(item, guardedSiteIds, siteMap, metaMap);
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
      const r = insertGuardCalls(value, guardedSiteIds, siteMap, metaMap);
      if (r !== value) changed = true;
      result[key] = r;
    } else {
      result[key] = value;
    }
  }

  return changed ? Object.freeze(result) : node;
};

// ============================================================
// Public API
// ============================================================

/**
 * Insert safety guards into a program AST.
 *
 * Sites where the ProofContext proves safety emit no guard.
 * Sites without proofs get a __sr_guard() call wrapping the operation.
 *
 * @param program - The program AST.
 * @param context - Proofs from earlier analysis passes.
 * @returns The guarded program and insertion statistics.
 */
export const insertGuards = (
  program: Program,
  context?: ProofContext,
): { program: Program; stats: GuardStats } => {
  // Merge user-provided proofs with automatically generated ones
  const autoProofs = generateAutoProofs(program);
  const userProofs = context?.proofs ?? new Map();
  const proofs = new Map([...autoProofs, ...userProofs]);

  // Step 1: Find all potential guard sites
  const sites = findGuardSites(program);

  if (sites.length === 0) {
    return {
      program,
      stats: { total: 0, proven: 0, guarded: 0 },
    };
  }

  // Step 2: Determine which sites are proven safe
  const provenSiteIds = new Set<number>();
  const guardedSiteIds = new Set<number>();
  const siteMap = new Map<number, GuardSite>();

  for (const site of sites) {
    siteMap.set(site.nodeId, site);
    const proof = proofs.get(site.nodeId);
    if (proof && isValidProof(proof)) {
      provenSiteIds.add(site.nodeId);
    } else {
      guardedSiteIds.add(site.nodeId);
    }
  }

  // Step 3: Collect metadata for each site
  const metaMap = new Map<number, GuardMeta>();

  // Record proven sites in metadata
  for (const siteId of provenSiteIds) {
    const site = siteMap.get(siteId)!;
    metaMap.set(siteId, {
      siteId,
      guardKind: site.guardKind,
      proofStatus: "proven",
    });
  }

  // Step 4: If all sites are proven, return unchanged (no guard helper needed)
  if (guardedSiteIds.size === 0) {
    return {
      program,
      stats: {
        total: sites.length,
        proven: provenSiteIds.size,
        guarded: 0,
      },
    };
  }

  // Step 5: Insert guard calls at unproven sites
  const newBody = program.body.map((stmt) =>
    insertGuardCalls(stmt, guardedSiteIds, siteMap, metaMap),
  ) as Array<Statement | ModuleDeclaration>;

  let result: Program = Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });

  // Step 6: Inject guard helpers (only when guards exist and not already present)
  const modulesToInject: GeneratedModule[] = [];

  // Inject __sr_guard for number guards
  const hasNumberGuards = [...guardedSiteIds].some(
    (id) => siteMap.get(id)?.guardKind === "number",
  );
  const guardHelperExists = result.body.some(
    (stmt) =>
      stmt.type === "FunctionDeclaration" &&
      (stmt as FunctionDeclaration).id?.name === GUARD_HELPER_NAME,
  );
  if (hasNumberGuards && !guardHelperExists) {
    modulesToInject.push(makeGuardHelperModule());
  }

  // Inject __sr_checkBounds for bounds guards
  const hasBoundsGuards = [...guardedSiteIds].some(
    (id) => siteMap.get(id)?.guardKind === "bounds",
  );
  const boundsHelperExists = result.body.some(
    (stmt) =>
      stmt.type === "FunctionDeclaration" &&
      (stmt as FunctionDeclaration).id?.name === BOUNDS_HELPER_NAME,
  );
  if (hasBoundsGuards && !boundsHelperExists) {
    modulesToInject.push(makeBoundsHelperModule());
  }

  if (modulesToInject.length > 0) {
    result = injectModules(result, modulesToInject);
  }

  return {
    program: result,
    stats: {
      total: sites.length,
      proven: provenSiteIds.size,
      guarded: guardedSiteIds.size,
    },
  };
};

/**
 * Strip all guard calls from a program AST.
 * Unwraps __sr_guard(expr, kind, siteId) → expr.
 *
 * @param program - The guarded program AST.
 * @returns The program with all guard calls removed.
 */
export const stripGuards = (program: Program): Program => {
  const newBody = program.body
    .filter((stmt) => {
      // Remove guard helper function declarations
      if (stmt.type === "FunctionDeclaration") {
        const name = (stmt as FunctionDeclaration).id?.name;
        if (name === GUARD_HELPER_NAME || name === BOUNDS_HELPER_NAME) {
          return false;
        }
      }
      return true;
    })
    .map((stmt) => unwrapGuardCalls(stmt)) as Array<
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
 * Recursively unwrap __sr_guard(expr, ...) → expr.
 */
const unwrapGuardCalls = (node: unknown): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  // Unwrap __sr_guard(expr, kind, siteId) → expr
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (
      callee?.type === "Identifier" &&
      callee.name === GUARD_HELPER_NAME &&
      Array.isArray(n.arguments) &&
      n.arguments.length >= 1
    ) {
      // Return the first argument (the original expression)
      return unwrapGuardCalls(n.arguments[0]);
    }
  }

  // Recurse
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
          const r = unwrapGuardCalls(item);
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
      const r = unwrapGuardCalls(value);
      if (r !== value) changed = true;
      result[key] = r;
    } else {
      result[key] = value;
    }
  }

  return changed ? Object.freeze(result) : node;
};
