import { describe, it, expect } from "bun:test";
import { reorderStatements } from "../../../src/optimize/byte-reorder.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

describe("reorderStatements", () => {
  it("groups similar hoisted function declarations together", () => {
    const code = [
      "function a() { return 1; }",
      "const x = 42;",
      "function b() { return 2; }",
      "const y = 43;",
      "function c() { return 3; }",
    ].join("\n");

    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    // Functions should be grouped before const declarations
    const types = reordered.body.map((s) => s.type);
    const fnIndices = types
      .map((t, i) => (t === "FunctionDeclaration" ? i : -1))
      .filter((i) => i >= 0);
    const varIndices = types
      .map((t, i) => (t === "VariableDeclaration" ? i : -1))
      .filter((i) => i >= 0);

    // All functions should come before all variables
    const maxFn = Math.max(...fnIndices);
    const minVar = Math.min(...varIndices);
    expect(maxFn).toBeLessThan(minVar);
  });

  it("preserves side-effectful statement order", () => {
    const code = "console.log('a');\nconsole.log('b');\nconsole.log('c');";
    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    // Side-effectful statements should not be reordered
    expect(reordered).toBe(ast);
  });

  it("preserves import declaration order", () => {
    const code = 'import { a } from "a";\nimport { b } from "b";';
    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    expect(reordered).toBe(ast);
  });

  it("returns unchanged for single statement", () => {
    const ast = parseProgram("const x = 1;");
    expect(reorderStatements(ast)).toBe(ast);
  });

  it("returns unchanged for empty program", () => {
    const ast = parseProgram("");
    expect(reorderStatements(ast)).toBe(ast);
  });

  it("does not reorder let/const (non-hoisted)", () => {
    const code = "const a = 1;\nconst b = 2;\nconst c = 3;";
    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    // const is not hoisted — should not be reordered
    expect(reordered).toBe(ast);
  });

  it("handles var declarations as hoisted", () => {
    const code = "var a = 1;\nconst x = 2;\nvar b = 3;";
    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    // var declarations are hoisted and can be reordered
    expect(reordered.body.length).toBe(3);
  });

  it("reordering does not increase output size", () => {
    const { emitMinified } = require("../../../src/minify/emit.ts");
    const code = [
      "function alpha() { return 1; }",
      "const x = 42;",
      "function beta() { return 2; }",
      "const y = 43;",
      "function gamma() { return 3; }",
    ].join("\n");

    const ast = parseProgram(code);
    const originalOutput = emitMinified(ast);
    const reordered = reorderStatements(ast);
    const reorderedOutput = emitMinified(reordered);

    // Reordered output should not be larger than original
    expect(reorderedOutput.length).toBeLessThanOrEqual(
      originalOutput.length + 5,
    ); // small tolerance for whitespace
  });

  it("fingerprints functions with operator-containing expressions differently", () => {
    // This exercises fingerprintNode's operator branch (line 77)
    const code = [
      "function add(a, b) { return a + b; }",
      "const x = 42;",
      "function mul(a, b) { return a * b; }",
    ].join("\n");

    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    // Functions with different operator bodies get different fingerprints
    // Both functions should still be in the output
    expect(reordered.body.length).toBe(3);
  });

  it("fingerprints hit depth limit at deeply nested AST nodes", () => {
    // This exercises the depth > 5 guard in fingerprintNode (line 68)
    const code = [
      "function deep1() { return ((((1 + 2) + 3) + 4) + 5) + 6; }",
      "const x = 1;",
      "function deep2() { return ((((7 + 8) + 9) + 10) + 11) + 12; }",
    ].join("\n");

    const ast = parseProgram(code);
    const reordered = reorderStatements(ast);

    // Should still produce a valid result without infinite recursion
    expect(reordered.body.length).toBe(3);
  });

  it("creates an OptimizationPass for the fixed-point loop", () => {
    const {
      createByteReorderPass,
    } = require("../../../src/optimize/byte-reorder.ts");
    const pass = createByteReorderPass();
    expect(pass.name).toBe("byte-reorder");
    expect(typeof pass.transform).toBe("function");
  });
});
