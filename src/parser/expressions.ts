/**
 * Expression parsing module for the Steamroller parser.
 *
 * Handles primary/literal expressions including identifiers, literals,
 * this, arrays, objects, template literals, and parenthesized expressions.
 * Also provides assignment, sequence, binary, unary, update, and
 * conditional expression parsing via Pratt parsing (issue #29).
 *
 * Function/arrow/class expressions are handled by the function-class-expr module.
 * Member/call expressions are handled by the member-call module.
 *
 * @module parser/expressions
 */

import type * as AST from "../ast/types.js";
import type { Lexer } from "./lexer.js";
import { TokenType } from "./token-types.js";
import { tokenTypeName } from "./token-types.js";
import { parseType as tsParseType } from "./typescript.js";
import {
  parseBinaryExpression,
  parseUnaryExpression,
  parseConditionalExpression,
  parseAssignment,
  setPrimaryExpressionParser,
} from "./operators.js";
import {
  parseMemberCallExpression,
  parseNewExpression,
  parseSuperExpression,
} from "./member-call.js";
import {
  parseFunctionExpression,
  parseArrowFunction,
  parseClassExpression,
  parseParams,
  isArrowAfterParen,
  isArrowAfterIdent,
} from "./function-class-expr.js";
import type { ExprContext } from "./function-class-expr.js";

/**
 * Internal reference to the block statement parser.
 * Set by `setBlockStatementParser` during module initialization from parser.ts.
 *
 * This avoids circular imports between expressions.ts and statements.ts.
 */
let parseBlockStatementFn: (lexer: Lexer) => AST.BlockStatement;

/**
 * Internal reference to the JSX parser function.
 * Set by `setJSXParser` when JSX is enabled, allowing JSX elements
 * in expression position.
 */
let parseJSXFn: ((lexer: Lexer) => AST.Expression) | null = null;

/**
 * Internal TypeScript context factory, set by parser.ts when TypeScript mode
 * is enabled. Used by buildExprContext to give function/arrow parsers
 * access to type annotation parsing.
 */
let tsContextFactory: (() => import("./typescript.js").TSParserContext) | null =
  null;

/**
 * Register the block statement parser function.
 * Called by parser.ts during initialization to break the
 * circular dependency between expressions and statements modules.
 *
 * @param fn - The block statement parser function.
 */
export const setBlockStatementParser = (
  fn: (lexer: Lexer) => AST.BlockStatement,
): void => {
  parseBlockStatementFn = fn;
};

/**
 * Register the JSX parser function.
 * Called by parser.ts when JSX mode is enabled.
 *
 * @param fn - The JSX parser function, or null to disable.
 */
export const setJSXParser = (
  fn: ((lexer: Lexer) => AST.Expression) | null,
): void => {
  parseJSXFn = fn;
};

/**
 * Register the TypeScript context factory.
 * Called by parser.ts when TypeScript mode is enabled to provide
 * type annotation parsing capabilities to function/arrow expressions.
 */
export const setTSContextFactory = (
  fn: (() => import("./typescript.js").TSParserContext) | null,
): void => {
  tsContextFactory = fn;
};

/**
 * Build an ExprContext for the function-class-expr module.
 *
 * @param lexer - The lexer instance.
 * @returns The expression context for function/class expression parsing.
 */
const buildExprContext = (lexer: Lexer): ExprContext => ({
  lexer,
  parseAssignmentExpression: (lex: Lexer, allowIn: boolean) =>
    parseAssignmentExpression(lex, allowIn),
  parseBlockStatementFromLexer: (lex: Lexer) => parseBlockStatementFn(lex),
  ...(tsContextFactory
    ? {
        typescriptEnabled: true,
        buildTSContext: tsContextFactory,
      }
    : {}),
});

/**
 * Parse a full expression, handling sequence expressions (comma-separated).
 *
 * @param lexer - The lexer instance to consume tokens from.
 * @param allowIn - Whether the `in` operator is permitted. Defaults to true.
 * @returns The parsed Expression AST node.
 */
export const parseExpression = (
  lexer: Lexer,
  allowIn: boolean = true,
): AST.Expression => {
  const expr = parseAssignmentExpression(lexer, allowIn);

  // Check for sequence expression (comma-separated)
  if (!lexer.is(TokenType.Comma)) {
    return expr;
  }

  const expressions: Array<AST.Expression> = [expr];
  const start = expr.start;

  while (lexer.is(TokenType.Comma)) {
    lexer.next();
    const next = parseAssignmentExpression(lexer, allowIn);
    expressions.push(next);
  }

  const end = expressions[expressions.length - 1].end;

  return Object.freeze({
    type: "SequenceExpression" as const,
    start,
    end,
    expressions: Object.freeze(expressions),
  });
};

/**
 * Parse a yield expression: yield [expr] or yield* expr.
 *
 * Yield has very low precedence (lower than assignment) and is only
 * valid inside generator function bodies.
 *
 * @param lexer - The lexer instance.
 * @param allowIn - Whether the `in` operator is permitted.
 * @returns The YieldExpression AST node.
 */
const parseYieldExpression = (
  lexer: Lexer,
  allowIn: boolean,
): AST.YieldExpression => {
  const start = lexer.token.start;
  lexer.next(); // consume 'yield'

  // Check for delegate: yield*
  let delegate = false;
  if (lexer.is(TokenType.Star) && !lexer.hadLineTerminatorBefore) {
    delegate = true;
    lexer.next(); // consume '*'
  }

  // yield without argument (line terminator or restricted token follows)
  let argument: AST.Expression | null = null;
  if (
    !delegate &&
    (lexer.hadLineTerminatorBefore || isYieldTerminator(lexer))
  ) {
    argument = null;
  } else {
    argument = parseAssignmentExpression(lexer, allowIn);
  }

  const end = argument !== null ? argument.end : start + 5;

  return Object.freeze({
    type: "YieldExpression" as const,
    start,
    end,
    argument,
    delegate,
  });
};

/**
 * Check if the current token terminates a yield expression without argument.
 *
 * @param lexer - The lexer instance.
 * @returns True if yield should have no argument.
 */
const isYieldTerminator = (lexer: Lexer): boolean => {
  const t = lexer.token.type;
  return (
    t === TokenType.Semicolon ||
    t === TokenType.RightParen ||
    t === TokenType.RightBracket ||
    t === TokenType.RightBrace ||
    t === TokenType.Comma ||
    t === TokenType.Colon ||
    t === TokenType.EOF
  );
};

/**
 * Parse an await expression: await expr.
 *
 * Await has unary-like precedence (higher than assignment, lower than unary).
 * Only valid inside async function bodies.
 *
 * @param lexer - The lexer instance.
 * @returns The AwaitExpression AST node.
 */
const parseAwaitExpression = (lexer: Lexer): AST.AwaitExpression => {
  const start = lexer.token.start;
  lexer.next(); // consume 'await'

  // Parse the argument as a unary expression (await binds tighter than binary)
  const argument = parseUnaryExpression(lexer, () =>
    parseLeftHandSideExpression(lexer),
  );

  return Object.freeze({
    type: "AwaitExpression" as const,
    start,
    end: argument.end,
    argument,
  });
};

/**
 * Parse an assignment expression with full operator support.
 *
 * Pipeline: yield check -> await check -> unary -> binary (Pratt) ->
 * conditional -> assignment check.
 * If `allowIn` is false (for-loop init), the `in` operator is excluded
 * from binary precedence.
 *
 * @param lexer - The lexer instance.
 * @param allowIn - Whether the `in` operator is permitted. Defaults to true.
 * @returns The parsed Expression AST node.
 */
export const parseAssignmentExpression = (
  lexer: Lexer,
  allowIn: boolean = true,
): AST.Expression => {
  // Yield has the lowest precedence (lower than assignment)
  if (lexer.is(TokenType.Yield) && lexer.inGenerator) {
    return parseYieldExpression(lexer, allowIn);
  }

  // Parse unary (prefix operators + primary with member/call + postfix)
  // Await is handled at unary level (binds tighter than binary)
  const unary =
    lexer.is(TokenType.Await) && lexer.inAsync
      ? parseAwaitExpression(lexer)
      : parseUnaryExpression(lexer, () => parseLeftHandSideExpression(lexer));

  // Parse binary/logical with Pratt precedence
  const binary = parseBinaryExpression(lexer, unary, 1, allowIn);

  // TypeScript: handle `as Type` and `satisfies Type` postfix operations
  let expr = binary;
  if (tsContextFactory) {
    while (true) {
      if (lexer.is(TokenType.As)) {
        lexer.next(); // consume 'as'
        // Check for `as const`
        if (lexer.is(TokenType.Const)) {
          const constToken = lexer.next();
          expr = Object.freeze({
            type: "TSAsExpression" as const,
            start: expr.start,
            end: constToken.end,
            expression: expr,
            typeAnnotation: Object.freeze({
              type: "TSTypeReference" as const,
              start: constToken.start,
              end: constToken.end,
              typeName: Object.freeze({
                type: "Identifier" as const,
                start: constToken.start,
                end: constToken.end,
                name: "const",
              }),
              typeParameters: null,
            }),
          }) as unknown as AST.Expression;
        } else {
          const tsCtx = tsContextFactory();
          const typeNode = tsParseType(tsCtx);
          expr = Object.freeze({
            type: "TSAsExpression" as const,
            start: expr.start,
            end: typeNode.end,
            expression: expr,
            typeAnnotation: typeNode,
          }) as unknown as AST.Expression;
        }
        continue;
      }
      if (lexer.is(TokenType.Identifier) && lexer.token.value === "satisfies") {
        lexer.next(); // consume 'satisfies'
        const tsCtx = tsContextFactory();
        const typeNode = tsParseType(tsCtx);
        expr = Object.freeze({
          type: "TSSatisfiesExpression" as const,
          start: expr.start,
          end: typeNode.end,
          expression: expr,
          typeAnnotation: typeNode,
        }) as unknown as AST.Expression;
        continue;
      }
      break;
    }
  }

  // Parse conditional (ternary)
  const conditional = parseConditionalExpression(lexer, expr, () =>
    parseAssignmentExpression(lexer, allowIn),
  );

  // Check for assignment
  const assignment = parseAssignment(lexer, conditional, () =>
    parseAssignmentExpression(lexer, allowIn),
  );

  if (assignment !== null) {
    return assignment;
  }

  return conditional;
};

/**
 * Parse a primary expression (literals, identifiers, this, arrays,
 * objects, templates, parenthesized expressions).
 *
 * @param lexer - The lexer instance.
 * @returns The parsed Expression AST node.
 * @throws {SyntaxError} For unexpected tokens.
 */
export const parsePrimaryExpression = (lexer: Lexer): AST.Expression => {
  const token = lexer.token;

  switch (token.type) {
    case TokenType.NumericLiteral:
      return parseNumericLiteral(lexer);

    case TokenType.StringLiteral:
      return parseStringLiteral(lexer);

    case TokenType.True:
    case TokenType.False:
      return parseBooleanLiteral(lexer);

    case TokenType.Null:
      return parseNullLiteral(lexer);

    case TokenType.RegExpLiteral:
      return parseRegExpLiteral(lexer);

    case TokenType.BigIntLiteral:
      return parseBigIntLiteral(lexer);

    case TokenType.Identifier:
    // TS contextual keywords can be used as identifiers in expression position
    case TokenType.TSType:
    case TokenType.TSInterface:
    case TokenType.TSEnum:
    case TokenType.TSNamespace:
    case TokenType.TSModule:
    case TokenType.TSDeclare:
    case TokenType.TSReadonly:
    case TokenType.TSAbstract:
    case TokenType.TSKeyof:
    case TokenType.TSInfer:
    case TokenType.TSOut:
    case TokenType.Get:
    case TokenType.Set:
    case TokenType.From:
    case TokenType.As:
    case TokenType.Of:
      return parseIdentifierOrArrowOrAsync(lexer);

    case TokenType.Async:
      return parseAsyncExpression(lexer);

    case TokenType.Await:
      return parseAwaitAsIdentifier(lexer);

    case TokenType.Yield:
      return parseYieldAsIdentifier(lexer);

    case TokenType.This:
      return parseThisExpression(lexer);

    case TokenType.LeftBracket:
      return parseArrayExpression(lexer);

    case TokenType.LeftBrace:
      return parseObjectExpression(lexer);

    case TokenType.TemplateLiteral:
    case TokenType.TemplateNoSub:
      return parseTemplateLiteral(lexer);

    case TokenType.TemplateHead:
      return parseTemplateLiteral(lexer);

    case TokenType.LeftParen:
      return parseParenthesizedExpression(lexer);

    case TokenType.Function:
      return parseFunctionExpr(lexer, false);

    case TokenType.Class:
      return parseClassExpr(lexer);

    case TokenType.LessThan: {
      if (parseJSXFn !== null) {
        return parseJSXFn(lexer);
      }
      const ltName = tokenTypeName(token.type);
      throw new SyntaxError(
        `Unexpected token ${ltName} at position ${token.start}`,
      );
    }

    default: {
      const name = tokenTypeName(token.type);
      throw new SyntaxError(
        `Unexpected token ${name} at position ${token.start}`,
      );
    }
  }
};

/**
 * Parse a left-hand side expression.
 *
 * Handles new expressions, super, and extends primary expressions
 * with member access, call expressions, and optional chaining.
 *
 * @param lexer - The lexer instance.
 * @returns The parsed Expression AST node.
 */
const parseLeftHandSideExpression = (lexer: Lexer): AST.Expression => {
  // Handle 'new' expression
  if (lexer.is(TokenType.New)) {
    const newExpr = parseNewExpression(
      lexer,
      () => parsePrimaryExpression(lexer),
      () => parseAssignmentExpression(lexer),
    );
    // After new, continue with member/call chain
    return parseMemberCallExpression(
      lexer,
      newExpr,
      () => parseAssignmentExpression(lexer),
      tsContextFactory !== null,
    );
  }

  // Handle 'super' expression
  if (lexer.is(TokenType.Super)) {
    const superExpr = parseSuperExpression(lexer, () =>
      parseAssignmentExpression(lexer),
    );
    // After super.prop or super(), continue with member/call chain
    return parseMemberCallExpression(
      lexer,
      superExpr,
      () => parseAssignmentExpression(lexer),
      tsContextFactory !== null,
    );
  }

  // Handle 'import' for import() and import.meta
  if (lexer.is(TokenType.Import)) {
    const saved = lexer.saveState();
    const importStart = lexer.token.start;
    lexer.next();

    // import.meta
    if (lexer.is(TokenType.Dot)) {
      lexer.next();
      if (
        lexer.is(TokenType.Identifier) &&
        (lexer.token.value as string) === "meta"
      ) {
        const metaToken = lexer.next();
        const metaProp: AST.MetaProperty = Object.freeze({
          type: "MetaProperty" as const,
          start: importStart,
          end: metaToken.end,
          meta: Object.freeze({
            type: "Identifier" as const,
            start: importStart,
            end: importStart + 6,
            name: "import",
          }),
          property: Object.freeze({
            type: "Identifier" as const,
            start: metaToken.start,
            end: metaToken.end,
            name: "meta",
          }),
        });
        return parseMemberCallExpression(
          lexer,
          metaProp,
          () => parseAssignmentExpression(lexer),
          tsContextFactory !== null,
        );
      }
      // Not import.meta, restore
      lexer.restoreState(saved);
    }

    // import() dynamic import
    if (lexer.is(TokenType.LeftParen)) {
      lexer.next();
      const source = parseAssignmentExpression(lexer);
      const closeParen = lexer.expect(TokenType.RightParen);
      const importExpr: AST.ImportExpression = Object.freeze({
        type: "ImportExpression" as const,
        start: importStart,
        end: closeParen.end,
        source,
      });
      return parseMemberCallExpression(
        lexer,
        importExpr,
        () => parseAssignmentExpression(lexer),
        tsContextFactory !== null,
      );
    }

    // Not import() or import.meta, restore for statement-level import
    lexer.restoreState(saved);
  }

  // Parse primary expression and extend with member/call
  const primary = parsePrimaryExpression(lexer);
  return parseMemberCallExpression(
    lexer,
    primary,
    () => parseAssignmentExpression(lexer),
    tsContextFactory !== null,
  );
};

/**
 * Parse a numeric literal.
 *
 * @param lexer - The lexer instance.
 * @returns A Literal AST node.
 */
const parseNumericLiteral = (lexer: Lexer): AST.Literal => {
  const token = lexer.next();
  return Object.freeze({
    type: "Literal" as const,
    start: token.start,
    end: token.end,
    value: token.value as number,
    raw: token.raw,
  });
};

/**
 * Parse a string literal.
 *
 * @param lexer - The lexer instance.
 * @returns A Literal AST node.
 */
const parseStringLiteral = (lexer: Lexer): AST.Literal => {
  const token = lexer.next();
  return Object.freeze({
    type: "Literal" as const,
    start: token.start,
    end: token.end,
    value: token.value as string,
    raw: token.raw,
  });
};

/**
 * Parse a boolean literal (true or false).
 *
 * @param lexer - The lexer instance.
 * @returns A Literal AST node.
 */
const parseBooleanLiteral = (lexer: Lexer): AST.Literal => {
  const token = lexer.next();
  return Object.freeze({
    type: "Literal" as const,
    start: token.start,
    end: token.end,
    value: token.value as boolean,
    raw: token.raw,
  });
};

/**
 * Parse a null literal.
 *
 * @param lexer - The lexer instance.
 * @returns A Literal AST node.
 */
const parseNullLiteral = (lexer: Lexer): AST.Literal => {
  const token = lexer.next();
  return Object.freeze({
    type: "Literal" as const,
    start: token.start,
    end: token.end,
    value: null,
    raw: token.raw,
  });
};

/**
 * Parse a regular expression literal.
 *
 * @param lexer - The lexer instance.
 * @returns A Literal AST node with regex property.
 */
const parseRegExpLiteral = (lexer: Lexer): AST.Literal => {
  const token = lexer.next();
  const raw = token.raw;

  // Extract pattern and flags from raw: /pattern/flags
  const lastSlash = raw.lastIndexOf("/");
  const pattern = raw.slice(1, lastSlash);
  const flags = raw.slice(lastSlash + 1);

  return Object.freeze({
    type: "Literal" as const,
    start: token.start,
    end: token.end,
    value: token.value as RegExp,
    raw,
    regex: Object.freeze({ pattern, flags }),
  });
};

/**
 * Parse a BigInt literal.
 *
 * @param lexer - The lexer instance.
 * @returns A Literal AST node with bigint property.
 */
const parseBigIntLiteral = (lexer: Lexer): AST.Literal => {
  const token = lexer.next();
  const raw = token.raw;
  // BigInt raw ends with 'n', the bigint string is the raw without 'n'
  const bigintStr = raw.slice(0, raw.length - 1);

  return Object.freeze({
    type: "Literal" as const,
    start: token.start,
    end: token.end,
    value: token.value as bigint,
    raw,
    bigint: bigintStr,
  });
};

/**
 * Parse `await` as an identifier when not inside an async function.
 *
 * @param lexer - The lexer instance.
 * @returns An Identifier AST node.
 */
const parseAwaitAsIdentifier = (lexer: Lexer): AST.Identifier => {
  const consumed = lexer.next();
  return Object.freeze({
    type: "Identifier" as const,
    start: consumed.start,
    end: consumed.end,
    name: "await",
  });
};

/**
 * Parse `yield` as an identifier when not inside a generator function.
 *
 * @param lexer - The lexer instance.
 * @returns An Identifier AST node.
 */
const parseYieldAsIdentifier = (lexer: Lexer): AST.Identifier => {
  const consumed = lexer.next();
  return Object.freeze({
    type: "Identifier" as const,
    start: consumed.start,
    end: consumed.end,
    name: "yield",
  });
};

/**
 * Parse an identifier or arrow function (x => ...).
 *
 * Handles:
 * - Plain identifier reference
 * - Arrow function with single parameter: x => expr
 *
 * @param lexer - The lexer instance.
 * @returns An Identifier or ArrowFunctionExpression AST node.
 */
const parseIdentifierOrArrowOrAsync = (lexer: Lexer): AST.Expression => {
  const token = lexer.token;

  // Check for arrow function: x => ...
  if (isArrowAfterIdent(lexer)) {
    const start = token.start;
    const paramToken = lexer.next(); // consume identifier
    const param: AST.Identifier = Object.freeze({
      type: "Identifier" as const,
      start: paramToken.start,
      end: paramToken.end,
      name: paramToken.value as string,
    });
    const ctx = buildExprContext(lexer);
    return parseArrowFunction(ctx, [param], false, start);
  }

  // Plain identifier
  const consumed = lexer.next();
  return Object.freeze({
    type: "Identifier" as const,
    start: consumed.start,
    end: consumed.end,
    name: consumed.value as string,
  });
};

/**
 * Parse an async function expression or async arrow function.
 *
 * Handles:
 * - async function [name]() {}
 * - async () => ...
 * - async x => ...
 * - plain identifier 'async' when not followed by function/arrow
 *
 * The current token is TokenType.Async.
 *
 * @param lexer - The lexer instance.
 * @returns The parsed expression.
 */
const parseAsyncExpression = (lexer: Lexer): AST.Expression => {
  const start = lexer.token.start;
  const saved = lexer.saveState();

  // Consume 'async'
  lexer.next();

  // async function expression
  if (lexer.is(TokenType.Function)) {
    return parseFunctionExpr(lexer, true);
  }

  // async () => ... or async (params) => ...
  if (lexer.is(TokenType.LeftParen)) {
    if (isParenArrow(lexer)) {
      const ctx = buildExprContext(lexer);
      const params = parseParams(ctx);
      return parseArrowFunction(ctx, params, true, start);
    }
    // Not an arrow - restore and parse 'async' as identifier
    lexer.restoreState(saved);
    const consumed = lexer.next();
    return Object.freeze({
      type: "Identifier" as const,
      start: consumed.start,
      end: consumed.end,
      name: consumed.value as string,
    });
  }

  // async x => ...
  if (lexer.is(TokenType.Identifier) && isArrowAfterIdent(lexer)) {
    const paramToken = lexer.next();
    const param: AST.Identifier = Object.freeze({
      type: "Identifier" as const,
      start: paramToken.start,
      end: paramToken.end,
      name: paramToken.value as string,
    });
    const ctx = buildExprContext(lexer);
    return parseArrowFunction(ctx, [param], true, start);
  }

  // Just 'async' as a plain identifier
  lexer.restoreState(saved);
  const consumed = lexer.next();
  return Object.freeze({
    type: "Identifier" as const,
    start: consumed.start,
    end: consumed.end,
    name: consumed.value as string,
  });
};

/**
 * Parse a `this` expression.
 *
 * @param lexer - The lexer instance.
 * @returns A ThisExpression AST node.
 */
const parseThisExpression = (lexer: Lexer): AST.ThisExpression => {
  const token = lexer.next();
  return Object.freeze({
    type: "ThisExpression" as const,
    start: token.start,
    end: token.end,
  });
};

/**
 * Parse an array expression: [elem, elem, ...rest]
 * Supports holes (elision), spread elements.
 *
 * @param lexer - The lexer instance.
 * @returns An ArrayExpression AST node.
 * @throws {SyntaxError} For unterminated arrays.
 */
const parseArrayExpression = (lexer: Lexer): AST.ArrayExpression => {
  const startToken = lexer.next(); // consume [
  const start = startToken.start;
  const elements: Array<AST.Expression | AST.SpreadElement | null> = [];

  while (!lexer.is(TokenType.RightBracket)) {
    if (lexer.is(TokenType.EOF)) {
      throw new SyntaxError(
        `Unterminated array expression at position ${start}`,
      );
    }

    // Handle holes (elision): [,, a]
    if (lexer.is(TokenType.Comma)) {
      elements.push(null);
      lexer.next();
      continue;
    }

    // Handle spread element
    if (lexer.is(TokenType.Ellipsis)) {
      const spreadStart = lexer.token.start;
      lexer.next();
      const argument = parseAssignmentExpression(lexer);
      elements.push(
        Object.freeze({
          type: "SpreadElement" as const,
          start: spreadStart,
          end: argument.end,
          argument,
        }),
      );
    } else {
      const elem = parseAssignmentExpression(lexer);
      elements.push(elem);
    }

    // Consume trailing comma or expect closing bracket
    if (!lexer.is(TokenType.RightBracket)) {
      if (lexer.is(TokenType.Comma)) {
        lexer.next();
      } else {
        throw new SyntaxError(
          `Expected ',' or ']' in array expression at position ${lexer.token.start}`,
        );
      }
    }
  }

  const endToken = lexer.next(); // consume ]
  const end = endToken.end;

  return Object.freeze({
    type: "ArrayExpression" as const,
    start,
    end,
    elements: Object.freeze(elements),
  });
};

/**
 * Parse an object expression: { key: value, ...obj }
 * Supports shorthand, computed, methods, getters, setters, spread.
 *
 * @param lexer - The lexer instance.
 * @returns An ObjectExpression AST node.
 * @throws {SyntaxError} For unterminated objects.
 */
const parseObjectExpression = (lexer: Lexer): AST.ObjectExpression => {
  const startToken = lexer.next(); // consume {
  const start = startToken.start;
  const properties: Array<AST.Property | AST.SpreadElement> = [];

  while (!lexer.is(TokenType.RightBrace)) {
    if (lexer.is(TokenType.EOF)) {
      throw new SyntaxError(
        `Unterminated object expression at position ${start}`,
      );
    }

    // Spread property
    if (lexer.is(TokenType.Ellipsis)) {
      const spreadStart = lexer.token.start;
      lexer.next();
      const argument = parseAssignmentExpression(lexer);
      properties.push(
        Object.freeze({
          type: "SpreadElement" as const,
          start: spreadStart,
          end: argument.end,
          argument,
        }),
      );
    } else {
      const prop = parseObjectProperty(lexer);
      properties.push(prop);
    }

    // Consume trailing comma or expect closing brace
    if (!lexer.is(TokenType.RightBrace)) {
      if (lexer.is(TokenType.Comma)) {
        lexer.next();
      } else {
        throw new SyntaxError(
          `Expected ',' or '}' in object expression at position ${lexer.token.start}`,
        );
      }
    }
  }

  const endToken = lexer.next(); // consume }
  const end = endToken.end;

  return Object.freeze({
    type: "ObjectExpression" as const,
    start,
    end,
    properties: Object.freeze(properties),
  });
};

/**
 * Parse a single object property.
 * Handles: key: value, shorthand, computed, method, get/set.
 *
 * @param lexer - The lexer instance.
 * @returns A Property AST node.
 */
const parseObjectProperty = (lexer: Lexer): AST.Property => {
  const propStart = lexer.token.start;

  // Check for getter/setter: get name() {} or set name(v) {}
  if (
    (lexer.is(TokenType.Get) || lexer.is(TokenType.Set)) &&
    !isFollowedByColon(lexer)
  ) {
    const kindToken = lexer.next();
    const kind = kindToken.value as string as "get" | "set";

    // Check if this is actually a shorthand property or method named "get"/"set"
    // If followed by ( -> it's a method named "set" or "get", not a setter/getter
    if (lexer.is(TokenType.LeftParen)) {
      // Method shorthand: { set(value) {} } or { get() {} }
      const key: AST.Identifier = Object.freeze({
        type: "Identifier" as const,
        start: kindToken.start,
        end: kindToken.end,
        name: kind,
      });
      const methodStart = lexer.token.start;
      lexer.next(); // consume (
      while (!lexer.is(TokenType.RightParen) && !lexer.is(TokenType.EOF)) {
        lexer.next();
      }
      lexer.expect(TokenType.RightParen);
      const bodyStart = lexer.token.start;
      lexer.expect(TokenType.LeftBrace);
      let braceDepth = 1;
      while (braceDepth > 0 && !lexer.is(TokenType.EOF)) {
        if (lexer.is(TokenType.LeftBrace)) braceDepth++;
        else if (lexer.is(TokenType.RightBrace)) {
          braceDepth--;
          if (braceDepth === 0) break;
        }
        lexer.next();
      }
      const bodyEndToken = lexer.next();
      const bodyEnd = bodyEndToken.end;
      const body: AST.BlockStatement = Object.freeze({
        type: "BlockStatement" as const,
        start: bodyStart,
        end: bodyEnd,
        body: Object.freeze([]) as ReadonlyArray<AST.Statement>,
      });
      const value: AST.FunctionExpression = Object.freeze({
        type: "FunctionExpression" as const,
        start: methodStart,
        end: bodyEnd,
        id: null,
        params: Object.freeze([]) as ReadonlyArray<AST.Pattern>,
        body,
        generator: false,
        async: false,
      });
      return Object.freeze({
        type: "Property" as const,
        start: propStart,
        end: bodyEnd,
        key,
        value,
        kind: "init" as const,
        method: true,
        shorthand: false,
        computed: false,
      });
    }
    // If followed by comma, closing brace -> shorthand property
    if (lexer.is(TokenType.Comma) || lexer.is(TokenType.RightBrace)) {
      // Shorthand: { get } or { set }
      const key: AST.Identifier = Object.freeze({
        type: "Identifier" as const,
        start: kindToken.start,
        end: kindToken.end,
        name: kind,
      });
      return Object.freeze({
        type: "Property" as const,
        start: propStart,
        end: kindToken.end,
        key,
        value: key,
        kind: "init" as const,
        method: false,
        shorthand: true,
        computed: false,
      });
    }

    // It's a getter/setter method
    const { key, computed } = parsePropertyKey(lexer);
    // Parse method parameters and body
    const { params, body, bodyEnd } = parseMethodParamsAndBody(lexer);

    const value: AST.FunctionExpression = Object.freeze({
      type: "FunctionExpression" as const,
      start: body.start,
      end: bodyEnd,
      id: null,
      params: Object.freeze(params) as ReadonlyArray<AST.Pattern>,
      body,
      generator: false,
      async: false,
    });

    return Object.freeze({
      type: "Property" as const,
      start: propStart,
      end: bodyEnd,
      key,
      value,
      kind,
      method: false,
      shorthand: false,
      computed,
    });
  }

  // Handle async methods: async name() {} or async [expr]() {}
  let isAsync = false;
  if (lexer.is(TokenType.Async) && !isFollowedByColon(lexer)) {
    // Peek: if next token is an identifier, [, or * then this is async method
    const saved = lexer.token;
    const next = lexer.next();
    if (
      lexer.is(TokenType.Identifier) ||
      lexer.is(TokenType.LeftBracket) ||
      lexer.is(TokenType.Star) ||
      lexer.is(TokenType.StringLiteral) ||
      lexer.is(TokenType.NumericLiteral) ||
      lexer.is(TokenType.Get) ||
      lexer.is(TokenType.Set) ||
      lexer.is(TokenType.From) ||
      lexer.is(TokenType.As) ||
      lexer.is(TokenType.Of)
    ) {
      isAsync = true;
      // Continue — next call to parsePropertyKey will get the actual key
    } else {
      // Not an async method — "async" is the property key itself
      // Rewind: treat "async" as the key
      // We already consumed "async" and advanced — handle as key
      const asyncKey: AST.Identifier = Object.freeze({
        type: "Identifier" as const,
        start: saved.start,
        end: saved.end,
        name: "async",
      });
      if (lexer.is(TokenType.LeftParen)) {
        // Method named "async": { async() {} }
        // Fall through to method handling below by setting key/computed
      }
      // For other cases, let the existing logic handle it
    }
  }

  // Computed property: [expr]: value
  const { key, computed } = parsePropertyKey(lexer);

  // Method shorthand: name() {}
  if (lexer.is(TokenType.LeftParen)) {
    const methodStart = lexer.token.start;
    const prevAsync = lexer.inAsync;
    lexer.inAsync = isAsync;
    const { params, body, bodyEnd } = parseMethodParamsAndBody(lexer);
    lexer.inAsync = prevAsync;

    const value: AST.FunctionExpression = Object.freeze({
      type: "FunctionExpression" as const,
      start: methodStart,
      end: bodyEnd,
      id: null,
      params: Object.freeze(params) as ReadonlyArray<AST.Pattern>,
      body,
      generator: false,
      async: isAsync,
    });

    return Object.freeze({
      type: "Property" as const,
      start: propStart,
      end: bodyEnd,
      key,
      value,
      kind: "init" as const,
      method: true,
      shorthand: false,
      computed,
    });
  }

  // Regular property: key: value
  if (lexer.is(TokenType.Colon)) {
    lexer.next(); // consume :
    const value = parseAssignmentExpression(lexer);
    return Object.freeze({
      type: "Property" as const,
      start: propStart,
      end: value.end,
      key,
      value,
      kind: "init" as const,
      method: false,
      shorthand: false,
      computed,
    });
  }

  // Shorthand property: { name }
  // key must be an Identifier
  return Object.freeze({
    type: "Property" as const,
    start: propStart,
    end: key.end,
    key,
    value: key,
    kind: "init" as const,
    method: false,
    shorthand: true,
    computed: false,
  });
};

/**
 * Check if the current get/set token is followed by a colon
 * (meaning it's a property key, not a getter/setter keyword).
 *
 * Uses lexer save/restore for lookahead.
 *
 * @param lexer - The lexer instance.
 * @returns True if next non-trivial token after current is a colon.
 */
const isFollowedByColon = (lexer: Lexer): boolean => {
  const state = lexer.saveState();
  lexer.next(); // consume the get/set token
  const result = lexer.is(TokenType.Colon);
  lexer.restoreState(state);
  return result;
};

/**
 * Parse a property key (identifier, string, number, or computed [expr]).
 *
 * @param lexer - The lexer instance.
 * @returns The key Expression and whether it was computed.
 */
const parsePropertyKey = (
  lexer: Lexer,
): { readonly key: AST.Expression; readonly computed: boolean } => {
  // Computed property key: [expr]
  if (lexer.is(TokenType.LeftBracket)) {
    lexer.next(); // consume [
    const key = parseAssignmentExpression(lexer);
    if (lexer.is(TokenType.EOF)) {
      throw new SyntaxError(
        `Unterminated computed property key at position ${key.start}`,
      );
    }
    lexer.expect(TokenType.RightBracket);
    return { key, computed: true };
  }

  // String literal key
  if (lexer.is(TokenType.StringLiteral)) {
    const token = lexer.next();
    const key: AST.Literal = Object.freeze({
      type: "Literal" as const,
      start: token.start,
      end: token.end,
      value: token.value as string,
      raw: token.raw,
    });
    return { key, computed: false };
  }

  // Numeric literal key
  if (lexer.is(TokenType.NumericLiteral)) {
    const token = lexer.next();
    const key: AST.Literal = Object.freeze({
      type: "Literal" as const,
      start: token.start,
      end: token.end,
      value: token.value as number,
      raw: token.raw,
    });
    return { key, computed: false };
  }

  // Identifier key (includes contextual keywords used as property names)
  const token = lexer.next();
  const key: AST.Identifier = Object.freeze({
    type: "Identifier" as const,
    start: token.start,
    end: token.end,
    name: token.value as string,
  });
  return { key, computed: false };
};

/**
 * Parse a template literal (no-substitution or with expressions).
 *
 * Handles:
 * - TemplateNoSub: `text` (no expressions)
 * - TemplateHead + TemplateMiddle* + TemplateTail (with expressions)
 *
 * @param lexer - The lexer instance.
 * @returns A TemplateLiteral AST node.
 */
/**
 * Parse method parameters and body from a lexer.
 * Used by object literal method parsing where only the lexer is available.
 * Produces proper AST nodes for parameters (Identifier patterns) and
 * a BlockStatement body with correct start/end positions.
 */
const parseMethodParamsAndBody = (
  lexer: Lexer,
): {
  params: Array<AST.Pattern>;
  body: AST.BlockStatement;
  bodyEnd: number;
} => {
  lexer.expect(TokenType.LeftParen);

  // Parse parameters as identifier patterns
  const params: Array<AST.Pattern> = [];
  while (!lexer.is(TokenType.RightParen) && !lexer.is(TokenType.EOF)) {
    if (params.length > 0) {
      if (lexer.is(TokenType.Comma)) {
        lexer.next();
        if (lexer.is(TokenType.RightParen)) break; // trailing comma
      }
    }
    // Rest parameter
    if (lexer.is(TokenType.Ellipsis)) {
      const restStart = lexer.token.start;
      lexer.next();
      const argToken = lexer.token;
      lexer.next();
      // Skip optional type annotation
      if (lexer.is(TokenType.Colon)) {
        skipTypeAnnotation(lexer);
      }
      const argument: AST.Identifier = Object.freeze({
        type: "Identifier" as const,
        name: argToken.value as string,
        start: argToken.start,
        end: argToken.end,
      });
      params.push(
        Object.freeze({
          type: "RestElement" as const,
          argument,
          start: restStart,
          end: argument.end,
        }) as AST.Pattern,
      );
      continue;
    }
    // Regular parameter (possibly with default value)
    const paramToken = lexer.token;
    lexer.next();
    // Skip optional ? marker
    if (lexer.is(TokenType.QuestionMark)) lexer.next();
    // Skip optional type annotation (: Type)
    if (lexer.is(TokenType.Colon)) {
      skipTypeAnnotation(lexer);
    }
    const param: AST.Identifier = Object.freeze({
      type: "Identifier" as const,
      name: paramToken.value as string,
      start: paramToken.start,
      end: paramToken.end,
    });
    // Skip default value (= expr) — consume tokens until , or )
    if (lexer.is(TokenType.Equals)) {
      lexer.next();
      let depth = 0;
      while (!lexer.is(TokenType.EOF)) {
        if (lexer.is(TokenType.LeftParen)) depth++;
        else if (lexer.is(TokenType.RightParen)) {
          if (depth === 0) break;
          depth--;
        } else if (lexer.is(TokenType.Comma) && depth === 0) break;
        lexer.next();
      }
    }
    params.push(param);
  }
  lexer.expect(TokenType.RightParen);

  // Skip optional return type annotation
  if (lexer.is(TokenType.Colon)) {
    skipTypeAnnotation(lexer);
  }

  // Parse body as balanced-brace block
  const bodyStart = lexer.token.start;
  lexer.expect(TokenType.LeftBrace);
  let braceDepth = 1;
  while (braceDepth > 0 && !lexer.is(TokenType.EOF)) {
    if (lexer.is(TokenType.LeftBrace)) braceDepth++;
    else if (lexer.is(TokenType.RightBrace)) {
      braceDepth--;
      if (braceDepth === 0) break;
    }
    lexer.next();
  }
  const bodyEndToken = lexer.next(); // consume final }
  const bodyEnd = bodyEndToken.end;

  const body: AST.BlockStatement = Object.freeze({
    type: "BlockStatement" as const,
    start: bodyStart,
    end: bodyEnd,
    body: Object.freeze([]) as ReadonlyArray<AST.Statement>,
  });

  return { params, body, bodyEnd };
};

/**
 * Skip a type annotation starting from `:`.
 * Consumes balanced angle brackets, parens, and brackets until
 * reaching a terminator (`,`, `)`, `{`, `=`, `;`, or newline at depth 0).
 */
const skipTypeAnnotation = (lexer: Lexer): void => {
  if (!lexer.is(TokenType.Colon)) return;
  lexer.next(); // consume :
  let angleDepth = 0;
  let parenDepth = 0;
  while (!lexer.is(TokenType.EOF)) {
    if (lexer.is(TokenType.LessThan)) angleDepth++;
    else if (lexer.is(TokenType.GreaterThan)) {
      if (angleDepth > 0) angleDepth--;
      else break;
    } else if (lexer.is(TokenType.LeftParen)) parenDepth++;
    else if (lexer.is(TokenType.RightParen)) {
      if (parenDepth > 0) parenDepth--;
      else break;
    } else if (
      angleDepth === 0 &&
      parenDepth === 0 &&
      (lexer.is(TokenType.Comma) ||
        lexer.is(TokenType.LeftBrace) ||
        lexer.is(TokenType.Equals) ||
        lexer.is(TokenType.Semicolon))
    ) {
      break;
    }
    lexer.next();
  }
};

const parseTemplateLiteral = (lexer: Lexer): AST.TemplateLiteral => {
  const start = lexer.token.start;
  const quasis: Array<AST.TemplateElement> = [];
  const expressions: Array<AST.Expression> = [];

  if (
    lexer.is(TokenType.TemplateLiteral) ||
    lexer.is(TokenType.TemplateNoSub)
  ) {
    // No-substitution template: `text`
    const token = lexer.next();
    // raw is the full backtick-quoted string, extract inner text
    const raw = token.raw;
    const innerRaw = raw.slice(1, raw.length - 1); // remove backticks
    const cooked = token.value as string;

    const element: AST.TemplateElement = Object.freeze({
      type: "TemplateElement" as const,
      start: token.start,
      end: token.end,
      tail: true,
      value: Object.freeze({ raw: innerRaw, cooked }),
    });
    quasis.push(element);

    return Object.freeze({
      type: "TemplateLiteral" as const,
      start,
      end: token.end,
      quasis: Object.freeze(quasis),
      expressions: Object.freeze(expressions),
    });
  }

  // Template with substitutions: `head${expr}middle${expr}tail`
  // First token is TemplateHead
  const headToken = lexer.next();
  const headRaw = headToken.raw;
  // TemplateHead raw is like `text${  - extract text between ` and ${
  const headInner = headRaw.slice(1, headRaw.length - 2); // remove ` and ${
  const headCooked = headToken.value as string;

  quasis.push(
    Object.freeze({
      type: "TemplateElement" as const,
      start: headToken.start,
      end: headToken.end,
      tail: false,
      value: Object.freeze({ raw: headInner, cooked: headCooked }),
    }),
  );

  // Parse expression, then TemplateMiddle or TemplateTail
  while (true) {
    const expr = parseExpression(lexer);
    expressions.push(expr);

    // The lexer should now produce a TemplateMiddle or TemplateTail
    const templateToken = lexer.token;

    if (lexer.is(TokenType.TemplateTail)) {
      const tailToken = lexer.next();
      const tailRaw = tailToken.raw;
      // TemplateTail raw is like }text` - extract between } and `
      const tailInner = tailRaw.slice(1, tailRaw.length - 1);
      const tailCooked = tailToken.value as string;

      quasis.push(
        Object.freeze({
          type: "TemplateElement" as const,
          start: tailToken.start,
          end: tailToken.end,
          tail: true,
          value: Object.freeze({ raw: tailInner, cooked: tailCooked }),
        }),
      );
      break;
    } else if (lexer.is(TokenType.TemplateMiddle)) {
      const midToken = lexer.next();
      const midRaw = midToken.raw;
      // TemplateMiddle raw is like }text${ - extract between } and ${
      const midInner = midRaw.slice(1, midRaw.length - 2);
      const midCooked = midToken.value as string;

      quasis.push(
        Object.freeze({
          type: "TemplateElement" as const,
          start: midToken.start,
          end: midToken.end,
          tail: false,
          value: Object.freeze({ raw: midInner, cooked: midCooked }),
        }),
      );
    } else {
      throw new SyntaxError(
        `Expected template continuation at position ${templateToken.start}`,
      );
    }
  }

  const end = quasis[quasis.length - 1].end;

  return Object.freeze({
    type: "TemplateLiteral" as const,
    start,
    end,
    quasis: Object.freeze(quasis),
    expressions: Object.freeze(expressions),
  });
};

/**
 * Parse a tagged template expression: tag`template`
 * Called when an identifier or expression is followed by a template.
 *
 * @param lexer - The lexer instance.
 * @param tag - The tag expression.
 * @returns A TaggedTemplateExpression AST node.
 */
export const parseTaggedTemplate = (
  lexer: Lexer,
  tag: AST.Expression,
): AST.TaggedTemplateExpression => {
  const quasi = parseTemplateLiteral(lexer);
  return Object.freeze({
    type: "TaggedTemplateExpression" as const,
    start: tag.start,
    end: quasi.end,
    tag,
    quasi,
  });
};

/**
 * Check if the current '(' starts an arrow function parameter list.
 * Saves state, consumes '(', delegates to isArrowAfterParen, and restores.
 *
 * @param lexer - The lexer positioned at '('.
 * @returns True if this is an arrow function.
 */
const isParenArrow = (lexer: Lexer): boolean => {
  const saved = lexer.saveState();
  lexer.next(); // consume (
  const result = isArrowAfterParen(lexer);
  lexer.restoreState(saved);
  return result;
};

/**
 * Parse a parenthesized expression or arrow function: (expr) or (params) => body
 * Returns the inner expression directly (no wrapper node) for grouping,
 * or an ArrowFunctionExpression for arrow functions.
 *
 * @param lexer - The lexer instance.
 * @returns The inner Expression AST node or an ArrowFunctionExpression.
 * @throws {SyntaxError} For unterminated parenthesized expressions.
 */
const parseParenthesizedExpression = (lexer: Lexer): AST.Expression => {
  const start = lexer.token.start;

  // Check if this is an arrow function: (...) =>
  if (isParenArrow(lexer)) {
    // Parse as arrow function parameters
    const ctx = buildExprContext(lexer);
    const params = parseParams(ctx);
    return parseArrowFunction(ctx, params, false, start);
  }

  lexer.next(); // consume (

  if (lexer.is(TokenType.RightParen)) {
    // Empty parens not followed by => is an error
    throw new SyntaxError(`Unexpected ')' at position ${lexer.token.start}`);
  }

  if (lexer.is(TokenType.EOF)) {
    throw new SyntaxError(
      `Unterminated parenthesized expression at position ${start}`,
    );
  }

  const expr = parseExpression(lexer);

  if (lexer.is(TokenType.EOF)) {
    throw new SyntaxError(
      `Unterminated parenthesized expression at position ${start}`,
    );
  }

  lexer.expect(TokenType.RightParen);
  return expr;
};

/**
 * Parse a function expression by delegating to the function-class-expr module.
 *
 * @param lexer - The lexer instance.
 * @param isAsync - Whether this is an async function expression.
 * @returns A FunctionExpression AST node.
 */
const parseFunctionExpr = (
  lexer: Lexer,
  isAsync: boolean,
): AST.FunctionExpression => {
  const ctx = buildExprContext(lexer);
  return parseFunctionExpression(ctx, isAsync);
};

/**
 * Parse a class expression by delegating to the function-class-expr module.
 *
 * @param lexer - The lexer instance.
 * @returns A ClassExpression AST node.
 */
const parseClassExpr = (lexer: Lexer): AST.ClassExpression => {
  const ctx = buildExprContext(lexer);
  return parseClassExpression(ctx);
};

// Register left-hand side expression parser with the operators module to
// break the circular dependency. This includes member/call/new parsing.
setPrimaryExpressionParser(parseLeftHandSideExpression);
