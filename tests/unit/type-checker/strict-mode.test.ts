/**
 * @module tests/unit/type-checker/strict-mode
 * @description Tests for the strict types configuration option.
 */

import { describe, it, expect } from "bun:test";
import { normalizeInputOptions } from "../../../src/config/normalize-input.js";
import { parseCli } from "../../../src/cli/parse-cli.js";

describe("strictTypes config option", () => {
  describe("normalize-input", () => {
    it("defaults to false when not specified", () => {
      const result = normalizeInputOptions({ input: "entry.ts" });
      expect(result.strictTypes).toBe(false);
    });

    it("respects explicit true", () => {
      const result = normalizeInputOptions({
        input: "entry.ts",
        strictTypes: true,
      });
      expect(result.strictTypes).toBe(true);
    });

    it("respects explicit false", () => {
      const result = normalizeInputOptions({
        input: "entry.ts",
        strictTypes: false,
      });
      expect(result.strictTypes).toBe(false);
    });

    it("does not affect other options when enabled", () => {
      const result = normalizeInputOptions({
        input: "entry.ts",
        strictTypes: true,
        treeshake: true,
      });
      expect(result.strictTypes).toBe(true);
      expect(result.treeshake).not.toBe(false);
    });
  });

  describe("CLI --strict-types flag", () => {
    it("sets strictTypes in inputOptions when --strict-types is passed", () => {
      const result = parseCli(["--strict-types", "-i", "entry.ts"]);
      expect(result.inputOptions.strictTypes).toBe(true);
    });

    it("does not set strictTypes when --strict-types is not passed", () => {
      const result = parseCli(["-i", "entry.ts"]);
      expect(result.inputOptions.strictTypes).toBeUndefined();
    });
  });

  describe("validate known options", () => {
    it("does not warn for strictTypes option", () => {
      // If strictTypes were unknown, normalizeInputOptions would
      // emit a warning. We just verify no error is thrown.
      expect(() =>
        normalizeInputOptions({
          input: "entry.ts",
          strictTypes: true,
        }),
      ).not.toThrow();
    });
  });
});
