/**
 * @module tests/unit/type-checker/strict-mode
 * @description Tests for the strict configuration option.
 */

import { describe, it, expect } from "bun:test";
import { normalizeInputOptions } from "../../../src/config/normalize-input.js";
import { parseCli } from "../../../src/cli/parse-cli.js";

describe("strict config option", () => {
  describe("normalize-input", () => {
    it("defaults to false when not specified", () => {
      const result = normalizeInputOptions({ input: "entry.ts" });
      expect(result.strict).toBe(false);
    });

    it("respects explicit true", () => {
      const result = normalizeInputOptions({
        input: "entry.ts",
        strict: true,
      });
      expect(result.strict).toBe(true);
    });

    it("respects explicit false", () => {
      const result = normalizeInputOptions({
        input: "entry.ts",
        strict: false,
      });
      expect(result.strict).toBe(false);
    });

    it("does not affect other options when enabled", () => {
      const result = normalizeInputOptions({
        input: "entry.ts",
        strict: true,
        treeshake: true,
      });
      expect(result.strict).toBe(true);
      expect(result.treeshake).not.toBe(false);
    });
  });

  describe("CLI --strict flag", () => {
    it("sets strict in inputOptions when --strict is passed", () => {
      const result = parseCli(["--strict", "-i", "entry.ts"]);
      expect(result.inputOptions.strict).toBe(true);
    });

    it("does not set strict when --strict is not passed", () => {
      const result = parseCli(["-i", "entry.ts"]);
      expect(result.inputOptions.strict).toBeUndefined();
    });
  });

  describe("validate known options", () => {
    it("does not warn for strict option", () => {
      expect(() =>
        normalizeInputOptions({
          input: "entry.ts",
          strict: true,
        }),
      ).not.toThrow();
    });
  });
});
