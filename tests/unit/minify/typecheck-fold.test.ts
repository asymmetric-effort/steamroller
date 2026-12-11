/**
 * @module tests/unit/minify/typecheck-fold
 * @description Tests for the type-check helper folding pass.
 */

import { describe, it, expect } from "bun:test";
import { foldTypeChecks } from "../../../src/minify/typecheck-fold.js";
import { parse } from "../../../src/parser/parser.js";
import { emitMinified } from "../../../src/minify/emit.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

describe("foldTypeChecks", () => {
  describe("happy path — provably true checks removed", () => {
    it("removes typeof x === 'string' when x is known to be a string", () => {
      const code = 'const x = "hello";\nconst check = typeof x === "string";';
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      // The check should be replaced with true
      expect(output).toContain("true");
      expect(output).not.toContain("typeof");
    });

    it("removes Array.isArray when target is known array", () => {
      const code = "const arr = [1, 2, 3];\nconst check = Array.isArray(arr);";
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      expect(output).toContain("true");
    });

    it("replaces provably false check with false", () => {
      const code = 'const x = 42;\nconst check = typeof x === "string";';
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      expect(output).toContain("false");
    });

    it("replaces false Array.isArray on non-array", () => {
      const code = 'const x = "hello";\nconst check = Array.isArray(x);';
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      expect(output).toContain("false");
    });
  });

  describe("sad path — external data checks preserved", () => {
    it("preserves typeof check on function parameter", () => {
      const code =
        'function greet(name) { if (typeof name === "string") { return name; } }';
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      // Should NOT be removed — parameter type is unknown
      expect(output).toContain("typeof");
    });

    it("preserves Array.isArray on JSON.parse result", () => {
      const code =
        "const data = JSON.parse(input);\nconst check = Array.isArray(data);";
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      expect(output).toContain("isArray");
    });

    it("preserves typeof check on fetch result", () => {
      const code =
        'const resp = fetch(url);\nconst check = typeof resp === "object";';
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      expect(output).toContain("typeof");
    });
  });

  describe("no checks present", () => {
    it("returns unchanged when no type checks exist", () => {
      const code = "const x = 1; const y = 2;";
      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);

      expect(folded).toBe(ast);
    });

    it("returns empty program unchanged", () => {
      const ast = parseProgram("");
      const folded = foldTypeChecks(ast);
      expect(folded).toBe(ast);
    });
  });

  describe("shared helper generation", () => {
    it("generates shared helpers for repeated typeof checks", () => {
      const code = [
        'function a(x) { return typeof x === "string"; }',
        'function b(y) { return typeof y === "string"; }',
        'function c(z) { return typeof z === "string"; }',
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldTypeChecks(ast);
      const output = emitMinified(folded);

      // Should have generated a shared _isStr helper
      expect(output).toContain("_isStr");
    });
  });

  describe("minifier integration", () => {
    it("typecheck fold runs in the minifier pipeline", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = 'const x = "hi";\nconst c = typeof x === "string";\nc;';
      const result = minify(code, { typecheckFold: true });
      expect(typeof result).toBe("string");
    });

    it("typecheck fold can be disabled", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = "const x = 1; x;";
      const result = minify(code, { typecheckFold: false });
      expect(typeof result).toBe("string");
    });
  });
});
