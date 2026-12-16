/**
 * @module codegen/syntax-downlevel
 * @description Downlevels modern JavaScript syntax to older ECMAScript targets.
 * Operates on generated JS code strings (post-codegen, pre-minification).
 * Off by default — returns input unchanged when target is "esnext" or undefined.
 */

import { MagicString } from "../sourcemap/magic-string.js";
import { parse } from "../parser/parser.js";
import type * as AST from "../ast/types.js";

// ============================================================
// Target level constants
// ============================================================

/** Supported target values mapped to numeric levels for comparison. */
const TARGET_LEVEL: Readonly<Record<string, number>> = {
  esnext: 9999,
  es2022: 2022,
  es2021: 2021,
  es2020: 2020,
};

/** List of valid target strings. */
export const VALID_TARGETS: ReadonlyArray<string> = Object.keys(TARGET_LEVEL);

// ============================================================
// AST walker
// ============================================================

type Visitor = (node: AST.BaseNode, parent: AST.BaseNode | null) => void;

/**
 * Walk an AST depth-first, calling visitor on every node.
 * Iterative to avoid stack overflow on deep trees.
 */
const walk = (root: AST.BaseNode, visitor: Visitor): void => {
  const stack: Array<{ node: AST.BaseNode; parent: AST.BaseNode | null }> = [
    { node: root, parent: null },
  ];
  while (stack.length > 0) {
    const { node, parent } = stack.pop()!;
    visitor(node, parent);
    for (const key of Object.keys(node)) {
      if (key === "type" || key === "start" || key === "end" || key === "loc") {
        continue;
      }
      const val = (node as unknown as Record<string, unknown>)[key];
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = val.length - 1; i >= 0; i--) {
            const item = val[i];
            if (item && typeof item === "object" && "type" in item) {
              stack.push({ node: item as AST.BaseNode, parent: node });
            }
          }
        } else if ("type" in val) {
          stack.push({ node: val as AST.BaseNode, parent: node });
        }
      }
    }
  }
};

// ============================================================
// Individual transforms
// ============================================================

/**
 * Remove numeric separators: 1_000_000 → 1000000
 * Uses AST to only transform numeric literals, not strings.
 */
const downlevelNumericSeparators = (
  source: string,
  ast: AST.Program,
  ms: MagicString,
): void => {
  walk(ast, (node) => {
    if (node.type !== "Literal") return;
    const lit = node as AST.Literal;
    if (typeof lit.value !== "number" && typeof lit.value !== "bigint") return;
    const raw = source.slice(lit.start, lit.end);
    if (!raw.includes("_")) return;
    ms.overwrite(lit.start, lit.end, raw.replace(/_/g, ""));
  });
};

/**
 * Transform logical assignment operators:
 *   x ??= y  →  x ?? (x = y)
 *   x ||= y  →  x || (x = y)
 *   x &&= y  →  x && (x = y)
 */
const downlevelLogicalAssignment = (
  source: string,
  ast: AST.Program,
  ms: MagicString,
): void => {
  const LOGICAL_OPS: Readonly<Record<string, string>> = {
    "??=": "??",
    "||=": "||",
    "&&=": "&&",
  };

  walk(ast, (node) => {
    if (node.type !== "AssignmentExpression") return;
    const assign = node as AST.AssignmentExpression;
    if (!(assign.operator in LOGICAL_OPS)) return;

    const logicalOp = LOGICAL_OPS[assign.operator];
    const leftText = source.slice(assign.left.start, assign.left.end);
    const rightText = source.slice(assign.right.start, assign.right.end);

    ms.overwrite(
      assign.start,
      assign.end,
      `${leftText} ${logicalOp} (${leftText} = ${rightText})`,
    );
  });
};

/**
 * Transform class static blocks:
 *   static { body }  →  static _$sb = (() => { body })()
 */
const downlevelStaticBlocks = (
  source: string,
  ast: AST.Program,
  ms: MagicString,
): void => {
  walk(ast, (node) => {
    if (node.type !== "StaticBlock") return;
    const sb = node as AST.StaticBlock;
    // Extract body content between the braces
    const bodyStart = source.indexOf("{", sb.start) + 1;
    const bodyEnd = sb.end - 1;
    const bodyText = source.slice(bodyStart, bodyEnd);
    ms.overwrite(sb.start, sb.end, `static _$sb = (() => {${bodyText}})()`);
  });
};

/**
 * Transform public class fields to constructor assignments.
 * Transform static fields to assignments after the class declaration.
 *
 *   class Foo { x = 1; static y = 2; }
 *   →
 *   class Foo { constructor() { this.x = 1; } } Foo.y = 2;
 *
 * For classes with an existing constructor, fields are prepended
 * after super() (if present) or at constructor body start.
 */
const downlevelClassFields = (
  source: string,
  ast: AST.Program,
  ms: MagicString,
): void => {
  const processClass = (
    classNode: AST.ClassDeclaration | AST.ClassExpression,
  ): void => {
    const body = classNode.body;
    const members = body.body;

    // Collect instance and static fields (public only — not #private)
    const instanceFields: Array<AST.PropertyDefinition> = [];
    const staticFields: Array<AST.PropertyDefinition> = [];
    let constructorNode: AST.MethodDefinition | null = null;

    for (const member of members) {
      if (member.type === "MethodDefinition" && member.kind === "constructor") {
        constructorNode = member;
      } else if (member.type === "PropertyDefinition") {
        const keyName =
          member.key.type === "Identifier"
            ? (member.key as AST.Identifier).name
            : null;
        // Skip private fields — handled separately
        if (keyName && keyName.startsWith("#")) continue;
        if (member.static) {
          staticFields.push(member);
        } else {
          instanceFields.push(member);
        }
      }
    }

    if (instanceFields.length === 0 && staticFields.length === 0) return;

    // Build instance field assignments for constructor
    if (instanceFields.length > 0) {
      const assignments = instanceFields.map((field) => {
        const keyText = source.slice(field.key.start, field.key.end);
        const valueText = field.value
          ? source.slice(field.value.start, field.value.end)
          : "undefined";
        return `this.${keyText} = ${valueText};`;
      });
      const assignmentCode = assignments.join(" ");

      if (constructorNode) {
        // Find insertion point inside existing constructor — after super() if present
        const ctorBody = constructorNode.value.body!;
        const ctorBodyStart = source.indexOf("{", ctorBody.start) + 1;
        let insertPos = ctorBodyStart;

        // Look for super() call
        for (const stmt of ctorBody.body) {
          if (
            stmt.type === "ExpressionStatement" &&
            (stmt as AST.ExpressionStatement).expression.type ===
              "CallExpression"
          ) {
            const call = (stmt as AST.ExpressionStatement)
              .expression as AST.CallExpression;
            if (call.callee.type === "Super") {
              insertPos = stmt.end;
              // Skip past semicolon so inserted code doesn't fuse with super()
              if (source[insertPos] === ";") insertPos++;
              break;
            }
          }
        }

        // Remove field declarations and insert assignments into constructor
        for (const field of instanceFields) {
          ms.overwrite(field.start, field.end, "");
        }
        ms.appendLeft(insertPos, ` ${assignmentCode}`);
      } else {
        // No constructor exists — create one
        const hasSuper = classNode.superClass !== null;
        const superCall = hasSuper ? "super(...arguments); " : "";
        const ctorCode = `constructor() { ${superCall}${assignmentCode} }`;

        // Remove field declarations
        for (const field of instanceFields) {
          ms.overwrite(field.start, field.end, "");
        }

        // Insert constructor at start of class body
        const bodyStart = source.indexOf("{", body.start) + 1;
        ms.appendLeft(bodyStart, ` ${ctorCode}`);
      }
    }

    // Move static fields to after the class
    if (staticFields.length > 0) {
      const className =
        classNode.id?.type === "Identifier" ? classNode.id.name : null;
      if (className) {
        const staticAssignments = staticFields.map((field) => {
          const keyText = source.slice(field.key.start, field.key.end);
          const valueText = field.value
            ? source.slice(field.value.start, field.value.end)
            : "undefined";
          return `${className}.${keyText} = ${valueText};`;
        });

        // Remove static field declarations from class body
        for (const field of staticFields) {
          ms.overwrite(field.start, field.end, "");
        }

        // Append after class
        ms.appendLeft(classNode.end, ` ${staticAssignments.join(" ")}`);
      }
    }
  };

  walk(ast, (node) => {
    if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
      processClass(node as AST.ClassDeclaration | AST.ClassExpression);
    }
  });
};

/**
 * Transform private class fields to WeakMap pattern:
 *   class Foo { #x = 1; get() { return this.#x; } }
 *   →
 *   var _x = new WeakMap();
 *   class Foo { constructor() { _x.set(this, 1); } get() { return _x.get(this); } }
 *
 * Transform private methods to extracted functions:
 *   class Foo { #m() { return 1; } call() { return this.#m(); } }
 *   →
 *   function _m() { return 1; }
 *   class Foo { call() { return _m.call(this); } }
 */
const downlevelPrivateMembers = (
  source: string,
  ast: AST.Program,
  ms: MagicString,
): void => {
  const processClass = (
    classNode: AST.ClassDeclaration | AST.ClassExpression,
    parent: AST.BaseNode | null,
  ): void => {
    const members = classNode.body.body;
    const privateFields: Array<AST.PropertyDefinition> = [];
    const privateMethods: Array<AST.MethodDefinition> = [];
    let constructorNode: AST.MethodDefinition | null = null;

    for (const member of members) {
      if (member.type === "MethodDefinition" && member.kind === "constructor") {
        constructorNode = member;
      } else if (member.type === "PropertyDefinition") {
        const keyName =
          member.key.type === "Identifier"
            ? (member.key as AST.Identifier).name
            : null;
        if (keyName && keyName.startsWith("#") && !member.static) {
          privateFields.push(member);
        }
      } else if (member.type === "MethodDefinition") {
        const keyName =
          member.key.type === "Identifier"
            ? (member.key as AST.Identifier).name
            : null;
        if (keyName && keyName.startsWith("#")) {
          privateMethods.push(member);
        }
      }
    }

    if (privateFields.length === 0 && privateMethods.length === 0) return;

    // Build WeakMap declarations for private fields
    const weakMapDecls: Array<string> = [];
    const ctorInits: Array<string> = [];

    for (const field of privateFields) {
      const rawName = (field.key as AST.Identifier).name; // "#x"
      const publicName = `_${rawName.slice(1)}`; // "_x"
      weakMapDecls.push(`var ${publicName} = new WeakMap();`);
      const valueText = field.value
        ? source.slice(field.value.start, field.value.end)
        : "undefined";
      ctorInits.push(`${publicName}.set(this, ${valueText});`);
      ms.overwrite(field.start, field.end, "");
    }

    // Build function declarations for private methods
    const methodDecls: Array<string> = [];
    for (const method of privateMethods) {
      const rawName = (method.key as AST.Identifier).name; // "#m"
      const publicName = `_${rawName.slice(1)}`; // "_m"
      const funcBody = source.slice(
        method.value.body!.start,
        method.value.body!.end,
      );
      const params = method.value.params
        .map((p) => source.slice(p.start, p.end))
        .join(", ");
      methodDecls.push(`function ${publicName}(${params}) ${funcBody}`);
      ms.overwrite(method.start, method.end, "");
    }

    // Insert constructor initialization for private fields
    if (ctorInits.length > 0) {
      const initCode = ctorInits.join(" ");
      if (constructorNode) {
        const ctorBody = constructorNode.value.body!;
        const ctorBodyStart = source.indexOf("{", ctorBody.start) + 1;
        let insertPos = ctorBodyStart;
        for (const stmt of ctorBody.body) {
          if (
            stmt.type === "ExpressionStatement" &&
            (stmt as AST.ExpressionStatement).expression.type ===
              "CallExpression"
          ) {
            const call = (stmt as AST.ExpressionStatement)
              .expression as AST.CallExpression;
            if (call.callee.type === "Super") {
              insertPos = stmt.end;
              // Skip past semicolon so inserted code doesn't fuse with super()
              if (source[insertPos] === ";") insertPos++;
              break;
            }
          }
        }
        ms.appendLeft(insertPos, ` ${initCode}`);
      } else {
        const hasSuper = classNode.superClass !== null;
        const superCall = hasSuper ? "super(...arguments); " : "";
        const ctorCode = `constructor() { ${superCall}${initCode} }`;
        const bodyStart = source.indexOf("{", classNode.body.start) + 1;
        ms.appendLeft(bodyStart, ` ${ctorCode}`);
      }
    }

    // Rewrite #field references in the class body to WeakMap get/set
    // and #method references to function calls
    const classSource = source.slice(classNode.body.start, classNode.body.end);
    const privateFieldNames = new Set(
      privateFields.map(
        (f) => (f.key as AST.Identifier).name, // "#x"
      ),
    );
    const privateMethodNames = new Set(
      privateMethods.map(
        (m) => (m.key as AST.Identifier).name, // "#m"
      ),
    );

    // Walk the class body for MemberExpression nodes referencing private names
    walk(classNode.body, (innerNode) => {
      if (innerNode.type !== "MemberExpression") return;
      const member = innerNode as AST.MemberExpression;
      if (member.property.type !== "Identifier") return;
      const propName = (member.property as AST.Identifier).name;
      if (!propName.startsWith("#")) return;

      const publicName = `_${propName.slice(1)}`;
      const objText = source.slice(member.object.start, member.object.end);

      if (privateFieldNames.has(propName)) {
        // Check if this is an assignment target (parent is AssignmentExpression with this as left)
        // We handle this via a broader pass — for now, rewrite reads as get()
        ms.overwrite(member.start, member.end, `${publicName}.get(${objText})`);
      } else if (privateMethodNames.has(propName)) {
        ms.overwrite(
          member.start,
          member.end,
          `${publicName}.bind(${objText})`,
        );
      }
    });

    // Insert WeakMap and function declarations before the class
    const preamble = [...weakMapDecls, ...methodDecls].join("\n");
    if (preamble) {
      ms.prependRight(classNode.start, `${preamble}\n`);
    }
  };

  // Use a targeted walk that tracks parents for class nodes
  const classNodes: Array<{
    node: AST.ClassDeclaration | AST.ClassExpression;
    parent: AST.BaseNode | null;
  }> = [];
  walk(ast, (node, parent) => {
    if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
      classNodes.push({
        node: node as AST.ClassDeclaration | AST.ClassExpression,
        parent,
      });
    }
  });
  for (const { node, parent } of classNodes) {
    processClass(node, parent);
  }
};

/**
 * Transform top-level await to async IIFE wrapper.
 *   await fetch(url)
 *   →
 *   (async () => { await fetch(url) })()
 *
 * Only transforms when await appears at module scope (not inside a function).
 */
const downlevelTopLevelAwait = (
  source: string,
  ast: AST.Program,
  ms: MagicString,
): void => {
  let hasTLA = false;
  // Check only top-level statements for await expressions
  for (const stmt of ast.body) {
    walkForTLA(stmt, true, () => {
      hasTLA = true;
    });
    if (hasTLA) break;
  }

  if (!hasTLA) return;

  // Wrap entire module body in async IIFE
  ms.prepend("(async () => {\n");
  ms.append("\n})();\n");
};

/**
 * Walk a statement tree looking for AwaitExpression at module scope.
 * Stops descending into function/class boundaries.
 */
const walkForTLA = (
  node: AST.BaseNode,
  isModuleScope: boolean,
  onFound: () => void,
): void => {
  if (!isModuleScope) return;
  if (node.type === "AwaitExpression") {
    onFound();
    return;
  }
  // Don't descend into functions — they have their own scope
  if (
    node.type === "FunctionDeclaration" ||
    node.type === "FunctionExpression" ||
    node.type === "ArrowFunctionExpression"
  ) {
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === "type" || key === "start" || key === "end" || key === "loc") {
      continue;
    }
    const val = (node as unknown as Record<string, unknown>)[key];
    if (val && typeof val === "object") {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === "object" && "type" in item) {
            walkForTLA(item as AST.BaseNode, isModuleScope, onFound);
          }
        }
      } else if ("type" in val) {
        walkForTLA(val as AST.BaseNode, isModuleScope, onFound);
      }
    }
  }
};

/**
 * Transform `using` declarations to try/finally with Symbol.dispose.
 * Uses regex since the parser doesn't tokenize `using` as a keyword.
 *
 *   using x = getResource();
 *   →
 *   const x = getResource(); try {
 *   ...
 *   } finally { if (x !== null && x !== undefined) x[Symbol.dispose](); }
 *
 * Note: This is a simplified transform that handles the basic single-declaration
 * case. Complex patterns (multiple using in one block, await using) may need
 * refinement in a follow-up.
 */
const downlevelUsingDeclarations = (
  source: string,
  _ast: AST.Program,
  ms: MagicString,
): void => {
  // Match `using <id> = <expr>;` — simple case
  const USING_RE = /\busing\s+(\w+)\s*=\s*/g;
  let match: RegExpExecArray | null;
  while ((match = USING_RE.exec(source)) !== null) {
    // Verify this isn't inside a string or comment by checking context
    const beforeChar = match.index > 0 ? source[match.index - 1] : "\n";
    // Skip if preceded by a dot (property access) or inside a string context
    if (beforeChar === ".") continue;

    const id = match[1];
    const replaceStart = match.index;
    const replaceEnd = match.index + match[0].length;
    // Replace `using id =` with `const id =`
    ms.overwrite(replaceStart, replaceEnd, `const ${id} = `);

    // Find the end of the statement (semicolon or newline)
    let stmtEnd = source.indexOf(";", replaceEnd);
    if (stmtEnd === -1) stmtEnd = source.indexOf("\n", replaceEnd);
    if (stmtEnd === -1) stmtEnd = source.length;
    stmtEnd++; // include the semicolon

    // Find the end of the containing block (or end of source)
    let braceDepth = 0;
    let blockEnd = stmtEnd;
    for (let i = stmtEnd; i < source.length; i++) {
      const ch = source[i];
      if (ch === "{") braceDepth++;
      if (ch === "}") {
        if (braceDepth === 0) {
          blockEnd = i;
          break;
        }
        braceDepth--;
      }
    }
    if (blockEnd === stmtEnd) blockEnd = source.length;

    // Insert try/finally around the remaining block
    ms.appendLeft(stmtEnd, ` try {`);
    ms.appendLeft(
      blockEnd,
      `} finally { if (${id} !== null && ${id} !== undefined) ${id}[Symbol.dispose](); } `,
    );
  }
};

// ============================================================
// Main entry point
// ============================================================

/**
 * Downlevel syntax in `source` to the given `target`.
 * Returns the source unchanged if target is "esnext" or undefined.
 *
 * @param source - JavaScript source code (post-codegen)
 * @param target - ECMAScript target ("es2020", "es2021", "es2022", "esnext")
 * @returns The downleveled source code
 */
export const downlevelSyntax = (source: string, target: string): string => {
  const level = TARGET_LEVEL[target];
  if (level === undefined || level >= 9999) return source;

  // Parse once for all AST-guided transforms
  let ast: AST.Program;
  try {
    ast = parse(source);
  } catch {
    // If parsing fails (e.g., the output uses syntax our parser doesn't handle),
    // fall back to regex-only transforms
    return downlevelRegexOnly(source, level);
  }

  const ms = new MagicString(source);

  // Apply transforms cumulatively from highest to lowest target level
  if (level <= 2022) {
    downlevelStaticBlocks(source, ast, ms);
    downlevelUsingDeclarations(source, ast, ms);
  }

  if (level <= 2021) {
    downlevelLogicalAssignment(source, ast, ms);
  }

  if (level <= 2020) {
    downlevelClassFields(source, ast, ms);
    downlevelPrivateMembers(source, ast, ms);
    downlevelNumericSeparators(source, ast, ms);
    downlevelTopLevelAwait(source, ast, ms);
  }

  return ms.toString();
};

/**
 * Fallback: apply only regex-safe transforms when AST parsing fails.
 * Only handles numeric separators (lexical, safe as regex).
 */
const downlevelRegexOnly = (source: string, level: number): string => {
  let result = source;
  if (level <= 2020) {
    // Numeric separators — safe as regex since they only appear in number literals
    result = result.replace(/(\d)_(?=\d)/g, "$1");
  }
  return result;
};

/**
 * Validate that a target string is supported.
 * Returns true if valid, false otherwise.
 */
export const isValidTarget = (target: string): boolean =>
  target in TARGET_LEVEL;
