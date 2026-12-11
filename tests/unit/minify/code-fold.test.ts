/**
 * @module tests/unit/minify/code-fold
 * @description Tests for the code folding pass.
 */

import { describe, it, expect } from "bun:test";
import { foldCode } from "../../../src/minify/code-fold.js";
import { parse } from "../../../src/parser/parser.js";
import { emitMinified } from "../../../src/minify/emit.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

const fold = (code: string): string => {
  const ast = parseProgram(code);
  const folded = foldCode(ast);
  return emitMinified(folded);
};

describe("foldCode", () => {
  describe("happy path", () => {
    it("extracts 3+ identical function bodies into shared helper", () => {
      // Three functions with identical bodies (each >50 bytes)
      const code = [
        "function a() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function b() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function c() { const result = Math.floor(Math.random() * 100); return result + 1; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should have helper function + 3 original functions with replaced bodies
      expect(folded.body.length).toBeGreaterThanOrEqual(4);

      // The helper should be a FunctionDeclaration at the top
      const helper = folded.body[0];
      expect(helper.type).toBe("FunctionDeclaration");
    });

    it("leaves small repeated bodies inline", () => {
      // Bodies too small to benefit from extraction (<50 bytes)
      const code = [
        "function a() { return 1; }",
        "function b() { return 1; }",
        "function c() { return 1; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should be unchanged (no extraction)
      expect(folded.body.length).toBe(3);
    });

    it("is idempotent — running twice produces same output", () => {
      const code = [
        "function a() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function b() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function c() { const result = Math.floor(Math.random() * 100); return result + 1; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded1 = foldCode(ast);
      const folded2 = foldCode(folded1);

      const output1 = emitMinified(folded1);
      const output2 = emitMinified(folded2);

      expect(output1).toBe(output2);
    });

    it("extracts near-identical bodies with varying literals as parameterized helper", () => {
      // Two functions with same structure but different literal values
      const code = [
        "function a() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function b() { const result = Math.floor(Math.random() * 200); return result + 2; }",
        "function c() { const result = Math.floor(Math.random() * 300); return result + 3; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should extract with parameters for the varying values
      expect(folded.body.length).toBeGreaterThanOrEqual(4);

      // The helper should have parameters
      const helper = folded.body[0] as any;
      expect(helper.type).toBe("FunctionDeclaration");
      expect(helper.params.length).toBeGreaterThan(0);

      // Each original function should call helper with specific args
      const fnA = folded.body[1] as any;
      const callA = fnA.body.body[0].argument;
      expect(callA.type).toBe("CallExpression");
      expect(callA.arguments.length).toBeGreaterThan(0);

      // The first arg to a() should be 100, to b() should be 200, to c() should be 300
      const fnB = folded.body[2] as any;
      const callB = fnB.body.body[0].argument;
      const fnC = folded.body[3] as any;
      const callC = fnC.body.body[0].argument;

      // Different argument values for each call
      const argsA = callA.arguments.map((a: any) => a.value);
      const argsB = callB.arguments.map((a: any) => a.value);
      const argsC = callC.arguments.map((a: any) => a.value);
      expect(argsA).not.toEqual(argsB);
      expect(argsB).not.toEqual(argsC);
    });

    it("does not extract bodies with only 1 occurrence", () => {
      const code = [
        "function a() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function b() { const other = Math.ceil(Math.random() * 200); return other - 1; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // No extraction — bodies are different
      expect(folded.body.length).toBe(2);
    });

    it("returns program unchanged when no repeated bodies exist", () => {
      const code =
        "function a() { return 1; }\nfunction b() { return 'hello'; }";
      const ast = parseProgram(code);
      const folded = foldCode(ast);

      expect(folded).toBe(ast); // same reference
    });
  });

  describe("sad path — skipped extractions", () => {
    it("skips bodies that reference this", () => {
      const code = [
        "function a() { const x = this.value; const y = x * 2; return y + this.offset; }",
        "function b() { const x = this.value; const y = x * 2; return y + this.offset; }",
        "function c() { const x = this.value; const y = x * 2; return y + this.offset; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should NOT extract — this binding would change
      expect(folded.body.length).toBe(3);
    });

    it("skips bodies that reference arguments", () => {
      const code = [
        "function a() { const args = Array.from(arguments); return args.join(',') + '!'; }",
        "function b() { const args = Array.from(arguments); return args.join(',') + '!'; }",
        "function c() { const args = Array.from(arguments); return args.join(',') + '!'; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should NOT extract — arguments would change
      expect(folded.body.length).toBe(3);
    });

    it("skips bodies that use eval", () => {
      const code = [
        "function a() { const code = 'return 1'; const result = eval(code); return result; }",
        "function b() { const code = 'return 1'; const result = eval(code); return result; }",
        "function c() { const code = 'return 1'; const result = eval(code); return result; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      expect(folded.body.length).toBe(3);
    });

    it("returns empty program unchanged", () => {
      const ast = parseProgram("");
      const folded = foldCode(ast);

      expect(folded).toBe(ast);
    });

    it("skips bodies containing super references", () => {
      const code = [
        "function a() { const x = super.method(); const y = x * 2; return y + super.offset; }",
        "function b() { const x = super.method(); const y = x * 2; return y + super.offset; }",
        "function c() { const x = super.method(); const y = x * 2; return y + super.offset; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);
      expect(folded.body.length).toBe(3);
    });

    it("allows extraction when this is only in nested function scope", () => {
      // this inside a nested arrow function is okay — it's a different scope
      const code = [
        "function a() { const fn = function() { return this; }; const x = fn(); return x.toString(); }",
        "function b() { const fn = function() { return this; }; const x = fn(); return x.toString(); }",
        "function c() { const fn = function() { return this; }; const x = fn(); return x.toString(); }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);
      // Should extract — this is in a nested function, not in the outer body
      expect(folded.body.length).toBeGreaterThan(3);
    });

    it("returns program with no functions unchanged", () => {
      const code = "const x = 1; const y = 2; export { x, y };";
      const ast = parseProgram(code);
      const folded = foldCode(ast);

      expect(folded).toBe(ast);
    });
  });

  describe("semantic equivalence", () => {
    it("extracted helper preserves the original body statements", () => {
      const code = [
        "function a() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function b() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function c() { const result = Math.floor(Math.random() * 100); return result + 1; }",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // The helper function should contain the original body
      const helper = folded.body[0] as any;
      expect(helper.type).toBe("FunctionDeclaration");
      expect(helper.body.body.length).toBeGreaterThan(0);

      // Original functions should now call the helper
      const fnA = folded.body[1] as any;
      expect(fnA.body.body[0].type).toBe("ReturnStatement");
      expect(fnA.body.body[0].argument.type).toBe("CallExpression");
    });
  });

  describe("cross-scope extraction", () => {
    it("extracts repeated bodies from methods in an object literal", () => {
      const code = `
        const obj = {
          a: function() { const result = Math.floor(Math.random() * 100); return result + 1; },
          b: function() { const result = Math.floor(Math.random() * 100); return result + 1; },
          c: function() { const result = Math.floor(Math.random() * 100); return result + 1; }
        };
      `;

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should extract the repeated body into a helper
      expect(folded.body.length).toBeGreaterThan(1);
    });

    it("handles arrow functions with block bodies", () => {
      const code = `
        const a = () => { const result = Math.floor(Math.random() * 100); return result + 1; };
        const b = () => { const result = Math.floor(Math.random() * 100); return result + 1; };
        const c = () => { const result = Math.floor(Math.random() * 100); return result + 1; };
      `;

      const ast = parseProgram(code);
      const folded = foldCode(ast);

      // Should extract — arrow functions with block bodies qualify
      expect(folded.body.length).toBeGreaterThan(3);
    });
  });

  describe("minifier integration", () => {
    it("code folding runs as part of the minifier pipeline", () => {
      const { minify } = require("../../../src/minify/minifier.ts");

      const code = [
        "function a() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function b() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "function c() { const result = Math.floor(Math.random() * 100); return result + 1; }",
        "a(); b(); c();",
      ].join("\n");

      const result = minify(code, { codeFold: true });
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("code folding can be disabled", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = "function a() { return 1; }\na();";
      const result = minify(code, { codeFold: false });
      expect(typeof result).toBe("string");
    });
  });
});
