/**
 * @module minify/constant-fold
 * @description Constant Folding pass.
 *
 * Evaluates constant BinaryExpressions, UnaryExpressions,
 * LogicalExpressions, and ConditionalExpressions at compile time.
 */

import type {
  Program,
  Expression,
  Statement,
  Literal,
  BinaryExpression,
  UnaryExpression,
  LogicalExpression,
  ConditionalExpression,
  ModuleDeclaration,
  Declaration,
  BlockStatement,
  EmptyStatement,
} from "../ast/types.js";

/** An EmptyStatement node used as a placeholder when a dead branch is removed. */
const emptyStatement: EmptyStatement = Object.freeze({
  type: "EmptyStatement" as const,
  start: 0,
  end: 0,
});

/** Helper to create a Literal AST node from a primitive value. */
const makeLiteral = (value: string | number | boolean | null): Literal => ({
  type: "Literal",
  value,
  raw: typeof value === "string" ? JSON.stringify(value) : String(value),
  start: 0,
  end: 0,
});

/**
 * Map of compile-time constant definitions.
 * Keys are dot-separated member expressions (e.g., "process.env.NODE_ENV").
 * Values are the constant values to substitute.
 */
let defineMap: ReadonlyMap<string, string | number | boolean | null> =
  new Map();

/**
 * Set the define map for compile-time constants.
 * Called by the build pipeline to inject environment variables.
 */
export const setDefineMap = (
  defines: ReadonlyMap<string, string | number | boolean | null>,
): void => {
  defineMap = defines;
};

/**
 * Convert a member expression to a dotted string key (e.g., "process.env.NODE_ENV").
 */
const memberExpressionToKey = (expr: Expression): string | null => {
  if (expr.type === "Identifier") {
    return (expr as import("../ast/types.js").Identifier).name;
  }
  if (expr.type === "MemberExpression" && !expr.computed) {
    const obj = memberExpressionToKey(expr.object as Expression);
    const prop =
      expr.property.type === "Identifier"
        ? (expr.property as import("../ast/types.js").Identifier).name
        : null;
    if (obj && prop) return `${obj}.${prop}`;
  }
  return null;
};

/** Try to extract a constant JS value from a Literal node. */
const getConstantValue = (
  expr: Expression,
): { value: string | number | boolean | null } | undefined => {
  if (expr.type === "Literal" && typeof expr.value !== "object") {
    return { value: expr.value as string | number | boolean | null };
  }
  if (expr.type === "Identifier" && expr.name === "undefined") {
    return { value: undefined as unknown as null };
  }
  // Check define map for member expressions
  if (expr.type === "MemberExpression" || expr.type === "Identifier") {
    const key = memberExpressionToKey(expr);
    if (key && defineMap.has(key)) {
      return { value: defineMap.get(key)! };
    }
  }
  return undefined;
};

/**
 * Try to constant-fold a binary expression.
 */
const foldBinary = (node: BinaryExpression): Expression => {
  const left = foldExpression(node.left);
  const right = foldExpression(node.right);

  const lv = getConstantValue(left);
  const rv = getConstantValue(right);

  if (lv !== undefined && rv !== undefined) {
    const l = lv.value;
    const r = rv.value;
    let result: string | number | boolean | null | undefined;

    switch (node.operator) {
      case "+":
        result = (l as number) + (r as number);
        break;
      case "-":
        result = (l as number) - (r as number);
        break;
      case "*":
        result = (l as number) * (r as number);
        break;
      case "/":
        // IEEE 754: 0/0 → NaN, n/0 → ±Infinity — fold all division
        if (typeof l === "number" && typeof r === "number") {
          result = l / r;
        }
        break;
      case "%":
        if (typeof l === "number" && typeof r === "number" && r !== 0) {
          result = l % r;
        }
        break;
      case "**":
        result = (l as number) ** (r as number);
        break;
      case "|":
        result = (l as number) | (r as number);
        break;
      case "&":
        result = (l as number) & (r as number);
        break;
      case "^":
        result = (l as number) ^ (r as number);
        break;
      case "<<":
        result = (l as number) << (r as number);
        break;
      case ">>":
        result = (l as number) >> (r as number);
        break;
      case ">>>":
        result = (l as number) >>> (r as number);
        break;
      case "==":
        result = l == r;
        break;
      case "!=":
        result = l != r;
        break;
      case "===":
        result = l === r;
        break;
      case "!==":
        result = l !== r;
        break;
      case "<":
        result = (l as number) < (r as number);
        break;
      case "<=":
        result = (l as number) <= (r as number);
        break;
      case ">":
        result = (l as number) > (r as number);
        break;
      case ">=":
        result = (l as number) >= (r as number);
        break;
      default:
        break;
    }

    if (result !== undefined) {
      if (typeof result === "number") {
        if (isFinite(result)) {
          return makeLiteral(result);
        }
        // Handle NaN → 0/0, Infinity → 1/0, -Infinity → -1/0
        // These are represented as expressions, not literals
        if (Number.isNaN(result)) {
          return Object.freeze({
            type: "Identifier" as const,
            name: "NaN",
            start: 0,
            end: 0,
          }) as unknown as Expression;
        }
        if (result === Infinity) {
          return Object.freeze({
            type: "Identifier" as const,
            name: "Infinity",
            start: 0,
            end: 0,
          }) as unknown as Expression;
        }
        if (result === -Infinity) {
          return Object.freeze({
            type: "UnaryExpression" as const,
            operator: "-",
            prefix: true,
            argument: Object.freeze({
              type: "Identifier" as const,
              name: "Infinity",
              start: 0,
              end: 0,
            }) as unknown as Expression,
            start: 0,
            end: 0,
          }) as unknown as Expression;
        }
      }
      if (
        typeof result === "string" ||
        typeof result === "boolean" ||
        result === null
      ) {
        return makeLiteral(result);
      }
    }
    // For string concatenation, the result is always valid
    if (
      node.operator === "+" &&
      typeof l === "string" &&
      typeof r === "string"
    ) {
      return makeLiteral(l + r);
    }
    // Boolean results
    if (typeof result === "boolean") {
      return makeLiteral(result);
    }
  }

  if (left !== node.left || right !== node.right) {
    return { ...node, left, right };
  }
  return node;
};

/**
 * Try to constant-fold a unary expression.
 */
const foldUnary = (node: UnaryExpression): Expression => {
  const argument = foldExpression(node.argument);

  if (node.operator === "typeof" && argument.type === "Literal") {
    const val = argument.value;
    const result = typeof val;
    return makeLiteral(result);
  }

  if (node.operator === "typeof" && argument.type === "Identifier") {
    if (argument.name === "undefined") return makeLiteral("undefined");
  }

  const cv = getConstantValue(argument);
  if (cv !== undefined) {
    const v = cv.value;
    switch (node.operator) {
      case "!":
        return makeLiteral(!v);
      case "-":
        if (typeof v === "number") return makeLiteral(-v);
        break;
      case "+":
        if (typeof v === "number") return makeLiteral(+v);
        break;
      case "~":
        if (typeof v === "number") return makeLiteral(~v);
        break;
      case "void":
        return {
          type: "UnaryExpression",
          operator: "void",
          prefix: true,
          argument: makeLiteral(0),
          start: 0,
          end: 0,
        };
      default:
        break;
    }
  }

  if (argument !== node.argument) {
    return { ...node, argument };
  }
  return node;
};

/**
 * Try to constant-fold a logical expression.
 */
const foldLogical = (node: LogicalExpression): Expression => {
  const left = foldExpression(node.left);
  const right = foldExpression(node.right);

  const lv = getConstantValue(left);

  if (lv !== undefined) {
    if (node.operator === "&&") {
      return lv.value ? right : left;
    }
    if (node.operator === "||") {
      return lv.value ? left : right;
    }
    if (node.operator === "??") {
      return lv.value !== null && lv.value !== undefined ? left : right;
    }
  }

  if (left !== node.left || right !== node.right) {
    return { ...node, left, right };
  }
  return node;
};

/**
 * Try to constant-fold a conditional expression.
 */
const foldConditional = (node: ConditionalExpression): Expression => {
  const test = foldExpression(node.test);
  const consequent = foldExpression(node.consequent);
  const alternate = foldExpression(node.alternate);

  const tv = getConstantValue(test);
  if (tv !== undefined) {
    return tv.value ? consequent : alternate;
  }

  if (
    test !== node.test ||
    consequent !== node.consequent ||
    alternate !== node.alternate
  ) {
    return { ...node, test, consequent, alternate };
  }
  return node;
};

/**
 * Recursively fold constant expressions.
 */
const foldExpression = (expr: Expression): Expression => {
  // Check define map for compile-time constants (e.g., process.env.NODE_ENV)
  if (expr.type === "MemberExpression" || expr.type === "Identifier") {
    const defined = getConstantValue(expr);
    if (defined !== undefined) {
      return makeLiteral(defined.value);
    }
  }

  switch (expr.type) {
    case "BinaryExpression":
      return foldBinary(expr);
    case "UnaryExpression":
      return foldUnary(expr);
    case "LogicalExpression":
      return foldLogical(expr);
    case "ConditionalExpression":
      return foldConditional(expr);
    case "CallExpression": {
      const args = expr.arguments.map((a) =>
        a.type === "SpreadElement"
          ? { ...a, argument: foldExpression(a.argument) }
          : foldExpression(a),
      );
      const callee =
        expr.callee.type === "Super"
          ? expr.callee
          : foldExpression(expr.callee);
      return { ...expr, callee, arguments: args };
    }
    case "ArrayExpression": {
      const elements = expr.elements.map((e) => {
        if (e === null) return null;
        if (e.type === "SpreadElement")
          return { ...e, argument: foldExpression(e.argument) };
        return foldExpression(e);
      });
      return { ...expr, elements };
    }
    case "ObjectExpression": {
      const properties = expr.properties.map((p) => {
        if (p.type === "SpreadElement")
          return { ...p, argument: foldExpression(p.argument) };
        return {
          ...p,
          value: foldExpression(p.value as Expression),
          key: foldExpression(p.key),
        };
      });
      return { ...expr, properties };
    }
    case "AssignmentExpression": {
      return { ...expr, right: foldExpression(expr.right) };
    }
    case "SequenceExpression": {
      const expressions = expr.expressions.map(foldExpression);
      return { ...expr, expressions };
    }
    case "MemberExpression": {
      const object =
        expr.object.type === "Super"
          ? expr.object
          : foldExpression(expr.object);
      const property = expr.computed
        ? foldExpression(expr.property)
        : expr.property;
      return { ...expr, object, property };
    }
    case "ArrowFunctionExpression": {
      if (expr.expression && expr.body.type !== "BlockStatement") {
        const body = foldExpression(expr.body as Expression);
        return { ...expr, body };
      }
      if (expr.body.type === "BlockStatement") {
        const body = foldBlock(expr.body);
        return { ...expr, body };
      }
      return expr;
    }
    case "FunctionExpression": {
      const body = foldBlock(expr.body);
      return { ...expr, body };
    }
    default:
      return expr;
  }
};

/**
 * Fold constants inside a block statement.
 */
const foldBlock = (block: BlockStatement): BlockStatement => {
  const body = block.body.map(foldStatement);
  return { ...block, body };
};

/**
 * Fold constants inside a statement.
 */
const foldStatement = (stmt: Statement): Statement => {
  switch (stmt.type) {
    case "ExpressionStatement":
      return { ...stmt, expression: foldExpression(stmt.expression) };
    case "ReturnStatement":
      return {
        ...stmt,
        argument: stmt.argument ? foldExpression(stmt.argument) : null,
      };
    case "ThrowStatement":
      return { ...stmt, argument: foldExpression(stmt.argument) };
    case "VariableDeclaration": {
      const declarations = stmt.declarations.map((d) => ({
        ...d,
        init: d.init ? foldExpression(d.init) : null,
      }));
      return { ...stmt, declarations };
    }
    case "IfStatement": {
      const test = foldExpression(stmt.test);
      // Dead branch elimination: if the test is a constant, keep only the live branch
      if (test.type === "Literal" && test.value === true) {
        return foldStatement(stmt.consequent);
      }
      if (test.type === "Literal" && test.value === false) {
        return stmt.alternate ? foldStatement(stmt.alternate) : emptyStatement;
      }
      const consequent = foldStatement(stmt.consequent);
      const alternate = stmt.alternate ? foldStatement(stmt.alternate) : null;
      return { ...stmt, test, consequent, alternate };
    }
    case "WhileStatement": {
      const test = foldExpression(stmt.test);
      const body = foldStatement(stmt.body);
      return { ...stmt, test, body };
    }
    case "ForStatement": {
      const test = stmt.test ? foldExpression(stmt.test) : null;
      const update = stmt.update ? foldExpression(stmt.update) : null;
      const body = foldStatement(stmt.body);
      return { ...stmt, test, update, body };
    }
    case "BlockStatement": {
      const body = stmt.body.map(foldStatement);
      return { ...stmt, body };
    }
    case "FunctionDeclaration": {
      const body = foldBlock(stmt.body);
      return { ...stmt, body };
    }
    case "SwitchStatement": {
      const discriminant = foldExpression(stmt.discriminant);
      const cases = stmt.cases.map((c) => ({
        ...c,
        test: c.test ? foldExpression(c.test) : null,
        consequent: c.consequent.map(foldStatement),
      }));
      return { ...stmt, discriminant, cases };
    }
    case "TryStatement": {
      const block = foldBlock(stmt.block);
      const handler = stmt.handler
        ? { ...stmt.handler, body: foldBlock(stmt.handler.body) }
        : null;
      const finalizer = stmt.finalizer ? foldBlock(stmt.finalizer) : null;
      return { ...stmt, block, handler, finalizer };
    }
    default:
      return stmt;
  }
};

/**
 * Fold constants throughout an AST.
 *
 * @param ast - The parsed Program AST
 * @returns A new Program with constants folded
 */
/**
 * Create an OptimizationPass for the fixed-point loop.
 */
export const createConstantFoldPass =
  (): import("../optimize/fixed-point-loop.js").OptimizationPass => ({
    name: "constant-fold",
    transform: foldConstants,
  });

export const foldConstants = (ast: Program): Program => {
  const body = ast.body.map((stmt) => {
    if (stmt.type === "ExportNamedDeclaration") {
      if (stmt.declaration) {
        const decl = foldStatement(
          stmt.declaration as Statement,
        ) as Declaration;
        return { ...stmt, declaration: decl };
      }
      return stmt;
    }
    if (stmt.type === "ExportDefaultDeclaration") {
      if (
        stmt.declaration.type === "FunctionDeclaration" ||
        stmt.declaration.type === "ClassDeclaration"
      ) {
        const decl = foldStatement(
          stmt.declaration as Statement,
        ) as Declaration;
        return { ...stmt, declaration: decl };
      }
      const decl = foldExpression(stmt.declaration as Expression);
      return { ...stmt, declaration: decl };
    }
    if (
      stmt.type === "ImportDeclaration" ||
      stmt.type === "ExportAllDeclaration"
    ) {
      return stmt;
    }
    return foldStatement(stmt as Statement);
  });
  return { ...ast, body };
};
