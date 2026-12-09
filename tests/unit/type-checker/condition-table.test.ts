/**
 * @module tests/unit/type-checker/condition-table
 * @description Tests for the condition table — the single source of truth
 * for condition severities in default and strict modes.
 */

import { describe, it, expect } from "bun:test";
import {
  CONDITION_TABLE,
  getConditionSeverity,
  getConditionCodes,
  getConditionEntry,
} from "../../../src/type-checker/condition-table.js";
import type { ConditionEntry } from "../../../src/type-checker/condition-table.js";

/** The authoritative list of condition codes from the spec (section 5). */
const SPEC_CONDITION_CODES = [
  "STRICT_ANY",
  "STRICT_CAST",
  "STRICT_UNCHECKED",
  "STRICT_NON_NULL_ASSERTION",
  "STRICT_TS_IGNORE",
];

describe("condition table", () => {
  describe("table structure", () => {
    it("has at least one entry", () => {
      expect(CONDITION_TABLE.length).toBeGreaterThan(0);
    });

    it("every entry has a code, description, defaultSeverity, and strictSeverity", () => {
      for (const entry of CONDITION_TABLE) {
        expect(typeof entry.code).toBe("string");
        expect(entry.code.length).toBeGreaterThan(0);
        expect(typeof entry.description).toBe("string");
        expect(entry.description.length).toBeGreaterThan(0);
        expect(["warning", "error", "off"]).toContain(entry.defaultSeverity);
        expect(["warning", "error", "off"]).toContain(entry.strictSeverity);
      }
    });

    it("has no duplicate codes", () => {
      const codes = CONDITION_TABLE.map((e) => e.code);
      const unique = new Set(codes);
      expect(unique.size).toBe(codes.length);
    });

    it("every code starts with STRICT_", () => {
      for (const entry of CONDITION_TABLE) {
        expect(entry.code).toMatch(/^STRICT_/);
      }
    });
  });

  describe("spec compliance", () => {
    it("contains all condition codes from the spec", () => {
      const tableCodes = getConditionCodes();
      for (const specCode of SPEC_CONDITION_CODES) {
        expect(tableCodes).toContain(specCode);
      }
    });

    it("does not contain codes not in the spec", () => {
      const tableCodes = getConditionCodes();
      for (const code of tableCodes) {
        expect(SPEC_CONDITION_CODES).toContain(code);
      }
    });

    it("table has exactly the same number of entries as the spec", () => {
      expect(CONDITION_TABLE.length).toBe(SPEC_CONDITION_CODES.length);
    });
  });

  describe("severity rules", () => {
    it("all conditions are warnings in default mode", () => {
      for (const entry of CONDITION_TABLE) {
        expect(entry.defaultSeverity).toBe("warning");
      }
    });

    it("all conditions are errors in strict mode", () => {
      for (const entry of CONDITION_TABLE) {
        expect(entry.strictSeverity).toBe("error");
      }
    });
  });

  describe("getConditionSeverity", () => {
    it("returns warning for STRICT_ANY in default mode", () => {
      expect(getConditionSeverity("STRICT_ANY", false)).toBe("warning");
    });

    it("returns error for STRICT_ANY in strict mode", () => {
      expect(getConditionSeverity("STRICT_ANY", true)).toBe("error");
    });

    it("returns warning for STRICT_CAST in default mode", () => {
      expect(getConditionSeverity("STRICT_CAST", false)).toBe("warning");
    });

    it("returns error for STRICT_CAST in strict mode", () => {
      expect(getConditionSeverity("STRICT_CAST", true)).toBe("error");
    });

    it("returns warning for STRICT_UNCHECKED in default mode", () => {
      expect(getConditionSeverity("STRICT_UNCHECKED", false)).toBe("warning");
    });

    it("returns error for STRICT_UNCHECKED in strict mode", () => {
      expect(getConditionSeverity("STRICT_UNCHECKED", true)).toBe("error");
    });

    it("returns warning for STRICT_NON_NULL_ASSERTION in default mode", () => {
      expect(getConditionSeverity("STRICT_NON_NULL_ASSERTION", false)).toBe(
        "warning",
      );
    });

    it("returns error for STRICT_NON_NULL_ASSERTION in strict mode", () => {
      expect(getConditionSeverity("STRICT_NON_NULL_ASSERTION", true)).toBe(
        "error",
      );
    });

    it("returns warning for STRICT_TS_IGNORE in default mode", () => {
      expect(getConditionSeverity("STRICT_TS_IGNORE", false)).toBe("warning");
    });

    it("returns error for STRICT_TS_IGNORE in strict mode", () => {
      expect(getConditionSeverity("STRICT_TS_IGNORE", true)).toBe("error");
    });

    it("throws for unknown condition code", () => {
      expect(() => getConditionSeverity("NONEXISTENT_CODE", false)).toThrow(
        /Unknown condition code/,
      );
    });

    it("throws for empty string condition code", () => {
      expect(() => getConditionSeverity("", false)).toThrow(
        /Unknown condition code/,
      );
    });

    it("error message for unknown code includes the code", () => {
      try {
        getConditionSeverity("BOGUS_CODE", true);
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain("BOGUS_CODE");
      }
    });

    it("error message suggests adding to CONDITION_TABLE", () => {
      try {
        getConditionSeverity("MISSING", false);
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain("CONDITION_TABLE");
      }
    });
  });

  describe("getConditionCodes", () => {
    it("returns an array of strings", () => {
      const codes = getConditionCodes();
      expect(Array.isArray(codes)).toBe(true);
      for (const code of codes) {
        expect(typeof code).toBe("string");
      }
    });

    it("returns the same number of codes as table entries", () => {
      expect(getConditionCodes().length).toBe(CONDITION_TABLE.length);
    });
  });

  describe("getConditionEntry", () => {
    it("returns the entry for a valid code", () => {
      const entry = getConditionEntry("STRICT_ANY");
      expect(entry).toBeDefined();
      expect(entry!.code).toBe("STRICT_ANY");
      expect(entry!.description).toContain("any");
    });

    it("returns undefined for an unknown code", () => {
      expect(getConditionEntry("NONEXISTENT")).toBeUndefined();
    });

    it("returns entry with correct fields for each table entry", () => {
      for (const expected of CONDITION_TABLE) {
        const entry = getConditionEntry(expected.code) as ConditionEntry;
        expect(entry.code).toBe(expected.code);
        expect(entry.description).toBe(expected.description);
        expect(entry.defaultSeverity).toBe(expected.defaultSeverity);
        expect(entry.strictSeverity).toBe(expected.strictSeverity);
      }
    });
  });
});
