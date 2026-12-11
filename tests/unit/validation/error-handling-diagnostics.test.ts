/**
 * @module tests/unit/validation/error-handling-diagnostics
 * @description Tests for error-handling diagnostics.
 * Tests follow the E6.4 test plan exactly.
 */

import { describe, it, expect } from "bun:test";
import { detectErrorHandlingIssues } from "../../../src/validation/error-handling-diagnostics.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

// ============================================================
// Happy path
// ============================================================

describe("Error-handling diagnostics", () => {
  describe("happy path", () => {
    it("detects empty catch block", () => {
      const ast = parseProgram("try { f(); } catch (e) {}");
      const diags = detectErrorHandlingIssues(ast, "test.ts");

      const emptyCatch = diags.filter((d) => d.pattern === "empty-catch");
      expect(emptyCatch.length).toBe(1);
      expect(emptyCatch[0].message).toContain("Empty");
      expect(emptyCatch[0].file).toBe("test.ts");
    });

    it("detects non-Error throw (string)", () => {
      const ast = parseProgram('throw "oops";');
      const diags = detectErrorHandlingIssues(ast, "test.ts");

      const nonError = diags.filter((d) => d.pattern === "non-error-throw");
      expect(nonError.length).toBe(1);
      expect(nonError[0].message).toContain("non-Error");
    });

    it("detects non-Error throw (number)", () => {
      const ast = parseProgram("throw 42;");
      const diags = detectErrorHandlingIssues(ast);

      expect(diags.some((d) => d.pattern === "non-error-throw")).toBe(true);
    });

    it("detects non-Error throw (null)", () => {
      const ast = parseProgram("throw null;");
      const diags = detectErrorHandlingIssues(ast);

      expect(diags.some((d) => d.pattern === "non-error-throw")).toBe(true);
    });

    it("detects return in finally", () => {
      const ast = parseProgram("try { f(); } finally { return 1; }");
      const diags = detectErrorHandlingIssues(ast, "test.ts");

      const retFinally = diags.filter((d) => d.pattern === "return-in-finally");
      expect(retFinally.length).toBe(1);
      expect(retFinally[0].message).toContain("suppresses");
    });

    it("detects throw in finally", () => {
      const ast = parseProgram(
        'try { f(); } finally { throw new Error("x"); }',
      );
      const diags = detectErrorHandlingIssues(ast, "test.ts");

      const throwFinally = diags.filter(
        (d) => d.pattern === "throw-in-finally",
      );
      expect(throwFinally.length).toBe(1);
      expect(throwFinally[0].message).toContain("replaces");
    });

    it("clean code — no warnings for proper catch", () => {
      const ast = parseProgram("try { f(); } catch (e) { console.error(e); }");
      const diags = detectErrorHandlingIssues(ast);

      const emptyCatch = diags.filter((d) => d.pattern === "empty-catch");
      expect(emptyCatch.length).toBe(0);
    });

    it("throw new Error passes", () => {
      const ast = parseProgram('throw new Error("msg");');
      const diags = detectErrorHandlingIssues(ast);

      expect(diags.filter((d) => d.pattern === "non-error-throw")).toHaveLength(
        0,
      );
    });

    it("proper finally passes", () => {
      const ast = parseProgram("try { f(); } finally { cleanup(); }");
      const diags = detectErrorHandlingIssues(ast);

      expect(
        diags.filter((d) => d.pattern === "return-in-finally"),
      ).toHaveLength(0);
      expect(
        diags.filter((d) => d.pattern === "throw-in-finally"),
      ).toHaveLength(0);
    });

    it("diagnostics include suggested fixes", () => {
      const ast = parseProgram("try { f(); } catch (e) {}");
      const diags = detectErrorHandlingIssues(ast);

      expect(diags[0].suggestedFix).toBeDefined();
      expect(diags[0].suggestedFix!.length).toBeGreaterThan(0);
    });
  });

  // ============================================================
  // Sad path
  // ============================================================

  describe("sad path", () => {
    it("nested try-catch — only inner empty catch flagged", () => {
      const ast = parseProgram(
        "try { try { f(); } catch (e) {} } catch (e) { handle(e); }",
      );
      const diags = detectErrorHandlingIssues(ast);

      const emptyCatch = diags.filter((d) => d.pattern === "empty-catch");
      expect(emptyCatch.length).toBe(1); // only inner
    });

    it("catch with re-throw is NOT flagged as empty", () => {
      const ast = parseProgram("try { f(); } catch (e) { throw e; }");
      const diags = detectErrorHandlingIssues(ast);

      expect(diags.filter((d) => d.pattern === "empty-catch")).toHaveLength(0);
      // throw e is an Identifier — benefit of the doubt, not flagged as non-Error
      expect(diags.filter((d) => d.pattern === "non-error-throw")).toHaveLength(
        0,
      );
    });

    it("return in nested function inside finally is NOT flagged", () => {
      const ast = parseProgram(
        "try { f(); } finally { const g = () => { return 1; }; g(); }",
      );
      const diags = detectErrorHandlingIssues(ast);

      // The return inside the arrow is NOT a return-in-finally
      expect(
        diags.filter((d) => d.pattern === "return-in-finally"),
      ).toHaveLength(0);
    });

    it("deeply nested finally — inner return flagged", () => {
      const ast = parseProgram(
        "try { } finally { try { } finally { return 1; } }",
      );
      const diags = detectErrorHandlingIssues(ast);

      const retFinally = diags.filter((d) => d.pattern === "return-in-finally");
      expect(retFinally.length).toBeGreaterThanOrEqual(1);
    });

    it("AST unchanged after diagnostics", () => {
      const code = 'try { f(); } catch (e) {} throw "oops";';
      const ast = parseProgram(code);
      const bodyBefore = ast.body.length;

      detectErrorHandlingIssues(ast);

      // AST should not be modified
      expect(ast.body.length).toBe(bodyBefore);
    });

    it("throw variable is not flagged (might be Error)", () => {
      const ast = parseProgram("const err = getError(); throw err;");
      const diags = detectErrorHandlingIssues(ast);

      // err is an Identifier — benefit of the doubt
      expect(diags.filter((d) => d.pattern === "non-error-throw")).toHaveLength(
        0,
      );
    });

    it("empty program produces no diagnostics", () => {
      const ast = parseProgram("");
      const diags = detectErrorHandlingIssues(ast);
      expect(diags.length).toBe(0);
    });
  });
});
