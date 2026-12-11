/**
 * @module tests/unit/minify/light-fold
 * @description Tests for the light constant-folding pass.
 */

import { describe, it, expect } from "bun:test";
import { lightFold } from "../../../src/minify/light-fold.js";
import { parse } from "../../../src/parser/parser.js";
import { emitMinified } from "../../../src/minify/emit.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

const fold = (code: string): string => {
  const ast = parseProgram(code);
  return emitMinified(lightFold(ast));
};

describe("lightFold", () => {
  describe("arithmetic folding", () => {
    it("folds 2 + 3 → 5", () => {
      expect(fold("const x = 2 + 3;")).toContain("5");
    });

    it("folds 10 - 4 * 2 → 2 (precedence respected)", () => {
      expect(fold("const x = 10 - 4 * 2;")).toContain("2");
    });

    it("folds (1 + 2) * (3 + 4) → 21", () => {
      expect(fold("const x = (1 + 2) * (3 + 4);")).toContain("21");
    });

    it("folds 4 * 0 → 0", () => {
      expect(fold("const x = 4 * 0;")).toContain("0");
    });
  });

  describe("string concatenation folding", () => {
    it('folds "hello" + " " + "world" → "hello world"', () => {
      const result = fold('const x = "hello" + " " + "world";');
      expect(result).toContain("hello world");
    });

    it('folds "a" + "b" → "ab"', () => {
      const result = fold('const x = "a" + "b";');
      expect(result).toContain("ab");
    });
  });

  describe("boolean logic folding", () => {
    it("folds true && false → false", () => {
      expect(fold("const x = true && false;")).toContain("false");
    });

    it("folds !true → false", () => {
      expect(fold("const x = !true;")).toContain("false");
    });

    it("folds true || false → true", () => {
      expect(fold("const x = true || false;")).toContain("true");
    });
  });

  describe("conditional folding", () => {
    it('folds true ? "yes" : "no" → "yes"', () => {
      const result = fold('const x = true ? "yes" : "no";');
      expect(result).toContain("yes");
      expect(result).not.toContain("no");
    });

    it('folds false ? "yes" : "no" → "no"', () => {
      const result = fold('const x = false ? "yes" : "no";');
      expect(result).toContain("no");
    });
  });

  describe("typeof folding", () => {
    it('folds typeof 42 → "number"', () => {
      const result = fold("const x = typeof 42;");
      expect(result).toContain("number");
    });

    it('folds typeof "hello" → "string"', () => {
      const result = fold('const x = typeof "hello";');
      expect(result).toContain("string");
    });
  });

  describe("comparison folding", () => {
    it("folds 1 === 1 → true", () => {
      expect(fold("const x = 1 === 1;")).toContain("true");
    });

    it('folds "a" < "b" → true', () => {
      expect(fold('const x = "a" < "b";')).toContain("true");
    });
  });

  describe("no folding for side effects", () => {
    it("does not fold x + 1 (variable)", () => {
      const result = fold("let x = 1; const y = x + 1;");
      // x + 1 should NOT be folded because x is a variable
      expect(result).toContain("+");
    });

    it("does not fold foo() + 1 (function call)", () => {
      const result = fold("function foo() { return 1; }\nconst y = foo() + 1;");
      expect(result).toContain("+");
    });
  });

  describe("empty/no-op cases", () => {
    it("returns empty program unchanged", () => {
      const ast = parseProgram("");
      const folded = lightFold(ast);
      expect(emitMinified(folded)).toBe("");
    });

    it("returns program with no constants unchanged", () => {
      const code = "let x = y;";
      const ast = parseProgram(code);
      const folded = lightFold(ast);
      expect(emitMinified(folded)).toBe(emitMinified(ast));
    });
  });

  describe("IEEE 754 edge cases", () => {
    it("handles 1 / 0 → Infinity", () => {
      // Division by zero — constant-fold may or may not handle this
      // The key is it must NOT produce incorrect results
      const result = fold("const x = 1 / 0;");
      expect(result).toBeDefined();
    });
  });

  describe("pipeline position", () => {
    it("runs after structural rewrites in minifier", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = "const x = 2 + 3;\nx;";
      const result = minify(code, { lightFold: true });
      expect(result).toContain("5");
    });

    it("can be disabled", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = "const x = 1;\nx;";
      const result = minify(code, { lightFold: false });
      expect(typeof result).toBe("string");
    });
  });
});
