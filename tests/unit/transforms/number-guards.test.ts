/**
 * @module tests/unit/transforms/number-guards
 * @description Tests for number guards — runtime and build-time.
 * Tests follow the E6.2 test plan exactly.
 */

import { describe, it, expect } from "bun:test";
import {
  __sr_checkNum,
  SteamrollerRangeError,
  detectBuildTimeNumberErrors,
} from "../../../src/transforms/number-guards.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

// ============================================================
// Happy path — runtime guards
// ============================================================

describe("Number guards — runtime (__sr_checkNum)", () => {
  describe("happy path", () => {
    it("NaN throws SteamrollerRangeError", () => {
      expect(() => __sr_checkNum(NaN)).toThrow(SteamrollerRangeError);
      expect(() => __sr_checkNum(NaN)).toThrow(/NaN/);
    });

    it("Infinity throws SteamrollerRangeError", () => {
      expect(() => __sr_checkNum(Infinity)).toThrow(SteamrollerRangeError);
      expect(() => __sr_checkNum(Infinity)).toThrow(/Infinity/);
    });

    it("-Infinity throws SteamrollerRangeError", () => {
      expect(() => __sr_checkNum(-Infinity)).toThrow(SteamrollerRangeError);
      expect(() => __sr_checkNum(-Infinity)).toThrow(/Infinity/);
    });

    it("unsafe integer throws in integer context", () => {
      expect(() => __sr_checkNum(2 ** 53 + 1, true)).toThrow(
        SteamrollerRangeError,
      );
      expect(() => __sr_checkNum(2 ** 53 + 1, true)).toThrow(/safe integer/);
    });

    it("safe integer passes", () => {
      expect(__sr_checkNum(42)).toBe(42);
    });

    it("safe float passes (non-integer context)", () => {
      expect(__sr_checkNum(3.14)).toBe(3.14);
    });

    it("large float passes in non-integer context", () => {
      expect(__sr_checkNum(1e300)).toBe(1e300);
    });

    it("zero passes", () => {
      expect(__sr_checkNum(0)).toBe(0);
    });

    it("negative number passes", () => {
      expect(__sr_checkNum(-42)).toBe(-42);
    });
  });

  // ============================================================
  // Sad path — runtime guards
  // ============================================================

  describe("sad path", () => {
    it("string throws type mismatch", () => {
      expect(() => __sr_checkNum("hello" as any)).toThrow(
        SteamrollerRangeError,
      );
      expect(() => __sr_checkNum("hello" as any)).toThrow(/string/);
    });

    it("undefined throws", () => {
      expect(() => __sr_checkNum(undefined as any)).toThrow(
        SteamrollerRangeError,
      );
      expect(() => __sr_checkNum(undefined as any)).toThrow(/undefined/);
    });

    it("null throws", () => {
      expect(() => __sr_checkNum(null as any)).toThrow(SteamrollerRangeError);
      expect(() => __sr_checkNum(null as any)).toThrow(/object/);
    });

    it("MAX_SAFE_INTEGER boundary — passes", () => {
      expect(__sr_checkNum(Number.MAX_SAFE_INTEGER, true)).toBe(
        Number.MAX_SAFE_INTEGER,
      );
    });

    it("MAX_SAFE_INTEGER + 1 throws in integer context", () => {
      expect(() => __sr_checkNum(Number.MAX_SAFE_INTEGER + 1, true)).toThrow(
        SteamrollerRangeError,
      );
    });

    it("MIN_SAFE_INTEGER boundary — passes", () => {
      expect(__sr_checkNum(Number.MIN_SAFE_INTEGER, true)).toBe(
        Number.MIN_SAFE_INTEGER,
      );
    });

    it("MIN_SAFE_INTEGER - 1 throws in integer context", () => {
      expect(() => __sr_checkNum(Number.MIN_SAFE_INTEGER - 1, true)).toThrow(
        SteamrollerRangeError,
      );
    });

    it("negative zero passes (valid number, not NaN/Infinity)", () => {
      expect(__sr_checkNum(-0)).toBe(-0);
    });
  });
});

// ============================================================
// Build-time NaN/Infinity detection
// ============================================================

describe("Number guards — build-time detection", () => {
  describe("happy path", () => {
    it("detects 0/0 as NaN at build time", () => {
      const ast = parseProgram("const x = 0 / 0;");
      const diags = detectBuildTimeNumberErrors(ast, "test.ts");

      expect(diags.length).toBe(1);
      expect(diags[0].kind).toBe("NaN");
      expect(diags[0].message).toContain("NaN");
      expect(diags[0].file).toBe("test.ts");
    });

    it("detects 1/0 as Infinity at build time", () => {
      const ast = parseProgram("const x = 1 / 0;");
      const diags = detectBuildTimeNumberErrors(ast, "test.ts");

      expect(diags.length).toBe(1);
      expect(diags[0].kind).toBe("Infinity");
      expect(diags[0].message).toContain("Infinity");
    });

    it("does not flag safe division", () => {
      const ast = parseProgram("const x = 10 / 2;");
      const diags = detectBuildTimeNumberErrors(ast);

      expect(diags.length).toBe(0);
    });

    it("does not flag non-division operations", () => {
      const ast = parseProgram("const x = 1 + 2;");
      const diags = detectBuildTimeNumberErrors(ast);

      expect(diags.length).toBe(0);
    });

    it("detects NaN in nested expressions", () => {
      const ast = parseProgram("const x = (0 / 0) + 1;");
      const diags = detectBuildTimeNumberErrors(ast);

      expect(diags.length).toBe(1);
      expect(diags[0].kind).toBe("NaN");
    });

    it("includes line/column in diagnostic", () => {
      const ast = parseProgram("const x = 0 / 0;");
      const diags = detectBuildTimeNumberErrors(ast, "test.ts");

      expect(diags[0].line).toBeGreaterThan(0);
      expect(diags[0].column).toBeGreaterThanOrEqual(0);
    });
  });

  describe("sad path", () => {
    it("empty program produces no diagnostics", () => {
      const ast = parseProgram("");
      const diags = detectBuildTimeNumberErrors(ast);
      expect(diags.length).toBe(0);
    });

    it("variable division is not flagged (dynamic)", () => {
      const ast = parseProgram("const x = a / b;");
      const diags = detectBuildTimeNumberErrors(ast);
      expect(diags.length).toBe(0);
    });
  });
});

describe("SteamrollerRangeError", () => {
  it("is an instance of RangeError", () => {
    const err = new SteamrollerRangeError("test");
    expect(err instanceof RangeError).toBe(true);
    expect(err.name).toBe("SteamrollerRangeError");
    expect(err.steamrollerGuard).toBe(true);
  });
});
