/**
 * @module tests/unit/codegen/syntax-downlevel-roundtrip
 * @description Round-trip tests for syntax downleveling.
 * Builds source, downlevels it, then executes to verify
 * semantic equivalence between original and downleveled code.
 */

import { describe, expect, it } from "bun:test";
import { downlevelSyntax } from "../../../src/codegen/syntax-downlevel.js";

/**
 * Execute JS code and return the result of the last expression.
 * Uses Function constructor to avoid eval() CSP issues in tests.
 */
const execute = (code: string): unknown => {
  return new Function(code)();
};

describe("downlevel round-trip", () => {
  it("class fields: constructed object has correct property values", () => {
    const original = `
      class Foo { x = 42; y = "hello"; }
      return new Foo();
    `;
    const downleveled = downlevelSyntax(original, "es2020");

    const origResult = execute(original) as Record<string, unknown>;
    const dlResult = execute(downleveled) as Record<string, unknown>;

    expect(dlResult.x).toBe(origResult.x);
    expect(dlResult.y).toBe(origResult.y);
    expect(dlResult.x).toBe(42);
    expect(dlResult.y).toBe("hello");
  });

  it("logical assignment: variable has correct value", () => {
    const original = `
      let a = null;
      a ??= 10;
      let b = 0;
      b ||= 20;
      let c = 1;
      c &&= 30;
      return { a, b, c };
    `;
    const downleveled = downlevelSyntax(original, "es2021");

    const origResult = execute(original) as Record<string, number>;
    const dlResult = execute(downleveled) as Record<string, number>;

    expect(dlResult.a).toBe(origResult.a);
    expect(dlResult.b).toBe(origResult.b);
    expect(dlResult.c).toBe(origResult.c);
    expect(dlResult.a).toBe(10);
    expect(dlResult.b).toBe(20);
    expect(dlResult.c).toBe(30);
  });

  it("numeric separators: value equals plain number", () => {
    const original = `
      const x = 1_000_000;
      const y = 0xFF_FF;
      return { x, y };
    `;
    const downleveled = downlevelSyntax(original, "es2020");

    const origResult = execute(original) as Record<string, number>;
    const dlResult = execute(downleveled) as Record<string, number>;

    expect(dlResult.x).toBe(origResult.x);
    expect(dlResult.y).toBe(origResult.y);
    expect(dlResult.x).toBe(1000000);
    expect(dlResult.y).toBe(0xffff);
  });

  it("static fields: class has correct static property", () => {
    const original = `
      class Config { static debug = true; static version = 3; }
      return { debug: Config.debug, version: Config.version };
    `;
    const downleveled = downlevelSyntax(original, "es2020");

    const origResult = execute(original) as Record<string, unknown>;
    const dlResult = execute(downleveled) as Record<string, unknown>;

    expect(dlResult.debug).toBe(origResult.debug);
    expect(dlResult.version).toBe(origResult.version);
    expect(dlResult.debug).toBe(true);
    expect(dlResult.version).toBe(3);
  });

  it("combined: source using multiple features produces correct result", () => {
    const original = `
      class Counter {
        count = 0;
        static instances = 0;
        increment() { this.count++; }
      }
      const c = new Counter();
      c.increment();
      c.increment();
      let label;
      label ??= "default";
      const big = 1_000;
      return { count: c.count, label, big, instances: Counter.instances };
    `;
    const downleveled = downlevelSyntax(original, "es2020");

    const origResult = execute(original) as Record<string, unknown>;
    const dlResult = execute(downleveled) as Record<string, unknown>;

    expect(dlResult.count).toBe(origResult.count);
    expect(dlResult.label).toBe(origResult.label);
    expect(dlResult.big).toBe(origResult.big);
    expect(dlResult.count).toBe(2);
    expect(dlResult.label).toBe("default");
    expect(dlResult.big).toBe(1000);
  });

  it("derived class with fields and super", () => {
    const original = `
      class Base { base = 10; }
      class Child extends Base { child = 20; }
      const c = new Child();
      return { base: c.base, child: c.child };
    `;
    const downleveled = downlevelSyntax(original, "es2020");

    const origResult = execute(original) as Record<string, number>;
    const dlResult = execute(downleveled) as Record<string, number>;

    expect(dlResult.base).toBe(origResult.base);
    expect(dlResult.child).toBe(origResult.child);
    expect(dlResult.base).toBe(10);
    expect(dlResult.child).toBe(20);
  });
});
