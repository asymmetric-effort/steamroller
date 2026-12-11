import { describe, it, expect, beforeEach } from "bun:test";
import {
  formatDiagnostic,
  emitDiagnostic,
  getCollectedDiagnostics,
  clearDiagnostics,
  filterByLogLevel,
  getSRCode,
  DIAGNOSTIC_CODES,
} from "../../../src/diagnostics/formatter.js";
import type { Diagnostic } from "../../../src/diagnostics/formatter.js";

describe("diagnostics/formatter", () => {
  beforeEach(() => {
    clearDiagnostics();
  });

  describe("DIAGNOSTIC_CODES", () => {
    it("maps SR001 to EVAL", () => {
      expect(DIAGNOSTIC_CODES.SR001).toBe("EVAL");
    });

    it("has at least 15 codes", () => {
      expect(Object.keys(DIAGNOSTIC_CODES).length).toBeGreaterThanOrEqual(15);
    });
  });

  describe("getSRCode", () => {
    it("returns SR code for known string code", () => {
      expect(getSRCode("EVAL")).toBe("SR001");
    });

    it("returns input for unknown code", () => {
      expect(getSRCode("UNKNOWN_CODE")).toBe("UNKNOWN_CODE");
    });
  });

  describe("formatDiagnostic", () => {
    const diag: Diagnostic = {
      code: "SR001",
      severity: "warning",
      what: "Use of eval()",
      file: "src/app.ts",
      line: 10,
      column: 5,
      source: "    eval(code);",
      why: "eval prevents optimization",
      fix: "Use JSON.parse instead",
    };

    it("includes all five parts in plain mode", () => {
      const result = formatDiagnostic(diag, "plain");
      expect(result).toContain("warning");
      expect(result).toContain("[SR001]");
      expect(result).toContain("Use of eval()");
      expect(result).toContain("src/app.ts:10:5");
      expect(result).toContain("eval(code)");
      expect(result).toContain("Why:");
      expect(result).toContain("Fix:");
    });

    it("includes ANSI codes in terminal mode", () => {
      const result = formatDiagnostic(diag, "terminal");
      expect(result).toContain("\x1b[33m"); // yellow for warning
    });

    it("includes byte cost when present", () => {
      const withCost: Diagnostic = { ...diag, byteCost: 42 };
      const result = formatDiagnostic(withCost, "plain");
      expect(result).toContain("Byte cost: 42 bytes");
    });

    it("handles missing source gracefully", () => {
      const noSource: Diagnostic = {
        code: "SR010",
        severity: "error",
        what: "Unresolved import",
        file: "\0virtual:module",
        why: "Module not found",
        fix: "Check the import path",
      };
      const result = formatDiagnostic(noSource, "plain");
      expect(result).toContain("Unresolved import");
      expect(result).toContain("virtual:module");
      expect(result).not.toContain("undefined");
    });
  });

  describe("emitDiagnostic / getCollectedDiagnostics", () => {
    it("collects emitted diagnostics", () => {
      emitDiagnostic({
        code: "SR001",
        severity: "warning",
        what: "a",
        why: "b",
        fix: "c",
      });
      emitDiagnostic({
        code: "SR002",
        severity: "error",
        what: "d",
        why: "e",
        fix: "f",
      });
      expect(getCollectedDiagnostics()).toHaveLength(2);
    });

    it("sorts by file then line", () => {
      emitDiagnostic({
        code: "SR001",
        severity: "warning",
        what: "a",
        file: "b.ts",
        line: 5,
        why: "",
        fix: "",
      });
      emitDiagnostic({
        code: "SR002",
        severity: "warning",
        what: "b",
        file: "a.ts",
        line: 10,
        why: "",
        fix: "",
      });
      emitDiagnostic({
        code: "SR003",
        severity: "warning",
        what: "c",
        file: "a.ts",
        line: 1,
        why: "",
        fix: "",
      });
      const sorted = getCollectedDiagnostics();
      expect(sorted[0].file).toBe("a.ts");
      expect(sorted[0].line).toBe(1);
      expect(sorted[1].file).toBe("a.ts");
      expect(sorted[1].line).toBe(10);
      expect(sorted[2].file).toBe("b.ts");
    });
  });

  describe("clearDiagnostics", () => {
    it("clears all collected diagnostics", () => {
      emitDiagnostic({
        code: "SR001",
        severity: "warning",
        what: "a",
        why: "",
        fix: "",
      });
      clearDiagnostics();
      expect(getCollectedDiagnostics()).toHaveLength(0);
    });
  });

  describe("filterByLogLevel", () => {
    const diags: Diagnostic[] = [
      { code: "SR001", severity: "error", what: "err", why: "", fix: "" },
      { code: "SR002", severity: "warning", what: "warn", why: "", fix: "" },
      { code: "SR003", severity: "info", what: "info", why: "", fix: "" },
    ];

    it("quiet shows only errors", () => {
      expect(filterByLogLevel(diags, "quiet")).toHaveLength(1);
      expect(filterByLogLevel(diags, "quiet")[0].severity).toBe("error");
    });

    it("normal shows errors and warnings", () => {
      expect(filterByLogLevel(diags, "normal")).toHaveLength(2);
    });

    it("verbose shows all", () => {
      expect(filterByLogLevel(diags, "verbose")).toHaveLength(3);
    });
  });
});
