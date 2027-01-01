/**
 * @module tests/unit/minify/class-fold
 * @description Tests for the class folding pass.
 */

import { describe, it, expect } from "bun:test";
import { foldClasses } from "../../../src/minify/class-fold.js";
import { parse } from "../../../src/parser/parser.js";
import { emitMinified } from "../../../src/minify/emit.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

describe("foldClasses", () => {
  describe("happy path — chain merging", () => {
    it("merges linear chain A → B → C into single class when only C is constructed", () => {
      const code = [
        "class A { foo() { return 1; } }",
        "class B extends A { bar() { return 2; } }",
        "class C extends B { baz() { return 3; } }",
        "const c = new C();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // A and B should be removed, C should be merged
      // Result: merged class C + new C()
      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(1);

      // Merged class should have all methods
      const merged = classDecls[0] as any;
      const methodNames = merged.body.body
        .filter((m: any) => m.type === "MethodDefinition")
        .map((m: any) => m.key.name);
      expect(methodNames).toContain("foo");
      expect(methodNames).toContain("bar");
      expect(methodNames).toContain("baz");
    });

    it("child method overrides parent method with same name", () => {
      const code = [
        "class Parent { greet() { return 'parent'; } }",
        "class Child extends Parent { greet() { return 'child'; } }",
        "const c = new Child();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(1);

      const merged = classDecls[0] as any;
      const greetMethods = merged.body.body.filter(
        (m: any) => m.type === "MethodDefinition" && m.key.name === "greet",
      );
      // Should have exactly one greet (child's version)
      expect(greetMethods.length).toBe(1);
    });

    it("handles deep chain (4+ levels)", () => {
      const code = [
        "class A { a() {} }",
        "class B extends A { b() {} }",
        "class C extends B { c() {} }",
        "class D extends C { d() {} }",
        "const d = new D();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(1);

      const merged = classDecls[0] as any;
      const methodCount = merged.body.body.filter(
        (m: any) => m.type === "MethodDefinition",
      ).length;
      expect(methodCount).toBe(4); // a, b, c, d
    });
  });

  describe("happy path — stateless class conversion", () => {
    it("converts stateless class to plain object", () => {
      const code = "class Utils { static format() { return ''; } }";
      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // Should be converted to const Utils = { format() { ... } }
      const firstStmt = folded.body[0] as any;
      expect(firstStmt.type).toBe("VariableDeclaration");
      expect(firstStmt.declarations[0].id.name).toBe("Utils");
      expect(firstStmt.declarations[0].init.type).toBe("ObjectExpression");
    });
  });

  describe("super() and super.method() inlining", () => {
    it("inlines parent constructor body in place of super() call", () => {
      const code = [
        "class A { constructor() { this.x = 1; } }",
        "class B extends A { constructor() { super(); this.y = 2; } }",
        "new B();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);
      const output = emitMinified(folded);

      // super() should be replaced with parent constructor body
      expect(output).not.toContain("super()");
      expect(output).toContain("this.x=1");
      expect(output).toContain("this.y=2");
    });

    it("inlines super.method() when parent method is a single return", () => {
      const code = [
        "class A { greet() { return 'hello'; } }",
        "class B extends A { speak() { return super.greet() + ' world'; } }",
        "new B();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);
      const output = emitMinified(folded);

      // super.greet() should be inlined
      expect(output).not.toContain("super.");
    });

    it("handles chain with no super calls (no constructor)", () => {
      const code = [
        "class A { foo() { return 1; } }",
        "class B extends A { bar() { return 2; } }",
        "new B();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // Should merge without issues
      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(1);
    });
  });

  describe("sad path — no merging", () => {
    it("does not merge when parent is constructed directly", () => {
      const code = [
        "class Parent { foo() {} }",
        "class Child extends Parent { bar() {} }",
        "const p = new Parent();",
        "const c = new Child();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // Both classes should still exist
      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(2);
    });

    it("does not merge when parent is used in instanceof", () => {
      const code = [
        "class Parent { foo() {} }",
        "class Child extends Parent { bar() {} }",
        "const c = new Child();",
        "const check = c instanceof Parent;",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(2);
    });

    it("does not merge when parent is exported", () => {
      const code = [
        "export class Parent { foo() {} }",
        "class Child extends Parent { bar() {} }",
        "const c = new Child();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // Parent is exported — cannot merge
      const hasExport = folded.body.some(
        (s) => s.type === "ExportNamedDeclaration",
      );
      expect(hasExport).toBe(true);
    });

    it("does not merge when parent has two children (fork)", () => {
      const code = [
        "class Parent { foo() {} }",
        "class ChildA extends Parent { bar() {} }",
        "class ChildB extends Parent { baz() {} }",
        "new ChildA(); new ChildB();",
      ].join("\n");

      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // Fork — Parent has two children, cannot merge
      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(3);
    });

    it("returns program unchanged with no classes", () => {
      const code = "const x = 1; const y = 2;";
      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      expect(folded).toBe(ast);
    });

    it("returns empty program unchanged", () => {
      const ast = parseProgram("");
      const folded = foldClasses(ast);

      expect(folded).toBe(ast);
    });

    it("does not convert stateless class that is constructed", () => {
      const code = "class Utils { static format() {} }\nconst u = new Utils();";
      const ast = parseProgram(code);
      const folded = foldClasses(ast);

      // Utils is constructed — should not be converted
      const classDecls = folded.body.filter(
        (s) => s.type === "ClassDeclaration",
      );
      expect(classDecls.length).toBe(1);
    });
  });

  describe("minifier integration", () => {
    it("class folding runs as part of the minifier pipeline", () => {
      const { minify } = require("../../../src/minify/minifier.ts");

      const code = [
        "class A { foo() { return 1; } }",
        "class B extends A { bar() { return 2; } }",
        "const b = new B();",
      ].join("\n");

      const result = minify(code, { classFold: true });
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("class folding can be disabled", () => {
      const { minify } = require("../../../src/minify/minifier.ts");
      const code = "class A {}\nconst a = new A();";
      const result = minify(code, { classFold: false });
      expect(typeof result).toBe("string");
    });
  });
});

describe("class folding external references", () => {
  it("does not merge a class that is referenced through its prototype", () => {
    const code = [
      "class Component { render() { return null; } }",
      "Component.prototype.isSpecComponent = true;",
      "class PureComponent extends Component { render() { return 1; } }",
      "const p = new PureComponent();",
    ].join("\n");
    const ast = parseProgram(code);
    const folded = foldClasses(ast);
    const classDecls = folded.body.filter((s) => s.type === "ClassDeclaration");
    expect(classDecls.length).toBe(2);
  });

  it("ignores a shadowed parameter when deciding a class is referenced", () => {
    const { minify } = require("../../../src/minify/minifier.ts");
    const code = [
      "class Base {}",
      "class Child extends Base {}",
      "globalThis.__steamroller_shadow = Base => Base;",
      "globalThis.__steamroller_result = new Child() instanceof Child ? 'ok' : 'bad';",
    ].join("\n");

    const output = minify(code);
    const run = new Function(
      `${output}; return globalThis.__steamroller_result;`,
    );
    expect(run()).toBe("ok");
  });

  it("does not convert a stateless base class that is still extended", () => {
    const { minify } = require("../../../src/minify/minifier.ts");
    const code = [
      "class Base {}",
      "class Left extends Base {}",
      "class Right extends Base {}",
      "globalThis.__steamroller_shadow = Base => Base;",
      "globalThis.__steamroller_result = new Left() instanceof Base && new Right() instanceof Base;",
    ].join("\n");

    const output = minify(code);
    const run = new Function(
      `${output}; return globalThis.__steamroller_result;`,
    );
    expect(run()).toBe(true);
  });

  it("keeps the base class definition when minifying a prototype assignment", () => {
    const { minify } = require("../../../src/minify/minifier.ts");
    const code = [
      "class Component {",
      "  constructor(props) { this.props = props; }",
      "  render() { return null; }",
      "}",
      "Component.prototype.isSpecComponent = true;",
      "class PureComponent extends Component {",
      "  render() { return this.props.value; }",
      "}",
      "globalThis.__steamroller_result = new PureComponent({ value: 7 }).render();",
    ].join("\n");

    const output = minify(code);
    expect(output).toContain("prototype.isSpecComponent");

    const run = new Function(
      `${output}; return globalThis.__steamroller_result;`,
    );
    expect(run()).toBe(7);
  });
});
