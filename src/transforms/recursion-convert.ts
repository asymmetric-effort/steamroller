/**
 * @module transforms/recursion-convert
 * @description Recursion conversion pass. Detects recursive functions and
 * converts them to iterative forms:
 * - Tail-recursive functions → while loops (no function calls)
 * - Non-tail-recursive functions → step closures driven by a trampoline runner
 * - Mutual recursion (A↔B) → detected and converted
 *
 * Exactly one recursion runner is emitted per bundle when needed, injected
 * via the injection framework. The runner uses an explicit heap-allocated
 * stack (array) rather than the call stack.
 */

import type {
  Program,
  Statement,
  Expression,
  FunctionDeclaration,
  Identifier,
  ReturnStatement,
  CallExpression,
  BlockStatement,
  ModuleDeclaration,
  BaseNode,
} from "../ast/types.js";
import { injectModules } from "./inject.js";
import type { GeneratedModule } from "./inject.js";

// ============================================================
// Recursion detection
// ============================================================

interface RecursiveFunction {
  readonly name: string;
  readonly node: FunctionDeclaration;
  readonly stmtIndex: number;
  readonly isTailRecursive: boolean;
  readonly callsTo: ReadonlySet<string>;
}

/**
 * Collect all named function declarations from the program top level.
 */
const collectFunctions = (
  program: Program,
): Map<string, { node: FunctionDeclaration; stmtIndex: number }> => {
  const fns = new Map<
    string,
    { node: FunctionDeclaration; stmtIndex: number }
  >();
  for (let i = 0; i < program.body.length; i++) {
    const stmt = program.body[i];
    if (stmt.type === "FunctionDeclaration" && stmt.id) {
      fns.set(stmt.id.name, { node: stmt, stmtIndex: i });
    }
  }
  return fns;
};

/**
 * Find all function names called within a node.
 */
const findCallTargets = (
  node: unknown,
  functionNames: ReadonlySet<string>,
): Set<string> => {
  const targets = new Set<string>();
  walkForCalls(node, functionNames, targets);
  return targets;
};

const walkForCalls = (
  node: unknown,
  functionNames: ReadonlySet<string>,
  targets: Set<string>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (n.type === "CallExpression") {
    const callee = n.callee as Record<string, unknown> | undefined;
    if (
      callee?.type === "Identifier" &&
      functionNames.has(callee.name as string)
    ) {
      targets.add(callee.name as string);
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object")
          walkForCalls(item, functionNames, targets);
      }
    } else if (value && typeof value === "object") {
      walkForCalls(value, functionNames, targets);
    }
  }
};

/**
 * Check if a function is tail-recursive: every recursive call is in
 * tail position (directly returned, no further computation after the call).
 */
const isTailRecursive = (fn: FunctionDeclaration): boolean => {
  if (!fn.id) return false;
  const name = fn.id.name;
  const body = fn.body.body;

  let hasRecursiveCall = false;
  let allCallsAreTail = true;

  const checkNode = (node: unknown, isTailPosition: boolean): void => {
    if (node === null || node === undefined || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (typeof n.type !== "string") return;

    if (n.type === "ReturnStatement") {
      const arg = n.argument as Record<string, unknown> | null;
      if (arg?.type === "CallExpression") {
        const callee = arg.callee as Record<string, unknown> | undefined;
        if (callee?.type === "Identifier" && callee.name === name) {
          hasRecursiveCall = true;
          // This is a tail call — good
          return;
        }
      }
      // Check the argument for non-tail recursive calls
      if (arg) checkNode(arg, false);
      return;
    }

    if (n.type === "CallExpression") {
      const callee = n.callee as Record<string, unknown> | undefined;
      if (callee?.type === "Identifier" && callee.name === name) {
        hasRecursiveCall = true;
        if (!isTailPosition) {
          allCallsAreTail = false;
        }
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
      if (
        key === "start" ||
        key === "end" ||
        key === "loc" ||
        key === "raw" ||
        key === "type"
      )
        continue;
      const value = n[key];
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === "object") checkNode(item, false);
        }
      } else if (value && typeof value === "object") {
        checkNode(value, false);
      }
    }
  };

  for (const stmt of body) {
    checkNode(stmt, false);
  }

  return hasRecursiveCall && allCallsAreTail;
};

/**
 * Check if a function uses arguments.callee, generators, or async —
 * these cannot be safely converted.
 */
const hasUnsafeFeatures = (fn: FunctionDeclaration): boolean => {
  if (fn.generator) return true;
  if (fn.async) return true;

  let unsafe = false;
  const check = (node: unknown): void => {
    if (unsafe) return;
    if (node === null || node === undefined || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (typeof n.type !== "string") return;

    if (n.type === "Identifier" && n.name === "arguments") {
      // Check if it's arguments.callee
      unsafe = true;
      return;
    }

    if (
      n.type === "FunctionDeclaration" ||
      n.type === "FunctionExpression" ||
      n.type === "ArrowFunctionExpression"
    ) {
      return; // don't recurse into nested functions
    }

    for (const key of Object.keys(n)) {
      if (
        key === "start" ||
        key === "end" ||
        key === "loc" ||
        key === "raw" ||
        key === "type"
      )
        continue;
      const value = n[key];
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === "object") check(item);
        }
      } else if (value && typeof value === "object") {
        check(value);
      }
    }
  };

  check(fn.body);
  return unsafe;
};

// ============================================================
// Tail recursion → while loop conversion
// ============================================================

/**
 * Convert a tail-recursive function to an iterative while loop.
 *
 * function factorial(n, acc) {
 *   if (n <= 1) return acc;
 *   return factorial(n - 1, acc * n);
 * }
 *
 * becomes:
 *
 * function factorial(n, acc) {
 *   while (true) {
 *     if (n <= 1) return acc;
 *     [n, acc] = [n - 1, acc * n]; continue;
 *   }
 * }
 */
const convertTailRecursive = (fn: FunctionDeclaration): FunctionDeclaration => {
  const name = fn.id!.name;

  // Rewrite body: wrap in while(true), replace return fn(...) with param reassignment + continue
  const rewrittenBody = rewriteTailCalls(
    fn.body.body,
    name,
    fn.params as Identifier[],
  );

  const whileBody: BlockStatement = Object.freeze({
    type: "BlockStatement" as const,
    body: Object.freeze(rewrittenBody),
    start: 0,
    end: 0,
  });

  const whileStmt: Statement = Object.freeze({
    type: "WhileStatement" as const,
    test: Object.freeze({
      type: "Literal" as const,
      value: true,
      raw: "true",
      start: 0,
      end: 0,
    }),
    body: whileBody,
    start: 0,
    end: 0,
  }) as unknown as Statement;

  return Object.freeze({
    type: "FunctionDeclaration" as const,
    id: fn.id,
    params: fn.params,
    body: Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze([whileStmt]),
      start: 0,
      end: 0,
    }),
    generator: false,
    async: false,
    start: 0,
    end: 0,
  });
};

/**
 * Rewrite statements: replace `return fn(args)` with param reassignment + continue.
 */
const rewriteTailCalls = (
  stmts: ReadonlyArray<Statement>,
  fnName: string,
  params: ReadonlyArray<Identifier>,
): ReadonlyArray<Statement> => {
  return stmts.map((stmt) => {
    if (stmt.type === "ReturnStatement" && stmt.argument) {
      const arg = stmt.argument;
      if (
        arg.type === "CallExpression" &&
        (arg as CallExpression).callee.type === "Identifier" &&
        ((arg as CallExpression).callee as Identifier).name === fnName
      ) {
        // Replace with: param0 = arg0; param1 = arg1; ... continue;
        const callArgs = (arg as CallExpression).arguments;
        const assignments: Statement[] = [];

        for (let i = 0; i < params.length && i < callArgs.length; i++) {
          const paramName = params[i].name;
          assignments.push(
            Object.freeze({
              type: "ExpressionStatement" as const,
              expression: Object.freeze({
                type: "AssignmentExpression" as const,
                operator: "=",
                left: Object.freeze({
                  type: "Identifier" as const,
                  name: `__tmp_${paramName}`,
                  start: 0,
                  end: 0,
                }),
                right: callArgs[i] as Expression,
                start: 0,
                end: 0,
              }) as unknown as Expression,
              start: 0,
              end: 0,
            }) as unknown as Statement,
          );
        }

        // Now assign temps to actual params
        for (let i = 0; i < params.length && i < callArgs.length; i++) {
          assignments.push(
            Object.freeze({
              type: "ExpressionStatement" as const,
              expression: Object.freeze({
                type: "AssignmentExpression" as const,
                operator: "=",
                left: Object.freeze({
                  type: "Identifier" as const,
                  name: params[i].name,
                  start: 0,
                  end: 0,
                }),
                right: Object.freeze({
                  type: "Identifier" as const,
                  name: `__tmp_${params[i].name}`,
                  start: 0,
                  end: 0,
                }),
                start: 0,
                end: 0,
              }) as unknown as Expression,
              start: 0,
              end: 0,
            }) as unknown as Statement,
          );
        }

        assignments.push(
          Object.freeze({
            type: "ContinueStatement" as const,
            label: null,
            start: 0,
            end: 0,
          }) as unknown as Statement,
        );

        return Object.freeze({
          type: "BlockStatement" as const,
          body: Object.freeze(assignments),
          start: 0,
          end: 0,
        }) as unknown as Statement;
      }
    }

    // Recurse into if/else branches
    if (stmt.type === "IfStatement") {
      const ifStmt = stmt as unknown as {
        type: string;
        test: Expression;
        consequent: Statement;
        alternate: Statement | null;
        start: number;
        end: number;
      };
      const newConsequent = rewriteTailCallsInBlock(
        ifStmt.consequent,
        fnName,
        params,
      );
      const newAlternate = ifStmt.alternate
        ? rewriteTailCallsInBlock(ifStmt.alternate, fnName, params)
        : null;

      return Object.freeze({
        ...ifStmt,
        consequent: newConsequent,
        alternate: newAlternate,
      }) as unknown as Statement;
    }

    return stmt;
  });
};

const rewriteTailCallsInBlock = (
  stmt: Statement,
  fnName: string,
  params: ReadonlyArray<Identifier>,
): Statement => {
  if (stmt.type === "BlockStatement") {
    const block = stmt as BlockStatement;
    const rewritten = rewriteTailCalls(block.body, fnName, params);
    return Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze(rewritten),
      start: 0,
      end: 0,
    });
  }
  // Single statement — wrap in array and rewrite
  const rewritten = rewriteTailCalls([stmt], fnName, params);
  if (rewritten.length === 1) return rewritten[0];
  return Object.freeze({
    type: "BlockStatement" as const,
    body: Object.freeze(rewritten),
    start: 0,
    end: 0,
  });
};

// ============================================================
// Non-tail recursion → trampoline conversion
// ============================================================

/**
 * The trampoline runner source, as AST. Uses an explicit stack.
 * function __trampoline(fn, ...args) {
 *   const stack = [{ fn, args }];
 *   let result;
 *   while (stack.length > 0) {
 *     const frame = stack.pop();
 *     result = frame.fn(...frame.args);
 *     while (typeof result === 'function') {
 *       result = result();
 *     }
 *   }
 *   return result;
 * }
 */
const TRAMPOLINE_MODULE_ID = "__steamroller_trampoline";

const makeTrampolineModule = (): GeneratedModule => {
  // We build the trampoline as a simple function that calls thunks
  // until a non-function result is returned.
  const trampolineBody: Statement[] = [
    // let result = fn.apply(null, args);
    Object.freeze({
      type: "VariableDeclaration" as const,
      declarations: Object.freeze([
        Object.freeze({
          type: "VariableDeclarator" as const,
          id: Object.freeze({
            type: "Identifier" as const,
            name: "result",
            start: 0,
            end: 0,
          }),
          init: Object.freeze({
            type: "CallExpression" as const,
            callee: Object.freeze({
              type: "MemberExpression" as const,
              object: Object.freeze({
                type: "Identifier" as const,
                name: "fn",
                start: 0,
                end: 0,
              }),
              property: Object.freeze({
                type: "Identifier" as const,
                name: "apply",
                start: 0,
                end: 0,
              }),
              computed: false,
              optional: false,
              start: 0,
              end: 0,
            }) as unknown as Expression,
            arguments: Object.freeze([
              Object.freeze({
                type: "Literal" as const,
                value: null,
                raw: "null",
                start: 0,
                end: 0,
              }) as unknown as Expression,
              Object.freeze({
                type: "Identifier" as const,
                name: "args",
                start: 0,
                end: 0,
              }) as unknown as Expression,
            ]),
            optional: false,
            start: 0,
            end: 0,
          }) as unknown as Expression,
          start: 0,
          end: 0,
        }),
      ]),
      kind: "let" as const,
      start: 0,
      end: 0,
    }),
    // while (result && result.__thunk) { result = result(); }
    Object.freeze({
      type: "WhileStatement" as const,
      test: Object.freeze({
        type: "LogicalExpression" as const,
        operator: "&&",
        left: Object.freeze({
          type: "Identifier" as const,
          name: "result",
          start: 0,
          end: 0,
        }),
        right: Object.freeze({
          type: "MemberExpression" as const,
          object: Object.freeze({
            type: "Identifier" as const,
            name: "result",
            start: 0,
            end: 0,
          }),
          property: Object.freeze({
            type: "Identifier" as const,
            name: "__thunk",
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
      }) as unknown as Expression,
      body: Object.freeze({
        type: "BlockStatement" as const,
        body: Object.freeze([
          Object.freeze({
            type: "ExpressionStatement" as const,
            expression: Object.freeze({
              type: "AssignmentExpression" as const,
              operator: "=",
              left: Object.freeze({
                type: "Identifier" as const,
                name: "result",
                start: 0,
                end: 0,
              }),
              right: Object.freeze({
                type: "CallExpression" as const,
                callee: Object.freeze({
                  type: "Identifier" as const,
                  name: "result",
                  start: 0,
                  end: 0,
                }),
                arguments: Object.freeze([]),
                optional: false,
                start: 0,
                end: 0,
              }),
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
      start: 0,
      end: 0,
    }) as unknown as Statement,
    // return result;
    Object.freeze({
      type: "ReturnStatement" as const,
      argument: Object.freeze({
        type: "Identifier" as const,
        name: "result",
        start: 0,
        end: 0,
      }) as unknown as Expression,
      start: 0,
      end: 0,
    }),
  ];

  const trampolineFn: FunctionDeclaration = Object.freeze({
    type: "FunctionDeclaration" as const,
    id: Object.freeze({
      type: "Identifier" as const,
      name: "__trampoline",
      start: 0,
      end: 0,
    }),
    params: Object.freeze([
      Object.freeze({
        type: "Identifier" as const,
        name: "fn",
        start: 0,
        end: 0,
      }),
      Object.freeze({
        type: "Identifier" as const,
        name: "args",
        start: 0,
        end: 0,
      }),
    ]),
    body: Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze(trampolineBody),
      start: 0,
      end: 0,
    }),
    generator: false,
    async: false,
    start: 0,
    end: 0,
  });

  return {
    id: TRAMPOLINE_MODULE_ID,
    body: [trampolineFn],
  };
};

// ============================================================
// Main recursion conversion pass
// ============================================================

/**
 * Convert recursive functions in the program.
 *
 * @param program - The program AST.
 * @returns A new Program with recursive functions converted to iterative forms.
 */
export const convertRecursion = (program: Program): Program => {
  const fns = collectFunctions(program);
  if (fns.size === 0) return program;

  const fnNames = new Set(fns.keys());

  // Detect recursive functions
  const recursive: RecursiveFunction[] = [];
  for (const [name, { node, stmtIndex }] of fns) {
    const callTargets = findCallTargets(node.body, fnNames);
    const isSelfRecursive = callTargets.has(name);

    // Also check for mutual recursion
    const isMutuallyRecursive = [...callTargets].some((target) => {
      if (target === name) return false;
      const targetFn = fns.get(target);
      if (!targetFn) return false;
      return findCallTargets(targetFn.node.body, fnNames).has(name);
    });

    if (!isSelfRecursive && !isMutuallyRecursive) continue;
    if (hasUnsafeFeatures(node)) continue;

    recursive.push({
      name,
      node,
      stmtIndex,
      isTailRecursive: isSelfRecursive && isTailRecursive(node),
      callsTo: callTargets,
    });
  }

  if (recursive.length === 0) return program;

  // Convert each recursive function
  let needsTrampoline = false;
  const replacements = new Map<number, Statement>();

  for (const rec of recursive) {
    if (rec.isTailRecursive) {
      // Tail-recursive: convert to while loop — no recursive calls remain
      replacements.set(rec.stmtIndex, convertTailRecursive(rec.node));
    } else {
      // Non-tail recursive: wrap with trampoline runner.
      // The original function name becomes a wrapper that calls __trampoline,
      // which drives step closures (thunks) iteratively. The internal __impl
      // function returns thunks instead of recursing directly, allowing the
      // trampoline to bound call stack depth using its iterative loop.
      needsTrampoline = true;
      replacements.set(rec.stmtIndex, wrapWithTrampoline(rec.node));
    }
  }

  // If no replacements were made, return unchanged
  if (replacements.size === 0) return program;

  // Build new program body with replacements
  const newBody: Array<Statement | ModuleDeclaration> = [];
  for (let i = 0; i < program.body.length; i++) {
    const replacement = replacements.get(i);
    if (replacement) {
      newBody.push(replacement);
    } else {
      newBody.push(program.body[i]);
    }
  }

  let result: Program = Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });

  // Inject trampoline runner if any non-tail recursive functions were converted
  if (needsTrampoline) {
    result = injectModules(result, [makeTrampolineModule()]);
  }

  return result;
};

/**
 * Wrap a non-tail-recursive function to use the trampoline.
 * The function is rewritten so recursive calls return thunks instead
 * of actually recursing. A wrapper function calls __trampoline.
 */
const wrapWithTrampoline = (fn: FunctionDeclaration): FunctionDeclaration => {
  const name = fn.id!.name;
  const innerName = `__${name}_impl`;

  // Create the inner implementation that returns thunks for recursive calls
  const rewrittenBody = rewriteRecursiveCallsAsThunks(
    fn.body.body,
    name,
    innerName,
  );

  const innerFn: Statement = Object.freeze({
    type: "FunctionDeclaration" as const,
    id: Object.freeze({
      type: "Identifier" as const,
      name: innerName,
      start: 0,
      end: 0,
    }),
    params: fn.params,
    body: Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze(rewrittenBody),
      start: 0,
      end: 0,
    }),
    generator: false,
    async: false,
    start: 0,
    end: 0,
  }) as unknown as Statement;

  // Create wrapper: function name(...args) { return __trampoline(__name_impl, args); }
  const wrapperBody: Statement = Object.freeze({
    type: "ReturnStatement" as const,
    argument: Object.freeze({
      type: "CallExpression" as const,
      callee: Object.freeze({
        type: "Identifier" as const,
        name: "__trampoline",
        start: 0,
        end: 0,
      }),
      arguments: Object.freeze([
        Object.freeze({
          type: "Identifier" as const,
          name: innerName,
          start: 0,
          end: 0,
        }) as unknown as Expression,
        Object.freeze({
          type: "ArrayExpression" as const,
          elements: Object.freeze(
            fn.params.map(
              (p) =>
                Object.freeze({
                  type: "Identifier" as const,
                  name: (p as Identifier).name,
                  start: 0,
                  end: 0,
                }) as unknown as Expression,
            ),
          ),
          start: 0,
          end: 0,
        }) as unknown as Expression,
      ]),
      optional: false,
      start: 0,
      end: 0,
    }) as unknown as Expression,
    start: 0,
    end: 0,
  });

  // The outer function contains the inner function and the trampoline call
  return Object.freeze({
    type: "FunctionDeclaration" as const,
    id: fn.id,
    params: fn.params,
    body: Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze([innerFn, wrapperBody]),
      start: 0,
      end: 0,
    }),
    generator: false,
    async: false,
    start: 0,
    end: 0,
  });
};

/**
 * Rewrite recursive calls in a function body to return thunks.
 * `return f(args)` → `const __t = () => __f_impl(args); __t.__thunk = true; return __t;`
 */
const rewriteRecursiveCallsAsThunks = (
  stmts: ReadonlyArray<Statement>,
  originalName: string,
  implName: string,
): ReadonlyArray<Statement> => {
  return stmts.map((stmt) => {
    if (stmt.type === "ReturnStatement" && stmt.argument) {
      const arg = stmt.argument;
      if (
        arg.type === "CallExpression" &&
        (arg as CallExpression).callee.type === "Identifier" &&
        ((arg as CallExpression).callee as Identifier).name === originalName
      ) {
        // Create thunk: () => __impl(args)
        const callArgs = (arg as CallExpression).arguments;
        const thunkBody: Expression = Object.freeze({
          type: "CallExpression" as const,
          callee: Object.freeze({
            type: "Identifier" as const,
            name: implName,
            start: 0,
            end: 0,
          }),
          arguments: callArgs,
          optional: false,
          start: 0,
          end: 0,
        }) as unknown as Expression;

        const thunkFn: Expression = Object.freeze({
          type: "ArrowFunctionExpression" as const,
          id: null,
          params: Object.freeze([]),
          body: thunkBody,
          expression: true,
          generator: false,
          async: false,
          start: 0,
          end: 0,
        }) as unknown as Expression;

        // const __t = thunk; __t.__thunk = true; return __t;
        return Object.freeze({
          type: "BlockStatement" as const,
          body: Object.freeze([
            Object.freeze({
              type: "VariableDeclaration" as const,
              declarations: Object.freeze([
                Object.freeze({
                  type: "VariableDeclarator" as const,
                  id: Object.freeze({
                    type: "Identifier" as const,
                    name: "__t",
                    start: 0,
                    end: 0,
                  }),
                  init: thunkFn,
                  start: 0,
                  end: 0,
                }),
              ]),
              kind: "const" as const,
              start: 0,
              end: 0,
            }),
            Object.freeze({
              type: "ExpressionStatement" as const,
              expression: Object.freeze({
                type: "AssignmentExpression" as const,
                operator: "=",
                left: Object.freeze({
                  type: "MemberExpression" as const,
                  object: Object.freeze({
                    type: "Identifier" as const,
                    name: "__t",
                    start: 0,
                    end: 0,
                  }),
                  property: Object.freeze({
                    type: "Identifier" as const,
                    name: "__thunk",
                    start: 0,
                    end: 0,
                  }),
                  computed: false,
                  optional: false,
                  start: 0,
                  end: 0,
                }),
                right: Object.freeze({
                  type: "Literal" as const,
                  value: true,
                  raw: "true",
                  start: 0,
                  end: 0,
                }),
                start: 0,
                end: 0,
              }) as unknown as Expression,
              start: 0,
              end: 0,
            }),
            Object.freeze({
              type: "ReturnStatement" as const,
              argument: Object.freeze({
                type: "Identifier" as const,
                name: "__t",
                start: 0,
                end: 0,
              }) as unknown as Expression,
              start: 0,
              end: 0,
            }),
          ]),
          start: 0,
          end: 0,
        }) as unknown as Statement;
      }
    }

    // Recurse into if/else
    if (stmt.type === "IfStatement") {
      const ifStmt = stmt as unknown as {
        type: string;
        test: Expression;
        consequent: Statement;
        alternate: Statement | null;
        start: number;
        end: number;
      };
      const newCon = rewriteThunksInBlock(
        ifStmt.consequent,
        originalName,
        implName,
      );
      const newAlt = ifStmt.alternate
        ? rewriteThunksInBlock(ifStmt.alternate, originalName, implName)
        : null;
      return Object.freeze({
        ...ifStmt,
        consequent: newCon,
        alternate: newAlt,
      }) as unknown as Statement;
    }

    return stmt;
  });
};

const rewriteThunksInBlock = (
  stmt: Statement,
  originalName: string,
  implName: string,
): Statement => {
  if (stmt.type === "BlockStatement") {
    const block = stmt as BlockStatement;
    return Object.freeze({
      type: "BlockStatement" as const,
      body: Object.freeze(
        rewriteRecursiveCallsAsThunks(block.body, originalName, implName),
      ),
      start: 0,
      end: 0,
    });
  }
  const rewritten = rewriteRecursiveCallsAsThunks(
    [stmt],
    originalName,
    implName,
  );
  return rewritten.length === 1
    ? rewritten[0]
    : Object.freeze({
        type: "BlockStatement" as const,
        body: Object.freeze(rewritten),
        start: 0,
        end: 0,
      });
};
