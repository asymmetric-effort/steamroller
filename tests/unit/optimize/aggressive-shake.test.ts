import { describe, it, expect } from "bun:test";
import {
  aggressiveShake,
  collectRetainedWarnings,
  createAggressiveShakePass,
} from "../../../src/optimize/aggressive-shake.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

describe("aggressiveShake", () => {
  it("removes unused function", () => {
    const ast = parseProgram("function unused() {}\nconst x = 1;\nx;");
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(2); // x declaration + x expression
  });

  it("retains used function", () => {
    const ast = parseProgram(
      "function used() { return 1; }\nconst x = used();",
    );
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(2);
  });

  it("retains exported functions", () => {
    const ast = parseProgram("export function greet() { return 'hi'; }");
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(1);
  });

  it("removes unused class", () => {
    const ast = parseProgram("class Unused {}\nconst x = 1;\nx;");
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(2); // x decl + x expr
  });

  it("retains class with constructor side effects", () => {
    const ast = parseProgram(
      "class HasEffect { constructor() { console.log('hi'); } }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(3); // class (side effects) + x decl + x expr
  });

  it("removes unused variable with pure init", () => {
    const ast = parseProgram("const unused = 42;\nconst used = 1;\nused;");
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBeLessThan(3);
  });

  it("retains variable with side-effectful init", () => {
    const ast = parseProgram("const x = fetch('/api');\nconst y = 1;\ny;");
    const shaken = aggressiveShake(ast);
    // fetch() has side effects — should be retained; y is used
    expect(shaken.body.length).toBe(3);
  });

  it("returns unchanged for empty program", () => {
    const ast = parseProgram("");
    expect(aggressiveShake(ast)).toBe(ast);
  });

  it("returns unchanged when nothing to remove", () => {
    const ast = parseProgram("const x = 1;\nx;");
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(2);
  });

  it("emits structured warnings for retained symbols with side effects", () => {
    const ast = parseProgram("const x = fetch('/api');\nconst y = 1;\ny;");
    const warnings = collectRetainedWarnings(ast);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0].symbol).toBe("x");
    expect(warnings[0].reason).toContain("side effects");
  });

  it("SNAPSHOT: used code is never removed", () => {
    // This is a snapshot-style test ensuring that every used binding
    // survives aggressive shaking. If this test ever fails, it means
    // the shaker incorrectly removed used code.
    const code = [
      "function used1() { return 1; }",
      "function used2() { return used1(); }",
      "const result = used2();",
      "result;",
    ].join("\n");

    const ast = parseProgram(code);
    const shaken = aggressiveShake(ast);
    const output = require("../../../src/minify/emit.ts").emitMinified(shaken);

    // All used bindings must survive
    expect(output).toContain("used1");
    expect(output).toContain("used2");
    expect(output).toContain("result");
  });

  it("SNAPSHOT: exported code is never removed", () => {
    const code = [
      "export function greet() { return 'hello'; }",
      "export const PI = 3.14;",
    ].join("\n");

    const ast = parseProgram(code);
    const shaken = aggressiveShake(ast);

    // Exports must never be removed
    expect(shaken.body.length).toBe(2);
  });

  it("creates an OptimizationPass for the fixed-point loop", () => {
    const pass = createAggressiveShakePass();
    expect(pass.name).toBe("aggressive-shake");
    expect(typeof pass.transform).toBe("function");
  });

  // Gap 4: direct coverage of hasConstructorSideEffects paths
  it("hasConstructorSideEffects: class with no constructor is side-effect-free", () => {
    // A class with only regular methods but no constructor => isSideEffectFree = true => removable
    const ast = parseProgram(
      "class Foo { greet() { return 1; } }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    // Foo is unused and side-effect-free (no constructor) => should be removed
    expect(shaken.body.length).toBe(2);
  });

  it("hasConstructorSideEffects: class with constructor is not side-effect-free", () => {
    // A class with a constructor => isSideEffectFree = false => retained
    const ast = parseProgram(
      "class Bar { constructor() {} }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    // Bar has constructor => side effects => retained
    expect(shaken.body.length).toBe(3);
  });

  it("hasConstructorSideEffects: class with static method only is side-effect-free", () => {
    const ast = parseProgram(
      "class Baz { static run() { return 2; } }\nconst y = 1;\ny;",
    );
    const shaken = aggressiveShake(ast);
    // Baz has no constructor => removable
    expect(shaken.body.length).toBe(2);
  });

  // Gap 4: direct coverage of hasExpressionSideEffects paths
  it("hasExpressionSideEffects: null/undefined init is side-effect-free", () => {
    // Variable declaration with no init (undefined) => no side effects => removable
    const ast = parseProgram("let noInit;\nconst x = 1;\nx;");
    const shaken = aggressiveShake(ast);
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: literal init is side-effect-free", () => {
    const ast = parseProgram("const a = 'hello';\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused with literal init => removable
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: identifier init is side-effect-free", () => {
    const ast = parseProgram("const a = undefined;\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused with identifier init => removable
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: array expression is side-effect-free", () => {
    const ast = parseProgram("const a = [];\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused with array init => removable
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: object expression is side-effect-free", () => {
    const ast = parseProgram("const a = {};\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused with object init => removable
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: arrow function is side-effect-free", () => {
    const ast = parseProgram("const a = () => 1;\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused with arrow function init => removable
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: function expression is side-effect-free", () => {
    const ast = parseProgram(
      "const a = function() { return 1; };\nconst b = 1;\nb;",
    );
    const shaken = aggressiveShake(ast);
    // a is unused with function expression init => removable
    expect(shaken.body.length).toBe(2);
  });

  it("hasExpressionSideEffects: call expression has side effects", () => {
    const ast = parseProgram("const a = foo();\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused but call expression => has side effects => retained
    expect(shaken.body.length).toBe(3);
  });

  it("hasExpressionSideEffects: new expression has side effects", () => {
    const ast = parseProgram("const a = new Foo();\nconst b = 1;\nb;");
    const shaken = aggressiveShake(ast);
    // a is unused but new expression => has side effects => retained
    expect(shaken.body.length).toBe(3);
  });

  // Gap 2: dead branch reference collection
  it("collectReferences: skips consequent of if(false)", () => {
    // onlyInDeadBranch is referenced inside if(false), so should NOT prevent removal
    const ast = parseProgram(
      "function onlyInDeadBranch() { return 1; }\nif (false) { onlyInDeadBranch(); }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    // onlyInDeadBranch should be removed (reference is in dead branch)
    const bodyTypes = shaken.body.map((s: any) => s.type);
    expect(bodyTypes).not.toContain("FunctionDeclaration");
  });

  it("collectReferences: skips alternate of if(true)", () => {
    // onlyInDeadAlt is referenced inside the else of if(true) => dead branch
    const ast = parseProgram(
      "function onlyInDeadAlt() { return 2; }\nif (true) { 1; } else { onlyInDeadAlt(); }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    // onlyInDeadAlt should be removed
    const bodyTypes = shaken.body.map((s: any) => s.type);
    expect(bodyTypes).not.toContain("FunctionDeclaration");
  });

  it("collectReferences: retains function used in live if(true) branch", () => {
    const ast = parseProgram(
      "function liveFunc() { return 3; }\nif (true) { liveFunc(); } else { 1; }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    // liveFunc is in live branch => retained
    const bodyTypes = shaken.body.map((s: any) => s.type);
    expect(bodyTypes).toContain("FunctionDeclaration");
  });

  it("collectReferences: retains function used in normal (non-constant) if branch", () => {
    // Normal if with non-constant condition: both branches are live
    const ast = parseProgram(
      "function branchFunc() { return 4; }\nconst cond = Math.random() > 0.5;\nif (cond) { branchFunc(); } else { 1; }\nconst x = 1;\nx;",
    );
    const shaken = aggressiveShake(ast);
    // branchFunc is used in a live branch => retained
    const bodyTypes = shaken.body.map((s: any) => s.type);
    expect(bodyTypes).toContain("FunctionDeclaration");
  });

  // Gap 3: exported #__PURE__ symbols can be removed when annotation is present
  it("removes exported symbol with #__PURE__ annotation when leadingComments present", () => {
    // Construct a synthetic AST with leadingComments (mimicking parsers that attach comments).
    // The parsed body nodes are frozen, so we build a plain-object AST directly.
    const exportStmt = {
      type: "ExportNamedDeclaration",
      declaration: {
        type: "FunctionDeclaration",
        id: { type: "Identifier", name: "pureExport", start: 32, end: 42 },
        params: [],
        body: { type: "BlockStatement", body: [], start: 43, end: 58 },
        start: 16,
        end: 58,
      },
      specifiers: [],
      source: null,
      start: 0,
      end: 58,
      leadingComments: [{ type: "Block", value: " #__PURE__ " }],
    };
    const xDecl = {
      type: "VariableDeclaration",
      kind: "const",
      declarations: [
        {
          type: "VariableDeclarator",
          id: { type: "Identifier", name: "x", start: 60, end: 61 },
          init: { type: "Literal", value: 1, raw: "1", start: 64, end: 65 },
          start: 60,
          end: 65,
        },
      ],
      start: 56,
      end: 66,
    };
    const xExpr = {
      type: "ExpressionStatement",
      expression: { type: "Identifier", name: "x", start: 67, end: 68 },
      start: 67,
      end: 69,
    };
    const program: Program = {
      type: "Program",
      body: [exportStmt, xDecl, xExpr] as any,
      sourceType: "module",
      start: 0,
      end: 69,
    };
    const shaken = aggressiveShake(program);
    // pureExport has #__PURE__ and is not referenced internally => should be removed
    const hasExport = shaken.body.some(
      (s: any) => s.type === "ExportNamedDeclaration",
    );
    expect(hasExport).toBe(false);
  });

  it("retains exported symbol without #__PURE__ annotation", () => {
    const ast = parseProgram("export function greet() { return 'hi'; }");
    const shaken = aggressiveShake(ast);
    // greet has no #__PURE__ => retained
    expect(shaken.body.length).toBe(1);
  });
});
