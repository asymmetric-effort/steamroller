/**
 * @module optimize/devirtualize
 * @description Devirtualization pass. Identifies interface/abstract methods
 * with exactly one concrete implementation and rewrites virtual calls to
 * direct calls. Removes methods with zero call sites (dead method elimination).
 */

import type {
  Program,
  Statement,
  Expression,
  ClassDeclaration,
  MethodDefinition,
  Identifier,
  ModuleDeclaration,
  BaseNode,
} from "../ast/types.js";
import type { OptimizationPass } from "./fixed-point-loop.js";

// ============================================================
// Method analysis
// ============================================================

interface MethodInfo {
  readonly className: string;
  readonly methodName: string;
  readonly node: MethodDefinition;
  readonly isAbstract: boolean;
  readonly stmtIndex: number;
}

interface MethodCallInfo {
  readonly methodName: string;
  readonly callCount: number;
}

/**
 * Collect all class methods and their call sites.
 */
const analyzeClassMethods = (
  program: Program,
): {
  methods: Map<string, MethodInfo[]>;
  calls: Map<string, number>;
} => {
  const methods = new Map<string, MethodInfo[]>();
  const calls = new Map<string, number>();

  // Collect methods from class declarations
  for (let i = 0; i < program.body.length; i++) {
    const stmt = program.body[i];
    if (stmt.type !== "ClassDeclaration" || !stmt.id) continue;
    const className = stmt.id.name;

    for (const member of stmt.body.body) {
      if (member.type !== "MethodDefinition") continue;
      if (member.key.type !== "Identifier") continue;

      const methodName = (member.key as Identifier).name;
      const info: MethodInfo = {
        className,
        methodName,
        node: member,
        isAbstract: !!(member as unknown as { abstract?: boolean }).abstract,
        stmtIndex: i,
      };

      const existing = methods.get(methodName);
      if (existing) existing.push(info);
      else methods.set(methodName, [info]);
    }
  }

  // Count method call sites
  walkForMethodCalls(program, calls);

  return { methods, calls };
};

const walkForMethodCalls = (
  node: unknown,
  calls: Map<string, number>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // obj.method() — count method name
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (callee?.type === "MemberExpression") {
      const prop = (callee as Record<string, unknown>).property as Record<
        string,
        unknown
      >;
      if (prop?.type === "Identifier") {
        const name = prop.name as string;
        calls.set(name, (calls.get(name) ?? 0) + 1);
      }
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object") walkForMethodCalls(item, calls);
      }
    } else if (value && typeof value === "object") {
      walkForMethodCalls(value, calls);
    }
  }
};

// ============================================================
// Main pass
// ============================================================

/**
 * Find methods that have exactly one concrete implementation across
 * all classes. These are candidates for direct call rewriting.
 */
const findSingleImplMethods = (
  methods: ReadonlyMap<string, MethodInfo[]>,
): Map<string, MethodInfo> => {
  const singleImpl = new Map<string, MethodInfo>();
  for (const [name, infos] of methods) {
    // Filter to non-abstract concrete implementations
    const concrete = infos.filter((i) => !i.isAbstract);
    if (concrete.length === 1) {
      singleImpl.set(name, concrete[0]);
    }
  }
  return singleImpl;
};

/**
 * Track which variables are instances of which class.
 * e.g., `const x = new Foo()` → x is an instance of Foo.
 */
const trackInstanceTypes = (program: Program): Map<string, string> => {
  const instanceTypes = new Map<string, string>();

  for (const stmt of program.body) {
    if (stmt.type !== "VariableDeclaration") continue;
    for (const decl of stmt.declarations) {
      if (decl.id.type !== "Identifier" || !decl.init) continue;
      if (
        decl.init.type === "NewExpression" &&
        decl.init.callee.type === "Identifier"
      ) {
        instanceTypes.set(decl.id.name, (decl.init.callee as Identifier).name);
      }
    }
  }

  return instanceTypes;
};

/**
 * Rewrite virtual method calls to direct function calls where
 * the method has exactly one implementation and the receiver's
 * type is statically known.
 */
const rewriteVirtualCalls = (
  node: unknown,
  singleImplMethods: ReadonlyMap<string, MethodInfo>,
  instanceTypes: ReadonlyMap<string, string>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  // Check for obj.method() where obj is a known instance and method has single impl
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (callee?.type === "MemberExpression" && !callee.computed) {
      const obj = callee.object as Record<string, unknown>;
      const prop = callee.property as Record<string, unknown>;
      if (obj?.type === "Identifier" && prop?.type === "Identifier") {
        const objName = obj.name as string;
        const methodName = prop.name as string;
        const className = instanceTypes.get(objName);
        const impl = singleImplMethods.get(methodName);

        if (className && impl && impl.className === className) {
          // This call can be devirtualized — the receiver is a known type
          // and the method has exactly one implementation in that class.
          // In JavaScript prototype dispatch, the call structure stays the
          // same (obj.method(args) already dispatches directly for single-impl
          // cases). The value here is enabling the inliner (E5.5) to treat
          // this as a direct call candidate. We annotate the call node with
          // a devirtualization hint so the inliner can identify it.
          return Object.freeze({
            ...n,
            _devirt: Object.freeze({
              className,
              methodName,
              resolvedClass: impl.className,
            }),
          });
        }
      }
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
          const r = rewriteVirtualCalls(item, singleImplMethods, instanceTypes);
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
      const r = rewriteVirtualCalls(value, singleImplMethods, instanceTypes);
      if (r !== value) changed = true;
      result[key] = r;
    } else {
      result[key] = value;
    }
  }
  return changed ? Object.freeze(result) : node;
};

/** Diagnostic info for devirtualized methods. */
export interface DevirtualizeDiagnostic {
  readonly methodName: string;
  readonly className: string;
  readonly action: "removed" | "single-impl";
}

/**
 * Perform devirtualization on a program AST.
 *
 * 1. Identifies methods with exactly one concrete implementation
 * 2. Removes methods with zero call sites (dead method elimination)
 * 3. Tracks which variables are known instances for call analysis
 */
export const devirtualize = (program: Program): Program => {
  const { methods, calls } = analyzeClassMethods(program);

  // Phase 1: Find single-implementation methods (for call analysis)
  const singleImpl = findSingleImplMethods(methods);

  // Phase 2: Find dead methods (zero call sites)
  const deadMethods = new Set<string>();
  for (const [methodName, infos] of methods) {
    const callCount = calls.get(methodName) ?? 0;
    if (callCount === 0 && methodName !== "constructor") {
      deadMethods.add(methodName);
    }
  }

  // Phase 3: Track instance types for virtual call analysis
  const instanceTypes = trackInstanceTypes(program);

  if (deadMethods.size === 0 && singleImpl.size === 0) return program;

  // Remove dead methods from class bodies
  let newBody = program.body.map((stmt) => {
    if (stmt.type !== "ClassDeclaration") return stmt;

    const originalMembers = stmt.body.body;
    const filteredMembers = originalMembers.filter((member) => {
      if (member.type !== "MethodDefinition") return true;
      if (member.key.type !== "Identifier") return true;
      return !deadMethods.has((member.key as Identifier).name);
    });

    if (filteredMembers.length === originalMembers.length) return stmt;

    return Object.freeze({
      ...stmt,
      body: Object.freeze({
        ...stmt.body,
        body: Object.freeze(filteredMembers),
      }),
    });
  }) as Array<Statement | ModuleDeclaration>;

  // Phase 4: Rewrite virtual calls where possible
  if (singleImpl.size > 0 && instanceTypes.size > 0) {
    newBody = newBody.map(
      (stmt) =>
        rewriteVirtualCalls(stmt, singleImpl, instanceTypes) as
          Statement | ModuleDeclaration,
    );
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
 * Collect diagnostic info about devirtualization decisions.
 */
export const collectDevirtualizeDiagnostics = (
  program: Program,
): ReadonlyArray<DevirtualizeDiagnostic> => {
  const { methods, calls } = analyzeClassMethods(program);
  const diagnostics: DevirtualizeDiagnostic[] = [];

  for (const [methodName, infos] of methods) {
    const callCount = calls.get(methodName) ?? 0;
    if (callCount === 0 && methodName !== "constructor") {
      for (const info of infos) {
        diagnostics.push({
          methodName,
          className: info.className,
          action: "removed",
        });
      }
    }
    const concrete = infos.filter((i) => !i.isAbstract);
    if (concrete.length === 1 && callCount > 0) {
      diagnostics.push({
        methodName,
        className: concrete[0].className,
        action: "single-impl",
      });
    }
  }

  return diagnostics;
};

/**
 * Create an OptimizationPass for the fixed-point loop.
 */
export const createDevirtualizePass = (): OptimizationPass => ({
  name: "devirtualize",
  transform: devirtualize,
});
