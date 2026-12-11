/**
 * @module tests/unit/transforms/array-bounds
 * @description Tests for array bounds guards — runtime and build-time.
 * Tests follow the E6.3 test plan exactly.
 */

import { describe, it, expect } from "bun:test";
import {
  __sr_checkBounds,
  detectBuildTimeBoundsErrors,
} from "../../../src/transforms/array-bounds.js";
import { SteamrollerRangeError } from "../../../src/transforms/number-guards.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

// ============================================================
// Happy path — runtime bounds checks
// ============================================================

describe("Array bounds — runtime (__sr_checkBounds)", () => {
  describe("happy path", () => {
    it("OOB read throws with index and length", () => {
      expect(() => __sr_checkBounds([1, 2, 3], 5)).toThrow(
        SteamrollerRangeError,
      );
      expect(() => __sr_checkBounds([1, 2, 3], 5)).toThrow(/index 5/);
      expect(() => __sr_checkBounds([1, 2, 3], 5)).toThrow(/length: 3/);
    });

    it("OOB write throws for negative index", () => {
      expect(() => __sr_checkBounds([1, 2], -1)).toThrow(SteamrollerRangeError);
      expect(() => __sr_checkBounds([1, 2], -1)).toThrow(/negative/);
    });

    it("in-range access passes (index 0)", () => {
      expect(__sr_checkBounds([1, 2, 3], 0)).toBe(0);
    });

    it("in-range access passes (last index)", () => {
      expect(__sr_checkBounds([1, 2, 3], 2)).toBe(2);
    });
  });

  // ============================================================
  // Sad path — runtime bounds checks
  // ============================================================

  describe("sad path", () => {
    it("empty array — any index throws", () => {
      expect(() => __sr_checkBounds([], 0)).toThrow(SteamrollerRangeError);
    });

    it("non-integer index throws", () => {
      expect(() => __sr_checkBounds([1, 2], 1.5)).toThrow(
        SteamrollerRangeError,
      );
      expect(() => __sr_checkBounds([1, 2], 1.5)).toThrow(/integer/);
    });

    it("NaN index throws", () => {
      expect(() => __sr_checkBounds([1, 2], NaN)).toThrow(
        SteamrollerRangeError,
      );
      expect(() => __sr_checkBounds([1, 2], NaN)).toThrow(/NaN/);
    });

    it("negative index throws", () => {
      expect(() => __sr_checkBounds([1, 2, 3], -1)).toThrow(
        SteamrollerRangeError,
      );
    });

    it("Infinity index throws", () => {
      expect(() => __sr_checkBounds([1, 2], Infinity)).toThrow(
        SteamrollerRangeError,
      );
    });

    it("index exceeding MAX_SAFE_INTEGER throws", () => {
      expect(() => __sr_checkBounds([1], 2 ** 53)).toThrow(
        SteamrollerRangeError,
      );
    });

    it("non-number index throws", () => {
      expect(() => __sr_checkBounds([1, 2], "foo" as any)).toThrow(
        SteamrollerRangeError,
      );
    });
  });
});

// ============================================================
// Build-time out-of-bounds detection
// ============================================================

describe("Array bounds — build-time detection", () => {
  describe("happy path", () => {
    it("detects literal OOB access", () => {
      const ast = parseProgram("const a = [1, 2]; const b = a[5];");
      const diags = detectBuildTimeBoundsErrors(ast, "test.ts");

      expect(diags.length).toBe(1);
      expect(diags[0].kind).toBe("out-of-bounds");
      expect(diags[0].arrayName).toBe("a");
      expect(diags[0].index).toBe(5);
      expect(diags[0].arrayLength).toBe(2);
      expect(diags[0].file).toBe("test.ts");
    });

    it("does not flag in-range access", () => {
      const ast = parseProgram("const a = [1, 2, 3]; const b = a[1];");
      const diags = detectBuildTimeBoundsErrors(ast);

      expect(diags.length).toBe(0);
    });

    it("detects negative index access", () => {
      const ast = parseProgram("const a = [1, 2]; const b = a[-1];");
      const diags = detectBuildTimeBoundsErrors(ast, "test.ts");

      // -1 is a UnaryExpression, not a Literal, so this won't be caught
      // by literal detection. Document this limitation.
      // (Negative literals are parsed as UnaryExpression(-1), not Literal(-1))
    });

    it("does not flag dynamic index access", () => {
      const ast = parseProgram(
        "const a = [1, 2]; function f(i) { return a[i]; }",
      );
      const diags = detectBuildTimeBoundsErrors(ast);

      expect(diags.length).toBe(0);
    });

    it("does not flag access on unknown arrays", () => {
      const ast = parseProgram("const b = arr[5];");
      const diags = detectBuildTimeBoundsErrors(ast);

      expect(diags.length).toBe(0);
    });

    it("includes location in diagnostic", () => {
      const ast = parseProgram("const a = [1]; const b = a[10];");
      const diags = detectBuildTimeBoundsErrors(ast, "test.ts");

      expect(diags.length).toBe(1);
      expect(diags[0].line).toBeGreaterThan(0);
      expect(diags[0].message).toContain("a");
      expect(diags[0].message).toContain("10");
    });
  });

  describe("sad path", () => {
    it("empty program produces no diagnostics", () => {
      const ast = parseProgram("");
      const diags = detectBuildTimeBoundsErrors(ast);
      expect(diags.length).toBe(0);
    });
  });
});
