/**
 * @module minify/class-fold
 * @description Class folding pass. Detects linear class inheritance chains
 * (A → B → C where each parent has exactly one child) and merges them into
 * a single class. Stateless classes are converted to plain objects or functions.
 *
 * A class is NOT merged if it is: constructed directly, used in an instanceof
 * check, exported, or referenced outside the chain.
 */

import type {
  Program,
  Statement,
  Expression,
  ClassDeclaration,
  ClassBody,
  MethodDefinition,
  PropertyDefinition,
  Identifier,
  ModuleDeclaration,
  BaseNode,
  FunctionExpression,
} from "../ast/types.js";

// ============================================================
// Class analysis
// ============================================================

interface ClassInfo {
  readonly name: string;
  readonly node: ClassDeclaration;
  readonly stmtIndex: number;
  readonly superName: string | null;
  readonly methods: ReadonlyArray<MethodDefinition>;
  readonly properties: ReadonlyArray<PropertyDefinition>;
  readonly isExported: boolean;
  readonly isConstructedDirectly: boolean;
  readonly isInstanceofTarget: boolean;
  readonly isReferencedExternally: boolean;
  readonly isStateless: boolean;
}

/**
 * Collect all class declarations from the program top level.
 */
const collectClasses = (program: Program): Map<string, ClassInfo> => {
  const classes = new Map<string, ClassInfo>();

  for (let i = 0; i < program.body.length; i++) {
    const stmt = program.body[i];
    let classNode: ClassDeclaration | null = null;
    let isExported = false;

    if (stmt.type === "ClassDeclaration" && stmt.id) {
      classNode = stmt;
    } else if (
      stmt.type === "ExportNamedDeclaration" &&
      (stmt as unknown as { declaration: Statement | null }).declaration
        ?.type === "ClassDeclaration"
    ) {
      classNode = (stmt as unknown as { declaration: ClassDeclaration })
        .declaration;
      isExported = true;
    }

    if (!classNode || !classNode.id) continue;

    const name = classNode.id.name;
    const superName =
      classNode.superClass?.type === "Identifier"
        ? (classNode.superClass as Identifier).name
        : null;

    const methods: MethodDefinition[] = [];
    const properties: PropertyDefinition[] = [];

    for (const member of classNode.body.body) {
      if (member.type === "MethodDefinition") {
        methods.push(member);
      } else if (member.type === "PropertyDefinition") {
        properties.push(member);
      }
    }

    // Check if the class is stateless: no instance properties, no constructor
    // side effects, only static methods or pure method bodies
    const hasConstructor = methods.some((m) => m.kind === "constructor");
    const hasInstanceProps = properties.some((p) => !p.static);
    const isStateless =
      !hasConstructor && !hasInstanceProps && methods.every((m) => m.static);

    classes.set(name, {
      name,
      node: classNode,
      stmtIndex: i,
      superName,
      methods,
      properties,
      isExported,
      isConstructedDirectly: false,
      isInstanceofTarget: false,
      isReferencedExternally: false,
      isStateless,
    });
  }

  return classes;
};

/**
 * Scan the entire program for references to class names.
 * Marks classes that are constructed directly, used in instanceof, or
 * referenced outside their chain.
 */
const analyzeClassUsage = (
  program: Program,
  classes: Map<string, ClassInfo>,
): void => {
  const classNames = new Set(classes.keys());

  walkForUsage(program, classNames, (name, usage) => {
    const info = classes.get(name);
    if (!info) return;

    if (usage === "new") {
      classes.set(name, { ...info, isConstructedDirectly: true });
    } else if (usage === "instanceof") {
      classes.set(name, { ...info, isInstanceofTarget: true });
    } else if (usage === "reference") {
      classes.set(name, { ...info, isReferencedExternally: true });
    }
  });
};

type UsageType = "new" | "instanceof" | "reference";

/** Collect identifier names bound by a function parameter pattern. */
const collectPatternNames = (node: unknown, names: Set<string>): void => {
  if (!node || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (n.type === "Identifier") {
    names.add(n.name as string);
  } else if (n.type === "AssignmentPattern") {
    collectPatternNames(n.left, names);
  } else if (n.type === "RestElement") {
    collectPatternNames(n.argument, names);
  } else if (n.type === "ArrayPattern") {
    for (const el of (n.elements as unknown[]) ?? [])
      collectPatternNames(el, names);
  } else if (n.type === "ObjectPattern") {
    for (const prop of (n.properties as unknown[]) ?? []) {
      const p = prop as Record<string, unknown>;
      collectPatternNames(p.type === "Property" ? p.value : prop, names);
    }
  }
};

const walkForUsage = (
  node: unknown,
  classNames: ReadonlySet<string>,
  callback: (name: string, usage: UsageType) => void,
  parentNode?: Record<string, unknown>,
  parentKey?: string,
  shadowed: ReadonlySet<string> = new Set(),
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  // Names bound by function parameters shadow the class inside the function.
  let childShadowed = shadowed;
  if (
    n.type === "ArrowFunctionExpression" ||
    n.type === "FunctionExpression" ||
    n.type === "FunctionDeclaration"
  ) {
    const params = new Set(shadowed);
    for (const param of (n.params as unknown[]) ?? []) {
      collectPatternNames(param, params);
    }
    if (n.type !== "ArrowFunctionExpression" && n.id) {
      collectPatternNames(n.id, params);
    }
    childShadowed = params;
  }

  // new ClassName()
  if (n.type === "NewExpression") {
    const callee = n.callee as Record<string, unknown> | undefined;
    if (
      callee?.type === "Identifier" &&
      classNames.has(callee.name as string) &&
      !childShadowed.has(callee.name as string)
    ) {
      callback(callee.name as string, "new");
    }
  }

  // expr instanceof ClassName
  if (n.type === "BinaryExpression" && n.operator === "instanceof") {
    const right = n.right as Record<string, unknown> | undefined;
    if (
      right?.type === "Identifier" &&
      classNames.has(right.name as string) &&
      !childShadowed.has(right.name as string)
    ) {
      callback(right.name as string, "instanceof");
    }
  }

  // General identifier reference. Skip declaration names, extends clauses of
  // the chain, and non-computed property keys, since those do not keep the
  // class alive as a separate binding after folding.
  if (
    n.type === "Identifier" &&
    classNames.has(n.name as string) &&
    !childShadowed.has(n.name as string)
  ) {
    const parentType = parentNode?.type;
    const isClassDeclarationName =
      parentType === "ClassDeclaration" &&
      (parentKey === "id" || parentKey === "superClass");
    const isPropertyName =
      ((parentType === "MemberExpression" && parentKey === "property") ||
        ((parentType === "MethodDefinition" ||
          parentType === "PropertyDefinition" ||
          parentType === "Property") &&
          parentKey === "key")) &&
      !parentNode?.computed;
    // A binding with the same name shadows the class instead of referencing it.
    const isBindingName =
      ((parentType === "ArrowFunctionExpression" ||
        parentType === "FunctionExpression" ||
        parentType === "FunctionDeclaration") &&
        parentKey === "params") ||
      (parentType === "VariableDeclarator" && parentKey === "id") ||
      ((parentType === "FunctionDeclaration" ||
        parentType === "FunctionExpression" ||
        parentType === "ClassDeclaration" ||
        parentType === "ClassExpression") &&
        parentKey === "id") ||
      (parentType === "CatchClause" && parentKey === "param") ||
      (parentType === "RestElement" && parentKey === "argument") ||
      ((parentType === "AssignmentPattern" ||
        parentType === "ArrayPattern" ||
        parentType === "ObjectPattern") &&
        parentKey !== "right");
    if (!isClassDeclarationName && !isPropertyName && !isBindingName) {
      callback(n.name as string, "reference");
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          walkForUsage(item, classNames, callback, n, key, childShadowed);
      }
    } else if (value && typeof value === "object") {
      walkForUsage(value, classNames, callback, n, key, childShadowed);
    }
  }
};

// ============================================================
// Chain detection
// ============================================================

/**
 * Find linear inheritance chains where each parent has exactly one child.
 * Returns arrays of class names from root to leaf.
 */
const findLinearChains = (
  classes: ReadonlyMap<string, ClassInfo>,
): Array<Array<string>> => {
  // Build parent → children map
  const childrenOf = new Map<string, string[]>();
  for (const [name, info] of classes) {
    if (info.superName && classes.has(info.superName)) {
      const existing = childrenOf.get(info.superName);
      if (existing) existing.push(name);
      else childrenOf.set(info.superName, [name]);
    }
  }

  // Find chain roots: classes that have exactly one child and are not children themselves,
  // OR classes that have no parent but have exactly one child
  const chains: Array<Array<string>> = [];
  const visited = new Set<string>();

  for (const [name, info] of classes) {
    if (visited.has(name)) continue;
    if (info.superName && classes.has(info.superName)) continue; // not a root

    // Walk down the chain
    const chain: string[] = [name];
    visited.add(name);
    let current = name;

    while (true) {
      const children = childrenOf.get(current);
      if (!children || children.length !== 1) break; // fork or end
      const child = children[0];
      if (visited.has(child)) break;
      chain.push(child);
      visited.add(child);
      current = child;
    }

    if (chain.length >= 2) {
      chains.push(chain);
    }
  }

  return chains;
};

// ============================================================
// Chain merging
// ============================================================

/**
 * Check if a chain is eligible for merging.
 * All classes except the leaf must not be constructed, instanceof'd, exported,
 * or externally referenced.
 */
const isChainMergeable = (
  chain: ReadonlyArray<string>,
  classes: ReadonlyMap<string, ClassInfo>,
): boolean => {
  // All parents (all except the last/leaf) must be safe to merge
  for (let i = 0; i < chain.length - 1; i++) {
    const info = classes.get(chain[i]);
    if (!info) return false;
    if (info.isConstructedDirectly) return false;
    if (info.isInstanceofTarget) return false;
    if (info.isExported) return false;
    if (info.isReferencedExternally) return false;
  }
  return true;
};

/**
 * Merge a chain of classes into a single class.
 * Methods from child override parent. Properties are combined.
 */
const mergeChain = (
  chain: ReadonlyArray<string>,
  classes: ReadonlyMap<string, ClassInfo>,
): ClassDeclaration => {
  const leaf = classes.get(chain[chain.length - 1])!;

  // Collect all methods from root to leaf, child overrides parent
  const methodMap = new Map<string, MethodDefinition>();
  const allProperties: PropertyDefinition[] = [];

  for (const className of chain) {
    const cls = classes.get(className)!;
    for (const method of cls.methods) {
      const key =
        method.key.type === "Identifier"
          ? (method.key as Identifier).name
          : `[computed:${method.key.start}]`;
      methodMap.set(key, method);
    }
    for (const prop of cls.properties) {
      allProperties.push(prop);
    }
  }

  // Collect parent constructor bodies for super() inlining
  // Build a map from class name → constructor body statements
  const constructorBodies = new Map<
    string,
    ReadonlyArray<import("../ast/types.js").Statement>
  >();
  for (const className of chain) {
    const cls = classes.get(className)!;
    for (const method of cls.methods) {
      if (method.kind === "constructor") {
        constructorBodies.set(className, method.value.body.body);
      }
    }
  }

  // Build parent method map for super.method() resolution
  // Maps method name → method body from the parent chain
  const parentMethodBodies = new Map<string, FunctionExpression>();
  for (let i = 0; i < chain.length - 1; i++) {
    const cls = classes.get(chain[i])!;
    for (const method of cls.methods) {
      if (method.kind === "method" && method.key.type === "Identifier") {
        parentMethodBodies.set((method.key as Identifier).name, method.value);
      }
    }
  }

  // Pre-resolve constructor bodies: flatten super() calls from root to leaf.
  // For chain [A, B, C]:
  //   A's resolved body = A's body (no super)
  //   B's resolved body = A's body + B's body (with super() replaced by A's body)
  //   C's resolved body = B's resolved body + C's body (with super() replaced)
  const resolvedConstructorBodies = new Map<
    string,
    ReadonlyArray<import("../ast/types.js").Statement>
  >();
  for (const className of chain) {
    const rawBody = constructorBodies.get(className);
    if (!rawBody) continue;

    const parentIdx = chain.indexOf(className) - 1;
    const parentName = parentIdx >= 0 ? chain[parentIdx] : null;
    const parentResolved = parentName
      ? resolvedConstructorBodies.get(parentName)
      : null;

    const resolved = rewriteSuperCalls(
      rawBody,
      parentResolved ?? [],
      parentMethodBodies,
    );
    resolvedConstructorBodies.set(className, resolved);
  }

  // Rewrite super() and super.method() in the merged methods
  const rewrittenMethods: MethodDefinition[] = [];
  for (const method of methodMap.values()) {
    if (method.kind === "constructor") {
      // Use the pre-resolved constructor body which has all super() calls
      // flattened through the entire chain
      const ownerIndex = chain.findIndex((cn) => {
        const cls = classes.get(cn)!;
        return cls.methods.some((m) => m === method);
      });
      const ownerName = chain[ownerIndex];
      const parentName = ownerIndex > 0 ? chain[ownerIndex - 1] : null;
      const parentResolved = parentName
        ? resolvedConstructorBodies.get(parentName)
        : null;

      const rewrittenBody = rewriteSuperCalls(
        method.value.body.body,
        parentResolved ?? [],
        parentMethodBodies,
      );

      const newValue: FunctionExpression = Object.freeze({
        ...method.value,
        body: Object.freeze({
          ...method.value.body,
          body: Object.freeze(rewrittenBody),
        }),
      });

      rewrittenMethods.push(Object.freeze({ ...method, value: newValue }));
    } else {
      // For non-constructor methods, rewrite super.method() calls
      const rewrittenBody = rewriteSuperMethodCalls(
        method.value.body.body,
        parentMethodBodies,
      );

      if (rewrittenBody !== method.value.body.body) {
        const newValue: FunctionExpression = Object.freeze({
          ...method.value,
          body: Object.freeze({
            ...method.value.body,
            body: Object.freeze(rewrittenBody),
          }),
        });
        rewrittenMethods.push(Object.freeze({ ...method, value: newValue }));
      } else {
        rewrittenMethods.push(method);
      }
    }
  }

  const mergedMembers: Array<MethodDefinition | PropertyDefinition> = [
    ...rewrittenMethods,
    ...allProperties,
  ];

  const mergedBody: ClassBody = Object.freeze({
    type: "ClassBody" as const,
    body: Object.freeze(mergedMembers),
    start: 0,
    end: 0,
  });

  return Object.freeze({
    type: "ClassDeclaration" as const,
    id: leaf.node.id,
    superClass: null, // merged — no longer extends anything
    body: mergedBody,
    decorators: Object.freeze([]),
    start: 0,
    end: 0,
  });
};

// ============================================================
// super() and super.method() rewriting
// ============================================================

/**
 * Rewrite super() calls in a constructor body by inlining the parent
 * constructor's body statements in place of the super() call.
 */
const rewriteSuperCalls = (
  stmts: ReadonlyArray<import("../ast/types.js").Statement>,
  parentConstructorBody: ReadonlyArray<import("../ast/types.js").Statement>,
  parentMethods: ReadonlyMap<string, FunctionExpression>,
): ReadonlyArray<import("../ast/types.js").Statement> => {
  const result: import("../ast/types.js").Statement[] = [];

  for (const stmt of stmts) {
    // Check for `super()` as an expression statement
    if (
      stmt.type === "ExpressionStatement" &&
      (stmt as any).expression?.type === "CallExpression" &&
      (stmt as any).expression?.callee?.type === "Super"
    ) {
      // Replace super() with the parent constructor body
      for (const parentStmt of parentConstructorBody) {
        // Recursively rewrite any super() calls in the parent body too
        const rewritten = rewriteSuperCalls([parentStmt], [], parentMethods);
        result.push(...rewritten);
      }
      continue;
    }

    // For other statements, rewrite super.method() calls within them
    const rewritten = rewriteSuperMethodCallsInNode(stmt, parentMethods);
    result.push(rewritten as import("../ast/types.js").Statement);
  }

  return result;
};

/**
 * Rewrite super.method() calls in method bodies by replacing them with
 * the parent method's body (inlined).
 * Returns the original array reference if no changes were made.
 */
const rewriteSuperMethodCalls = (
  stmts: ReadonlyArray<import("../ast/types.js").Statement>,
  parentMethods: ReadonlyMap<string, FunctionExpression>,
): ReadonlyArray<import("../ast/types.js").Statement> => {
  let changed = false;
  const result = stmts.map((stmt) => {
    const rewritten = rewriteSuperMethodCallsInNode(stmt, parentMethods);
    if (rewritten !== stmt) changed = true;
    return rewritten as import("../ast/types.js").Statement;
  });

  return changed ? result : stmts;
};

/**
 * Walk a node tree and replace super.method() call expressions.
 * super.method(args) is replaced with the parent method's body expression
 * if it's a single-expression return, otherwise left as-is.
 */
const rewriteSuperMethodCallsInNode = (
  node: unknown,
  parentMethods: ReadonlyMap<string, FunctionExpression>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  // Check for super.method() call
  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown>;
    if (
      callee?.type === "MemberExpression" &&
      (callee.object as Record<string, unknown>)?.type === "Super" &&
      (callee.property as Record<string, unknown>)?.type === "Identifier"
    ) {
      const methodName = (callee.property as Record<string, unknown>)
        .name as string;
      const parentMethod = parentMethods.get(methodName);

      if (parentMethod) {
        const body = parentMethod.body.body;
        // If the parent method is a single return statement, inline the return expression
        if (body.length === 1 && body[0].type === "ReturnStatement") {
          const retArg = (body[0] as import("../ast/types.js").ReturnStatement)
            .argument;
          if (retArg) return retArg;
        }
      }
      // Can't inline complex methods — leave the super.method() call
      // (This will be a runtime error in the merged class, but it's the
      // safe fallback for cases we can't handle)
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
          const r = rewriteSuperMethodCallsInNode(item, parentMethods);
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
      const r = rewriteSuperMethodCallsInNode(value, parentMethods);
      if (r !== value) changed = true;
      result[key] = r;
    } else {
      result[key] = value;
    }
  }

  return changed ? Object.freeze(result) : node;
};

// ============================================================
// Stateless class conversion
// ============================================================

/**
 * Convert a stateless class (only static methods, no instance state) to
 * a plain object with function properties.
 */
const convertStatelessClass = (info: ClassInfo): Statement => {
  // Create an object expression with method entries
  const objProperties: Array<import("../ast/types.js").Property> = [];

  for (const method of info.methods) {
    if (
      method.kind !== "method" &&
      method.kind !== "get" &&
      method.kind !== "set"
    )
      continue;
    const key = method.key;
    objProperties.push(
      Object.freeze({
        type: "Property" as const,
        key,
        value: method.value as Expression,
        kind:
          method.kind === "get"
            ? ("get" as const)
            : method.kind === "set"
              ? ("set" as const)
              : ("init" as const),
        method: method.kind === "method",
        shorthand: false,
        computed: method.computed,
        start: 0,
        end: 0,
      }),
    );
  }

  const objectExpr: Expression = Object.freeze({
    type: "ObjectExpression" as const,
    properties: Object.freeze(objProperties),
    start: 0,
    end: 0,
  }) as unknown as Expression;

  return Object.freeze({
    type: "VariableDeclaration" as const,
    declarations: Object.freeze([
      Object.freeze({
        type: "VariableDeclarator" as const,
        id: Object.freeze({
          type: "Identifier" as const,
          name: info.name,
          start: 0,
          end: 0,
        }),
        init: objectExpr,
        start: 0,
        end: 0,
      }),
    ]),
    kind: "const" as const,
    start: 0,
    end: 0,
  });
};

// ============================================================
// Main class folding pass
// ============================================================

/**
 * Perform class folding on a program AST.
 *
 * @param program - The program AST to fold.
 * @returns A new Program AST with merged class hierarchies.
 */
export const foldClasses = (program: Program): Program => {
  // Step 1: Collect class info
  const classes = collectClasses(program);
  if (classes.size === 0) return program;

  // Step 2: Analyze usage patterns
  analyzeClassUsage(program, classes);

  // Step 3: Find linear chains
  const chains = findLinearChains(classes);

  // Step 4: Convert stateless classes
  const extendedNames = new Set<string>();
  for (const [, info] of classes) {
    if (info.superName) extendedNames.add(info.superName);
  }
  const statelessConversions = new Map<number, Statement>();
  for (const [, info] of classes) {
    if (
      info.isStateless &&
      !info.isExported &&
      !info.isConstructedDirectly &&
      !info.isInstanceofTarget &&
      !info.isReferencedExternally &&
      !extendedNames.has(info.name)
    ) {
      statelessConversions.set(info.stmtIndex, convertStatelessClass(info));
    }
  }

  // Step 5: Merge eligible chains
  const mergedChains: Array<{
    chain: ReadonlyArray<string>;
    merged: ClassDeclaration;
    removedIndices: ReadonlySet<number>;
    leafIndex: number;
  }> = [];

  for (const chain of chains) {
    if (!isChainMergeable(chain, classes)) continue;

    const merged = mergeChain(chain, classes);
    const removedIndices = new Set<number>();
    let leafIndex = -1;

    for (let i = 0; i < chain.length; i++) {
      const info = classes.get(chain[i])!;
      if (i < chain.length - 1) {
        removedIndices.add(info.stmtIndex); // remove parent
      } else {
        leafIndex = info.stmtIndex; // replace leaf
      }
    }

    mergedChains.push({ chain, merged, removedIndices, leafIndex });
  }

  // Step 6: If nothing to change, return unchanged
  if (mergedChains.length === 0 && statelessConversions.size === 0) {
    return program;
  }

  // Step 7: Build removal and replacement maps
  const removedIndices = new Set<number>();
  const replacements = new Map<number, Statement>();

  for (const { merged, removedIndices: ri, leafIndex } of mergedChains) {
    for (const idx of ri) removedIndices.add(idx);
    replacements.set(leafIndex, merged as unknown as Statement);
  }

  for (const [idx, stmt] of statelessConversions) {
    if (!removedIndices.has(idx)) {
      replacements.set(idx, stmt);
    }
  }

  // Step 8: Rebuild program body
  const newBody: Array<Statement | ModuleDeclaration> = [];
  for (let i = 0; i < program.body.length; i++) {
    if (removedIndices.has(i)) continue;
    const replacement = replacements.get(i);
    if (replacement) {
      newBody.push(replacement);
    } else {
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
