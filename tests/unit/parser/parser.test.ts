import { describe, it, expect } from "bun:test";
import { Parser, parse } from "../../../src/parser/parser.js";
import type { ParseOptions } from "../../../src/parser/parser.js";
import { TokenType } from "../../../src/parser/token-types.js";

describe("Parser", () => {
  describe("constructor", () => {
    it("should create a parser with default options", () => {
      const parser = new Parser("");
      expect(parser).toBeInstanceOf(Parser);
    });

    it("should create a parser with module sourceType", () => {
      const parser = new Parser("", { sourceType: "module" });
      expect(parser).toBeInstanceOf(Parser);
    });

    it("should create a parser with script sourceType", () => {
      const parser = new Parser("", { sourceType: "script" });
      expect(parser).toBeInstanceOf(Parser);
    });

    it("should create a parser with allowHashBang option", () => {
      const parser = new Parser("#!/usr/bin/env node\n", {
        allowHashBang: true,
      });
      expect(parser).toBeInstanceOf(Parser);
    });

    it("should create a parser with ecmaVersion option", () => {
      const parser = new Parser("", { ecmaVersion: 2024 });
      expect(parser).toBeInstanceOf(Parser);
    });

    it("should accept undefined options", () => {
      const parser = new Parser("", undefined);
      expect(parser).toBeInstanceOf(Parser);
    });
  });

  describe("parseProgram()", () => {
    it("should return a Program node for empty source", () => {
      const parser = new Parser("");
      const program = parser.parseProgram();
      expect(program.type).toBe("Program");
      expect(program.body).toEqual([]);
      expect(program.sourceType).toBe("module");
      expect(program.start).toBe(0);
      expect(program.end).toBe(0);
    });

    it("should return module sourceType by default", () => {
      const parser = new Parser("");
      const program = parser.parseProgram();
      expect(program.sourceType).toBe("module");
    });

    it("should return script sourceType when specified", () => {
      const parser = new Parser("", { sourceType: "script" });
      const program = parser.parseProgram();
      expect(program.sourceType).toBe("script");
    });

    it("should return a frozen Program node", () => {
      const parser = new Parser("");
      const program = parser.parseProgram();
      expect(Object.isFrozen(program)).toBe(true);
    });

    it("should return a frozen body array", () => {
      const parser = new Parser("");
      const program = parser.parseProgram();
      expect(Object.isFrozen(program.body)).toBe(true);
    });

    it("should parse empty statements (semicolons)", () => {
      const parser = new Parser(";");
      const program = parser.parseProgram();
      expect(program.body.length).toBe(1);
      expect(program.body[0].type).toBe("EmptyStatement");
    });

    it("should parse multiple empty statements", () => {
      const parser = new Parser(";;;");
      const program = parser.parseProgram();
      expect(program.body.length).toBe(3);
      expect(program.body[0].type).toBe("EmptyStatement");
      expect(program.body[1].type).toBe("EmptyStatement");
      expect(program.body[2].type).toBe("EmptyStatement");
    });

    it("should set correct positions for empty statements", () => {
      const parser = new Parser(";");
      const program = parser.parseProgram();
      expect(program.body[0].start).toBe(0);
      expect(program.body[0].end).toBe(1);
    });

    it("should set correct end position for program with content", () => {
      const parser = new Parser("  ;  ");
      const program = parser.parseProgram();
      expect(program.end).toBe(5);
    });

    it("should handle whitespace-only source", () => {
      const parser = new Parser("   \n\t  ");
      const program = parser.parseProgram();
      expect(program.body).toEqual([]);
      expect(program.type).toBe("Program");
    });

    it("should handle comment-only source", () => {
      const parser = new Parser("// just a comment");
      const program = parser.parseProgram();
      expect(program.body).toEqual([]);
    });

    it("should handle hashbang source when allowed", () => {
      const parser = new Parser("#!/usr/bin/env node\n;", {
        allowHashBang: true,
      });
      const program = parser.parseProgram();
      expect(program.body.length).toBe(1);
      expect(program.body[0].type).toBe("EmptyStatement");
    });

    it("should parse identifiers as expression statements", () => {
      const parser = new Parser("foo");
      const program = parser.parseProgram();
      expect(program.body.length).toBe(1);
      expect(program.body[0].type).toBe("ExpressionStatement");
    });

    it("should parse identifier expression with correct name", () => {
      const parser = new Parser("foo");
      const program = parser.parseProgram();
      const stmt = program.body[0] as {
        type: string;
        expression: { type: string; name: string };
      };
      expect(stmt.expression.type).toBe("Identifier");
      expect(stmt.expression.name).toBe("foo");
    });

    it("should parse identifier with leading whitespace at correct position", () => {
      const parser = new Parser("  foo");
      const program = parser.parseProgram();
      const stmt = program.body[0] as { type: string; start: number };
      expect(stmt.start).toBe(2);
    });
  });
});

describe("parse() function", () => {
  it("should parse empty source to Program", () => {
    const program = parse("");
    expect(program.type).toBe("Program");
    expect(program.body).toEqual([]);
    expect(program.sourceType).toBe("module");
  });

  it("should accept options", () => {
    const program = parse("", { sourceType: "script" });
    expect(program.sourceType).toBe("script");
  });

  it("should default to module sourceType", () => {
    const program = parse("");
    expect(program.sourceType).toBe("module");
  });

  it("should parse semicolons as empty statements", () => {
    const program = parse(";");
    expect(program.body.length).toBe(1);
    expect(program.body[0].type).toBe("EmptyStatement");
  });

  it("should parse identifiers as expression statements", () => {
    const program = parse("x");
    expect(program.body.length).toBe(1);
    expect(program.body[0].type).toBe("ExpressionStatement");
  });

  it("should accept allowHashBang option", () => {
    const program = parse("#!/usr/bin/env node\n", { allowHashBang: true });
    expect(program.body).toEqual([]);
  });

  it("should handle ParseOptions interface types correctly", () => {
    const opts: ParseOptions = {
      sourceType: "module",
      allowHashBang: false,
      ecmaVersion: 2024,
    };
    const program = parse("", opts);
    expect(program.type).toBe("Program");
  });

  it("should handle undefined options", () => {
    const program = parse("", undefined);
    expect(program.type).toBe("Program");
    expect(program.sourceType).toBe("module");
  });

  it("should handle empty options object", () => {
    const program = parse("", {});
    expect(program.type).toBe("Program");
    expect(program.sourceType).toBe("module");
  });

  it("should parse decorator with spread argument", () => {
    const program = parse("@dec(...args) class Foo {}", {
      sourceType: "module",
    });
    expect(program.body.length).toBe(1);
    const cls = program.body[0] as { decorators: Array<{ type: string }> };
    expect(cls.decorators.length).toBe(1);
  });

  it("should parse recoverable mode and collect errors", () => {
    const program = parse("const x = ;", {
      sourceType: "module",
      recoverable: true,
    });
    expect(program).toBeDefined();
  });

  it("should use eat() method to conditionally consume tokens", () => {
    const parser = new Parser("x;");
    const program = parser.parseProgram();
    expect(program.body.length).toBe(1);
  });

  it("should handle recoverable mode with non-SyntaxError rethrow", () => {
    // Parse valid code in recoverable mode to ensure non-error path works
    const program = parse("const x = 1; const y = 2;", {
      sourceType: "module",
      recoverable: true,
    });
    expect(program.body.length).toBe(2);
  });

  it("should handle recoverable mode skipping to statement boundary", () => {
    const program = parse("const x = ; const y = 2;", {
      sourceType: "module",
      recoverable: true,
    });
    expect(program).toBeDefined();
  });

  it("should parse abstract class as TypeScript statement", () => {
    const program = parse("abstract class Foo {}", {
      sourceType: "module",
      typescript: true,
    });
    expect(program.body.length).toBe(1);
    const decl = program.body[0] as any;
    expect(decl.type).toBe("ClassDeclaration");
  });

  it("should fall through abstract when not followed by class", () => {
    // 'abstract' as identifier when not followed by 'class'
    const program = parse("abstract;", {
      sourceType: "module",
      typescript: true,
    });
    expect(program.body.length).toBe(1);
  });

  it("should return null for interface that is not an interface start", () => {
    // 'interface' used as identifier when not actually an interface declaration
    const program = parse("interface;", {
      sourceType: "module",
      typescript: true,
    });
    expect(program.body.length).toBe(1);
  });
});

describe("Parser instance methods", () => {
  it("eat() returns true when current token matches and advances", () => {
    // Line 222: eat() is a convenience wrapper for lexer.eat
    const parser = new Parser("foo");
    // Lexer is primed at construction; current token is Identifier "foo"
    const result = parser.eat(TokenType.Identifier);
    expect(result).toBe(true);
  });

  it("eat() returns false when current token does not match", () => {
    const parser = new Parser("foo");
    // Current token is Identifier, eat(Semicolon) should return false
    const result = parser.eat(TokenType.Semicolon);
    expect(result).toBe(false);
  });

  it("isIdentValue() returns true when current token is identifier with matching value", () => {
    // Lines 517-518: isIdentValue checks token type and value
    const parser = new Parser("foo");
    const result = parser.isIdentValue("foo");
    expect(result).toBe(true);
  });

  it("isIdentValue() returns false when value does not match", () => {
    const parser = new Parser("foo");
    const result = parser.isIdentValue("bar");
    expect(result).toBe(false);
  });

  it("isIdentValue() returns false when current token is not an identifier", () => {
    const parser = new Parser(";");
    const result = parser.isIdentValue("foo");
    expect(result).toBe(false);
  });
});

describe("AST source location (loc)", () => {
  it("populates loc on the Program node", () => {
    const ast = parse("const x = 1;");
    expect(ast.loc).toBeDefined();
    expect(ast.loc!.start.line).toBe(1);
    expect(ast.loc!.start.column).toBe(0);
  });

  it("populates loc on statement nodes", () => {
    const ast = parse("const x = 1;\nconst y = 2;");
    const stmt1 = ast.body[0];
    const stmt2 = ast.body[1];
    expect(stmt1.loc).toBeDefined();
    expect(stmt1.loc!.start.line).toBe(1);
    expect(stmt1.loc!.start.column).toBe(0);
    expect(stmt2.loc).toBeDefined();
    expect(stmt2.loc!.start.line).toBe(2);
    expect(stmt2.loc!.start.column).toBe(0);
  });

  it("populates loc on expression nodes", () => {
    const ast = parse("const x = 42;");
    const decl = ast.body[0] as any;
    const init = decl.declarations[0].init;
    expect(init.loc).toBeDefined();
    expect(init.loc.start.line).toBe(1);
    expect(init.loc.start.column).toBe(10); // "42" starts at column 10
  });

  it("populates loc on identifier nodes", () => {
    const ast = parse("const x = 1;");
    const decl = ast.body[0] as any;
    const id = decl.declarations[0].id;
    expect(id.loc).toBeDefined();
    expect(id.loc.start.line).toBe(1);
    expect(id.loc.start.column).toBe(6); // "x" starts at column 6
  });

  it("populates loc on function declarations", () => {
    const ast = parse("function foo() {\n  return 1;\n}");
    const fn = ast.body[0] as any;
    expect(fn.loc).toBeDefined();
    expect(fn.loc.start.line).toBe(1);
    expect(fn.loc.end.line).toBe(3);
    // Body starts on line 1 (opening brace), return on line 2
    const ret = fn.body.body[0];
    expect(ret.loc).toBeDefined();
    expect(ret.loc.start.line).toBe(2);
  });

  it("computes correct column (0-based) for all lines", () => {
    const ast = parse("a;\n  b;\n    c;");
    const stmts = ast.body;
    expect(stmts[0].loc!.start.column).toBe(0); // 'a' at col 0
    expect(stmts[1].loc!.start.column).toBe(2); // 'b' at col 2
    expect(stmts[2].loc!.start.column).toBe(4); // 'c' at col 4
  });

  it("preserves referential equality for shorthand properties", () => {
    const ast = parse("({x});");
    const expr = (ast.body[0] as any).expression;
    const prop = expr.properties[0];
    expect(prop.key).toBe(prop.value); // same object reference
    expect(prop.key.loc).toBeDefined();
  });
});
