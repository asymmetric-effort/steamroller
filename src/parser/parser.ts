/**
 * Core Parser class for the Steamroller JavaScript parser.
 *
 * Consumes a token stream from the Lexer and produces an ESTree-compatible
 * AST. Dispatches to specialized modules for declarations, statements,
 * and expressions.
 *
 * @module parser/parser
 */

import type * as AST from "../ast/types.js";
import type { Token } from "./token.js";
import { Lexer } from "./lexer.js";
import { TokenType } from "./token-types.js";
import {
  parseFunctionDeclaration,
  parseClassDeclaration,
  parseImportDeclaration,
  parseExportDeclaration,
} from "./declarations.js";
import type { ParserContext as DeclarationsContext } from "./declarations.js";
import { parseDecorators } from "./decorators.js";
import { parseBindingPattern as parseBindingPatternFromModule } from "./patterns.js";
import {
  parseExpression as parseExpressionModule,
  parseAssignmentExpression as parseAssignmentExpressionModule,
  setBlockStatementParser,
  setJSXParser,
  setTSContextFactory,
} from "./expressions.js";
import { parseJSXElementOrFragment } from "./jsx.js";
import type { JSXParserContext } from "./jsx.js";
import {
  parseBlockStatement as parseBlockStmt,
  parseEmptyStatement,
  parseDebuggerStatement,
  parseReturnStatement,
  parseThrowStatement,
  parseBreakStatement,
  parseContinueStatement,
  parseIfStatement,
  parseWhileStatement,
  parseDoWhileStatement,
  parseForStatement,
  parseSwitchStatement,
  parseTryStatement,
  parseWithStatement,
  parseLabeledStatement,
  parseVariableDeclaration,
  parseExpressionStatement,
} from "./statements.js";
import type { ParserContext as StatementsContext } from "./statements.js";
import {
  createParseError,
  skipToStatementBoundary,
  ErrorCollector,
} from "./diagnostics.js";
import type { ParseError } from "./diagnostics.js";
import { positionToLineColumn } from "./diagnostics.js";
import { generateCodeFrame } from "../utils/errors.js";
import type { SourceLocation, SourcePosition } from "../ast/types.js";
import {
  parseInterfaceDeclaration,
  parseTypeAliasDeclaration,
  parseEnumDeclaration,
  parseNamespaceDeclaration,
  parseDeclareStatement,
  isTypeAliasStart,
  isInterfaceStart,
} from "./typescript.js";
import type { TSParserContext } from "./typescript.js";

/**
 * Options for the parser.
 */
export interface ParseOptions {
  /** Whether to parse as module or script. Defaults to 'module'. */
  readonly sourceType?: "module" | "script";
  /** Whether to allow a hashbang (#!) at the start of the source. */
  readonly allowHashBang?: boolean;
  /** The ECMAScript version to target. Defaults to 2024. */
  readonly ecmaVersion?: number;
  /** Whether to enable JSX syntax parsing. Defaults to false. */
  readonly jsx?: boolean;
  /** Whether to enable TypeScript syntax parsing. Defaults to false. */
  readonly typescript?: boolean;
  /** Whether to collect errors instead of throwing. Defaults to false. */
  readonly recoverable?: boolean;
  /** Source filename, attached to parse errors and AST loc.source. */
  readonly filename?: string;
}

/**
 * Result of a recoverable parse operation.
 */
export interface RecoverableParseResult {
  readonly program: AST.Program;
  readonly errors: ReadonlyArray<ParseError>;
}

/**
 * The core Parser class that transforms source text into an AST.
 *
 * Internal state fields are mutable (documented exception for parser
 * state machine pattern).
 */
export class Parser implements DeclarationsContext, StatementsContext {
  /** The lexer producing the token stream. */
  lexer: Lexer;
  /** Whether parsing as module or script. */
  sourceType: "module" | "script";
  /** Whether `in` operator is allowed in expressions (false in for-loop headers). */
  allowIn: boolean;
  /** Whether JSX parsing is enabled. */
  readonly jsxEnabled: boolean;
  /** Whether TypeScript parsing is enabled. */
  readonly typescriptEnabled: boolean;
  /** Whether recoverable mode is active. */
  readonly recoverable: boolean;
  /** The original source text for error diagnostics. */
  readonly source: string;
  /** Collected errors in recoverable mode. */
  readonly errorCollector: ErrorCollector;

  /**
   * Create a new Parser for the given source text.
   *
   * @param source - The source text to parse.
   * @param options - Optional parse configuration.
   */
  constructor(source: string, options?: ParseOptions) {
    const sourceType = options?.sourceType ?? "module";
    const allowHashBang = options?.allowHashBang ?? false;
    const isStrict = sourceType === "module";

    this.sourceType = sourceType;
    this.source = source;
    this.typescriptEnabled = options?.typescript ?? false;
    this.jsxEnabled = options?.jsx ?? false;
    this.lexer = new Lexer(
      source,
      isStrict,
      allowHashBang,
      this.typescriptEnabled,
    );
    this.allowIn = true;
    this.recoverable = options?.recoverable ?? false;
    this.errorCollector = new ErrorCollector();

    // Register block statement parser for function/class expression bodies.
    // The lexer parameter is ignored since this parser instance owns the lexer.
    setBlockStatementParser((_lex: Lexer) => this.parseBlockStatement());

    // Register JSX parser when enabled
    if (this.jsxEnabled) {
      setJSXParser((_lex: Lexer) => {
        const jsxCtx: JSXParserContext = {
          lexer: this.lexer,
          parseAssignmentExpression: () => this.parseAssignmentExpression(),
        };
        return parseJSXElementOrFragment(jsxCtx) as unknown as AST.Expression;
      });
    } else {
      setJSXParser(null);
    }

    // Register TypeScript context factory when enabled
    if (this.typescriptEnabled) {
      setTSContextFactory(() => this.buildTSContext());
    } else {
      setTSContextFactory(null);
    }
  }

  /**
   * Get the current token from the lexer.
   */
  get token(): Token {
    return this.lexer.token;
  }

  /**
   * Whether a line terminator preceded the current token.
   */
  get hadLineTerminatorBefore(): boolean {
    return this.lexer.hadLineTerminatorBefore;
  }

  /**
   * Advance to the next token and return the previous one.
   */
  next(): Token {
    return this.lexer.next();
  }

  /**
   * Expect and consume a specific token type.
   *
   * @param type - The expected token type.
   * @returns The consumed token.
   */
  expect(type: number): Token {
    return this.lexer.expect(type);
  }

  /**
   * Check if the current token is a specific type.
   *
   * @param type - The token type to check.
   * @returns True if the current token matches.
   */
  is(type: number): boolean {
    return this.lexer.is(type);
  }

  /**
   * Consume a token if it matches the type.
   *
   * @param type - The token type to try to consume.
   * @returns True if the token was consumed.
   */
  eat(type: number): boolean {
    return this.lexer.eat(type);
  }

  /**
   * Parse the complete program.
   *
   * Iteratively parses statements and declarations until EOF is reached,
   * producing a Program AST node. In recoverable mode, catches parse errors
   * and skips to the next statement boundary.
   *
   * @returns The root Program AST node.
   */
  parseProgram(): AST.Program {
    const start = this.lexer.token.start;
    const body: Array<AST.Statement | AST.ModuleDeclaration> = [];

    // Parse statements/declarations until EOF
    while (!this.lexer.is(TokenType.EOF)) {
      if (this.recoverable) {
        try {
          const stmt = this.parseStatement();
          body.push(stmt);
        } catch (err: unknown) {
          if (err instanceof SyntaxError) {
            this.errorCollector.addError(
              err.message,
              this.lexer.token.start,
              this.source,
            );
            skipToStatementBoundary(this.lexer);
          } else {
            throw err;
          }
        }
      } else {
        const stmt = this.parseStatement();
        body.push(stmt);
      }
    }

    const end = this.lexer.token.end;

    return Object.freeze({
      type: "Program" as const,
      start,
      end,
      body: Object.freeze(body),
      sourceType: this.sourceType,
    });
  }

  /**
   * Parse a single statement or module declaration.
   *
   * Delegates to specialized parsers for declarations (function, class,
   * import, export) and all statement types (if, for, while, switch,
   * try, etc.). Falls back to expression statement for unrecognized tokens.
   *
   * @returns The parsed statement or module declaration AST node.
   */
  parseStatement(): AST.Statement | AST.ModuleDeclaration {
    const token = this.lexer.token;

    switch (token.type) {
      // Empty statement
      case TokenType.Semicolon:
        return parseEmptyStatement(this);

      // Block statement
      case TokenType.LeftBrace:
        return parseBlockStmt(this);

      // Function declaration
      case TokenType.Function:
        return parseFunctionDeclaration(this, false);

      // Async function declaration
      case TokenType.Async: {
        const saved = this.lexer.saveState();
        this.lexer.next();
        if (this.lexer.is(TokenType.Function)) {
          return parseFunctionDeclaration(this, true);
        }
        this.lexer.restoreState(saved);
        // Falls through to expression statement
        return parseExpressionStatement(this);
      }

      // Class declaration
      case TokenType.Class:
        return parseClassDeclaration(this);

      // Import declaration (module only) or import() / import.meta expression
      case TokenType.Import: {
        const savedImport = this.lexer.saveState();
        this.lexer.next();
        if (
          this.lexer.is(TokenType.LeftParen) ||
          this.lexer.is(TokenType.Dot)
        ) {
          // import() or import.meta - treat as expression statement
          this.lexer.restoreState(savedImport);
          return parseExpressionStatement(this);
        }
        this.lexer.restoreState(savedImport);
        return parseImportDeclaration(this);
      }

      // Export declaration (module only)
      case TokenType.Export:
        return parseExportDeclaration(this);

      // Control flow statements
      case TokenType.If:
        return parseIfStatement(this);

      case TokenType.While:
        return parseWhileStatement(this);

      case TokenType.Do:
        return parseDoWhileStatement(this);

      case TokenType.For:
        return parseForStatement(this);

      case TokenType.Switch:
        return parseSwitchStatement(this);

      case TokenType.Try:
        return parseTryStatement(this);

      case TokenType.With:
        return parseWithStatement(this);

      // Jump statements
      case TokenType.Return:
        return parseReturnStatement(this);

      case TokenType.Throw:
        return parseThrowStatement(this);

      case TokenType.Break:
        return parseBreakStatement(this);

      case TokenType.Continue:
        return parseContinueStatement(this);

      case TokenType.Debugger:
        return parseDebuggerStatement(this);

      // Decorator: @expr class ...  or  @expr export class ...
      case TokenType.At: {
        const decorators = parseDecorators(this.lexer, () =>
          this.parseDecoratorArgs(),
        );
        if (this.lexer.is(TokenType.Class)) {
          return parseClassDeclaration(this, decorators);
        }
        if (this.lexer.is(TokenType.Export)) {
          return parseExportDeclaration(this, decorators);
        }
        throw new SyntaxError(
          `Decorators must precede a class declaration or export at position ${this.lexer.token.start}`,
        );
      }

      // Variable declarations
      case TokenType.Var:
      case TokenType.Let:
      case TokenType.Const:
        if (this.typescriptEnabled && this.lexer.is(TokenType.Const)) {
          // Check for 'const enum'
          const constStart = this.lexer.token.start;
          const constSaved = this.lexer.saveState();
          this.lexer.next(); // consume 'const'
          if (this.lexer.is(TokenType.TSEnum)) {
            return parseEnumDeclaration(
              this.buildTSContext(),
              true,
              false,
              constStart,
            ) as unknown as AST.Statement;
          }
          this.lexer.restoreState(constSaved);
        }
        return parseVariableDeclaration(this);

      // TypeScript statement keywords (only produced in TS mode)
      case TokenType.TSType:
        if (isTypeAliasStart(this.lexer)) {
          return parseTypeAliasDeclaration(
            this.buildTSContext(),
          ) as unknown as AST.Statement;
        }
        return parseExpressionStatement(this);

      case TokenType.TSInterface:
        if (isInterfaceStart(this.lexer)) {
          return parseInterfaceDeclaration(
            this.buildTSContext(),
          ) as unknown as AST.Statement;
        }
        return parseExpressionStatement(this);

      case TokenType.TSEnum:
        return parseEnumDeclaration(
          this.buildTSContext(),
        ) as unknown as AST.Statement;

      case TokenType.TSNamespace:
      case TokenType.TSModule:
        return parseNamespaceDeclaration(
          this.buildTSContext(),
        ) as unknown as AST.Statement;

      case TokenType.TSDeclare:
        return parseDeclareStatement(
          this.buildTSContext(),
        ) as unknown as AST.Statement;

      case TokenType.TSAbstract: {
        const saved = this.lexer.saveState();
        this.lexer.next(); // consume 'abstract'
        if (this.lexer.is(TokenType.Class)) {
          return parseClassDeclaration(this);
        }
        this.lexer.restoreState(saved);
        return parseExpressionStatement(this);
      }

      // Labeled statement check (identifier followed by colon)
      case TokenType.Identifier: {
        const saved = this.lexer.saveState();
        const identToken = this.lexer.next();
        if (this.lexer.is(TokenType.Colon)) {
          return parseLabeledStatement(this, identToken);
        }
        this.lexer.restoreState(saved);
        return parseExpressionStatement(this);
      }

      // Default: expression statement
      default:
        return parseExpressionStatement(this);
    }
  }

  /**
   * Parse a block statement: { ... }
   *
   * @returns The BlockStatement AST node.
   */
  parseBlockStatement(): AST.BlockStatement {
    return parseBlockStmt(this);
  }

  /**
   * Parse an expression.
   *
   * Delegates to the expressions module for full expression parsing
   * including sequence expressions (comma-separated).
   *
   * @returns The Expression AST node.
   */
  parseExpression(): AST.Expression {
    return parseExpressionModule(this.lexer, this.allowIn);
  }

  /**
   * Parse an assignment expression (single, no comma).
   *
   * @returns The Expression AST node.
   */
  parseAssignmentExpression(): AST.Expression {
    return parseAssignmentExpressionModule(this.lexer, this.allowIn);
  }

  /**
   * Parse a binding pattern for destructuring.
   *
   * Handles identifiers, array patterns, and object patterns
   * with full support for nesting, defaults, and rest elements.
   *
   * @returns The Pattern AST node.
   */
  parseBindingPattern(): AST.Pattern {
    return parseBindingPatternFromModule(this.lexer, () =>
      parseAssignmentExpressionModule(this.lexer, this.allowIn),
    );
  }

  /**
   * Check if the current token is an Identifier with a specific value.
   */
  isIdentValue(value: string): boolean {
    return (
      this.lexer.is(TokenType.Identifier) && this.lexer.token.value === value
    );
  }

  // TypeScript statement dispatch is handled directly in parseStatement's switch
  // via dedicated token types (TSType, TSInterface, TSEnum, etc.)

  /**
   * Build a TypeScript parser context from this Parser instance.
   *
   * @returns A TSParserContext for TypeScript-specific parsing.
   */
  buildTSContext(): TSParserContext {
    return {
      lexer: this.lexer,
      parseExpression: () => this.parseExpression(),
      parseAssignmentExpression: () => this.parseAssignmentExpression(),
      parseStatement: () => this.parseStatement(),
      parseBlockStatement: () => this.parseBlockStatement(),
      parseBindingPattern: () => this.parseBindingPattern(),
    };
  }

  /**
   * Parse decorator call expression arguments.
   *
   * Used as a callback for parseDecorators to handle argument lists
   * inside decorator call expressions like @dec(arg1, arg2).
   *
   * @returns Array of Expression or SpreadElement nodes.
   */
  parseDecoratorArgs(): ReadonlyArray<AST.Expression | AST.SpreadElement> {
    const args: Array<AST.Expression | AST.SpreadElement> = [];

    while (
      !this.lexer.is(TokenType.RightParen) &&
      !this.lexer.is(TokenType.EOF)
    ) {
      if (args.length > 0) {
        this.lexer.expect(TokenType.Comma);
      }

      if (this.lexer.is(TokenType.Ellipsis)) {
        const spreadStart = this.lexer.token.start;
        this.lexer.next();
        const argument = this.parseAssignmentExpression();
        args.push(
          Object.freeze({
            type: "SpreadElement" as const,
            argument,
            start: spreadStart,
            end: argument.end,
          }),
        );
      } else {
        args.push(this.parseAssignmentExpression());
      }
    }

    return Object.freeze(args);
  }
}

/**
 * Parse source text into an AST Program node.
 *
 * This is the primary public API for parsing JavaScript source code.
 *
 * @param source - The source text to parse.
 * @param options - Optional parse configuration.
 * @returns The root Program AST node.
 */
/**
 * Build a table of line start offsets for efficient byte-to-line:column lookups.
 * lineStarts[i] is the byte offset where line (i+1) begins. Line 1 starts at 0.
 */
const buildLineTable = (source: string): ReadonlyArray<number> => {
  const starts: number[] = [0]; // line 1 starts at offset 0
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10) {
      // \n
      starts.push(i + 1);
    }
  }
  return starts;
};

/**
 * Convert a byte offset to a SourcePosition using binary search on the line table.
 */
const offsetToPosition = (
  offset: number,
  lineStarts: ReadonlyArray<number>,
): SourcePosition => {
  // Binary search for the line containing this offset
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (lineStarts[mid] <= offset) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return { line: lo + 1, column: offset - lineStarts[lo] };
};

/**
 * Walk an AST tree and attach `loc` (SourceLocation) to every node.
 * Creates new frozen objects with loc added, preserving immutability.
 * The source filename is set via the `source` field of SourceLocation.
 */
const attachLoc = (
  node: Record<string, unknown>,
  lineStarts: ReadonlyArray<number>,
  sourceFile: string | null,
): Record<string, unknown> => {
  const nodeStart = node.start as number;
  const nodeEnd = node.end as number;

  const loc: SourceLocation = {
    start: offsetToPosition(nodeStart, lineStarts),
    end: offsetToPosition(nodeEnd, lineStarts),
    ...(sourceFile !== null ? { source: sourceFile } : {}),
  };

  // Process children: recurse into objects with type+start and arrays.
  // Track already-processed children to preserve referential equality
  // (e.g., shorthand property {x} where key === value).
  const result: Record<string, unknown> = { ...node, loc };
  const processed = new Map<unknown, unknown>();

  for (const key of Object.keys(node)) {
    if (key === "loc" || key === "start" || key === "end" || key === "type") {
      continue;
    }
    const value = node[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as Record<string, unknown>;
      if (typeof child.type === "string" && typeof child.start === "number") {
        if (processed.has(child)) {
          result[key] = processed.get(child);
        } else {
          const attached = attachLoc(child, lineStarts, sourceFile);
          processed.set(child, attached);
          result[key] = attached;
        }
      }
    }
    if (Array.isArray(value)) {
      let hasASTNode = false;
      for (let i = 0; i < value.length; i++) {
        if (
          value[i] &&
          typeof value[i] === "object" &&
          typeof value[i].type === "string" &&
          typeof value[i].start === "number"
        ) {
          hasASTNode = true;
          break;
        }
      }
      if (hasASTNode) {
        result[key] = Object.freeze(
          value.map((item: unknown) => {
            if (
              item &&
              typeof item === "object" &&
              typeof (item as Record<string, unknown>).type === "string" &&
              typeof (item as Record<string, unknown>).start === "number"
            ) {
              const child = item as Record<string, unknown>;
              if (processed.has(child)) {
                return processed.get(child);
              }
              const attached = attachLoc(child, lineStarts, sourceFile);
              processed.set(child, attached);
              return attached;
            }
            return item;
          }),
        );
      }
    }
  }

  return Object.freeze(result);
};

export const parse = (source: string, options?: ParseOptions): AST.Program => {
  const parser = new Parser(source, options);
  const filename = options?.filename ?? null;
  try {
    const program = parser.parseProgram();

    // Attach loc (line/column) to every AST node
    const lineStarts = buildLineTable(source);
    return attachLoc(
      program as unknown as Record<string, unknown>,
      lineStarts,
      filename,
    ) as unknown as AST.Program;
  } catch (e) {
    if (e instanceof SyntaxError && !(e as any).loc) {
      // Augment plain SyntaxErrors with structured loc/pos/frame/file
      const posMatch = e.message.match(/position (\d+)/);
      if (posMatch) {
        const pos = parseInt(posMatch[1], 10);
        const loc = positionToLineColumn(source, pos);
        const frame = generateCodeFrame(source, loc.line, loc.column);
        Object.defineProperty(e, "pos", {
          value: pos,
          enumerable: true,
        });
        Object.defineProperty(e, "loc", {
          value: loc,
          enumerable: true,
        });
        Object.defineProperty(e, "frame", {
          value: frame,
          enumerable: true,
        });
        if (filename !== null) {
          Object.defineProperty(e, "file", {
            value: filename,
            enumerable: true,
          });
        }
      }
    }
    throw e;
  }
};

/**
 * Parse source text in recoverable mode, collecting errors.
 *
 * Returns a partial AST alongside all collected parse errors.
 * Non-recoverable errors (e.g., non-SyntaxError) will still throw.
 *
 * @param source - The source text to parse.
 * @param options - Optional parse configuration (recoverable is forced true).
 * @returns A result containing the partial program and array of errors.
 */
export const parseRecoverable = (
  source: string,
  options?: ParseOptions,
): RecoverableParseResult => {
  const parser = new Parser(source, { ...options, recoverable: true });
  const program = parser.parseProgram();
  return { program, errors: Object.freeze([...parser.errorCollector.errors]) };
};
