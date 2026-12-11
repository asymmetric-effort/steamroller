import { describe, it, expect } from "bun:test";
import {
  devirtualize,
  collectDevirtualizeDiagnostics,
  createDevirtualizePass,
} from "../../../src/optimize/devirtualize.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

describe("devirtualize", () => {
  it("removes methods with zero call sites", () => {
    const code =
      "class Foo { used() { return 1; } unused() { return 2; } }\nconst f = new Foo(); f.used();";
    const ast = parseProgram(code);
    const result = devirtualize(ast);

    const cls = result.body[0] as any;
    const methodNames = cls.body.body.map((m: any) => m.key.name);
    expect(methodNames).toContain("used");
    expect(methodNames).not.toContain("unused");
  });

  it("retains constructor even with zero explicit calls", () => {
    const code =
      "class Foo { constructor() {} method() {} }\nconst f = new Foo();";
    const ast = parseProgram(code);
    const result = devirtualize(ast);

    const cls = result.body[0] as any;
    const kinds = cls.body.body.map((m: any) => m.kind);
    expect(kinds).toContain("constructor");
  });

  it("retains methods that are called", () => {
    const code =
      "class Foo { bar() { return 1; } }\nconst f = new Foo(); f.bar();";
    const ast = parseProgram(code);
    const result = devirtualize(ast);

    const cls = result.body[0] as any;
    expect(cls.body.body.length).toBe(1);
  });

  it("returns unchanged when no classes", () => {
    const ast = parseProgram("const x = 1;");
    expect(devirtualize(ast)).toBe(ast);
  });

  it("retains all methods when all are called", () => {
    const code =
      "class Foo { a() {} b() {} }\nconst f = new Foo(); f.a(); f.b();";
    const ast = parseProgram(code);
    const result = devirtualize(ast);
    const cls = result.body.find((s) => s.type === "ClassDeclaration") as any;
    const methodNames = cls.body.body.map((m: any) => m.key.name);
    expect(methodNames).toContain("a");
    expect(methodNames).toContain("b");
  });

  it("identifies single-implementation methods", () => {
    const code =
      "class Foo { bar() { return 1; } }\nconst f = new Foo(); f.bar();";
    const ast = parseProgram(code);
    const diags = collectDevirtualizeDiagnostics(ast);
    const singleImpl = diags.filter((d) => d.action === "single-impl");
    expect(singleImpl.length).toBeGreaterThan(0);
    expect(singleImpl[0].methodName).toBe("bar");
  });

  it("reports diagnostic for removed dead methods", () => {
    const code =
      "class Foo { used() {} unused() {} }\nconst f = new Foo(); f.used();";
    const ast = parseProgram(code);
    const diags = collectDevirtualizeDiagnostics(ast);
    const removed = diags.filter((d) => d.action === "removed");
    expect(removed.length).toBeGreaterThan(0);
    expect(removed[0].methodName).toBe("unused");
  });

  it("does not devirtualize methods with multiple implementations", () => {
    const code = [
      "class A { greet() { return 'a'; } }",
      "class B { greet() { return 'b'; } }",
      "const a = new A(); a.greet();",
    ].join("\n");
    const ast = parseProgram(code);
    const diags = collectDevirtualizeDiagnostics(ast);
    const singleImpl = diags.filter(
      (d) => d.action === "single-impl" && d.methodName === "greet",
    );
    expect(singleImpl.length).toBe(0); // greet has 2 implementations
  });

  it("creates an OptimizationPass for the fixed-point loop", () => {
    const pass = createDevirtualizePass();
    expect(pass.name).toBe("devirtualize");
    expect(typeof pass.transform).toBe("function");
  });
});
