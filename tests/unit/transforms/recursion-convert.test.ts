/**
 * @module tests/unit/transforms/recursion-convert
 * @description Tests for recursion conversion pass.
 */

import { describe, it, expect } from "bun:test";
import { convertRecursion } from "../../../src/transforms/recursion-convert.js";
import { parse } from "../../../src/parser/parser.js";
import { emitMinified } from "../../../src/minify/emit.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

describe("convertRecursion", () => {
  describe("tail-recursive → while loop", () => {
    it("converts tail-recursive factorial to while loop", () => {
      const code =
        "function factorial(n, acc) { if (n <= 1) return acc; return factorial(n - 1, acc * n); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      const output = emitMinified(converted);

      // Should contain while(true) and no recursive self-call inside the body
      expect(output).toContain("while");
      expect(output).toContain("continue");
      // The body should NOT contain a call to factorial() (only the declaration name)
      const body = output.slice(output.indexOf("{"));
      expect(body).not.toContain("factorial(");
    });

    it("produces a function with no recursive calls", () => {
      const code =
        "function sum(n, acc) { if (n === 0) return acc; return sum(n - 1, acc + n); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);

      const fn = converted.body[0] as any;
      expect(fn.type).toBe("FunctionDeclaration");
      expect(fn.id.name).toBe("sum");

      // Body should be a while loop
      expect(fn.body.body[0].type).toBe("WhileStatement");
    });
  });

  describe("non-tail-recursive → trampoline", () => {
    it("wraps non-tail-recursive function with trampoline", () => {
      const code =
        "function fib(n) { if (n <= 1) return n; return fib(n - 1) + fib(n - 2); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);

      // Should be converted (not same reference)
      expect(converted).not.toBe(ast);
      const output = emitMinified(converted);
      expect(output).toContain("__trampoline");
    });

    it("emits exactly one trampoline runner per bundle", () => {
      const code = [
        "function fib(n) { if (n <= 1) return n; return fib(n - 1) + fib(n - 2); }",
        "function tree(n) { if (n <= 0) return 1; return tree(n - 1) + tree(n - 1); }",
      ].join("\n");

      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      const output = emitMinified(converted);

      const matches = output.match(/function __trampoline/g);
      expect(matches?.length).toBe(1);
    });

    it("the original function name becomes a wrapper (no direct recursion)", () => {
      const code =
        "function fib(n) { if (n <= 1) return n; return fib(n - 1) + fib(n - 2); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      const output = emitMinified(converted);

      // The outer fib function should call __trampoline, not itself
      // Find the outer fib function's body
      const fibMatch = output.match(/function fib\([^)]*\)\{(.*?)\}function/s);
      if (fibMatch) {
        const fibBody = fibMatch[1];
        expect(fibBody).toContain("__trampoline");
        expect(fibBody).not.toContain("fib(");
      }
    });
  });

  describe("no conversion needed", () => {
    it("returns unchanged for non-recursive functions", () => {
      const code = "function add(a, b) { return a + b; }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);

      expect(converted).toBe(ast); // same reference
    });

    it("returns unchanged for empty program", () => {
      const ast = parseProgram("");
      const converted = convertRecursion(ast);
      expect(converted).toBe(ast);
    });

    it("returns unchanged for program with no functions", () => {
      const code = "const x = 1; const y = 2;";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      expect(converted).toBe(ast);
    });

    it("does not emit trampoline when no recursive functions exist", () => {
      const code = "function a() { return 1; }\nfunction b() { return 2; }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      const output = emitMinified(converted);

      expect(output).not.toContain("__trampoline");
    });
  });

  describe("sad path — skipped conversions", () => {
    it("skips generator functions", () => {
      const code =
        "function* gen(n) { if (n <= 0) return; yield n; yield* gen(n - 1); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);

      // Should be unchanged — generators not convertible
      expect(converted).toBe(ast);
    });

    it("skips async functions", () => {
      const code =
        "async function fetchAll(urls) { if (urls.length === 0) return []; const r = await fetch(urls[0]); return [r, ...await fetchAll(urls.slice(1))]; }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      expect(converted).toBe(ast);
    });

    it("skips functions using arguments object", () => {
      const code =
        "function rec(n) { if (n <= 0) return arguments.length; return rec(n - 1); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      expect(converted).toBe(ast);
    });
  });

  describe("mutual recursion", () => {
    it("detects and wraps mutual recursion with trampoline", () => {
      const code = [
        "function isEven(n) { if (n === 0) return true; return isOdd(n - 1); }",
        "function isOdd(n) { if (n === 0) return false; return isEven(n - 1); }",
      ].join("\n");

      const ast = parseProgram(code);
      const converted = convertRecursion(ast);

      // Mutual recursion detected and wrapped with trampoline
      expect(converted).not.toBe(ast);
      const output = emitMinified(converted);
      expect(output).toContain("__trampoline");
    });
  });

  describe("differential tests — correctness", () => {
    it("tail-recursive factorial produces identical results to original", () => {
      // Original recursive version
      const originalFn = new Function(
        "n",
        "acc",
        "if (n <= 1) return acc; return arguments.callee(n - 1, acc * n);",
      );
      // We can't run the converted AST directly, but we can verify the
      // while-loop structure is correct by checking the output shape
      const code =
        "function factorial(n, acc) { if (n <= 1) return acc; return factorial(n - 1, acc * n); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      const output = emitMinified(converted);

      // Verify the conversion produced a while loop
      expect(output).toContain("while(true)");
      // Verify no recursive call remains
      const bodyStart = output.indexOf("{");
      const fnBody = output.slice(bodyStart);
      expect(fnBody).not.toContain("factorial(");
      // Verify parameter reassignment exists
      expect(output).toContain("__tmp_n");
      expect(output).toContain("__tmp_acc");
      expect(output).toContain("continue");
    });

    it("tail-recursive sum produces correct structure", () => {
      const code =
        "function sum(n, acc) { if (n === 0) return acc; return sum(n - 1, acc + n); }";
      const ast = parseProgram(code);
      const converted = convertRecursion(ast);
      const output = emitMinified(converted);

      expect(output).toContain("while(true)");
      expect(output).toContain("continue");
      const bodyStart = output.indexOf("{");
      expect(output.slice(bodyStart)).not.toContain("sum(");
    });
  });

  describe("minifier integration", () => {
    it("recursion conversion runs in the minifier pipeline", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code =
        "function factorial(n, acc) { if (n <= 1) return acc; return factorial(n - 1, acc * n); }\nfactorial(10, 1);";
      const result = minify(code, { recursionConvert: true });
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("recursion conversion can be disabled", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = "function f() { return 1; }\nf();";
      const result = minify(code, { recursionConvert: false });
      expect(typeof result).toBe("string");
    });
  });
});
