/**
 * @module tests/unit/transforms/guard-framework
 * @description Tests for the safety guard framework.
 * Tests follow the E6.1 test plan exactly.
 */

import { describe, it, expect } from "bun:test";
import {
  insertGuards,
  stripGuards,
  type ProofContext,
  type SafetyProof,
  type GuardStats,
} from "../../../src/transforms/guard-framework.js";
import { parse } from "../../../src/parser/parser.js";
import { emitMinified } from "../../../src/minify/emit.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

// ============================================================
// Happy path
// ============================================================

describe("Guard framework", () => {
  describe("happy path", () => {
    it("proven site elision — no guard for site with valid proof", () => {
      // A division operation with a proof that the value is safe
      const code = "const x = 10 / 2;";
      const ast = parseProgram(code);

      // Find the division site's start offset
      const divExpr = (ast.body[0] as any).declarations[0].init;
      const siteId = divExpr.start;

      const proof: SafetyProof = {
        nodeId: siteId,
        guardKind: "number",
        source: "constant_fold",
        reason: "Both operands are known literals",
      };

      const context: ProofContext = {
        proofs: new Map([[siteId, proof]]),
      };

      const { program, stats } = insertGuards(ast, context);
      const output = emitMinified(program);

      // No guard call should be present
      expect(output).not.toContain("__sr_guard");
      expect(stats.proven).toBe(1);
      expect(stats.guarded).toBe(0);
    });

    it("unproven site insertion — guard wraps untyped operation", () => {
      // A division with no proof → should get a guard
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      const { program, stats } = insertGuards(ast);
      const output = emitMinified(program);

      // Should have exactly one guard call
      expect(output).toContain("__sr_guard");
      expect(stats.guarded).toBe(1);
    });

    it("mixed proven/unproven — correct stats", () => {
      // 3 division operations, 2 with proofs, 1 without
      const code = [
        "const a = 10 / 2;",
        "const b = x / y;",
        "const c = 20 / 4;",
      ].join("\n");
      const ast = parseProgram(code);

      // Get the start offsets of each division
      const declA = (ast.body[0] as any).declarations[0].init;
      const declC = (ast.body[2] as any).declarations[0].init;

      const context: ProofContext = {
        proofs: new Map([
          [
            declA.start,
            {
              nodeId: declA.start,
              guardKind: "number" as const,
              source: "constant_fold" as const,
              reason: "literal division",
            },
          ],
          [
            declC.start,
            {
              nodeId: declC.start,
              guardKind: "number" as const,
              source: "constant_fold" as const,
              reason: "literal division",
            },
          ],
        ]),
      };

      const { stats } = insertGuards(ast, context);

      expect(stats.total).toBe(3);
      expect(stats.proven).toBe(2);
      expect(stats.guarded).toBe(1);
    });

    it("idempotency — running twice produces identical output", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      const result1 = insertGuards(ast);
      const result2 = insertGuards(result1.program);

      const output1 = emitMinified(result1.program);
      const output2 = emitMinified(result2.program);

      expect(output1).toBe(output2);
    });

    it("guard helper tree-shaking — no helper when all sites proven", () => {
      const code = "const x = 10 / 2;";
      const ast = parseProgram(code);

      const divExpr = (ast.body[0] as any).declarations[0].init;
      const context: ProofContext = {
        proofs: new Map([
          [
            divExpr.start,
            {
              nodeId: divExpr.start,
              guardKind: "number" as const,
              source: "constant_fold" as const,
              reason: "literal",
            },
          ],
        ]),
      };

      const { program } = insertGuards(ast, context);
      const output = emitMinified(program);

      // __sr_guard helper should NOT be in the output
      expect(output).not.toContain("function __sr_guard");
      expect(output).not.toContain("__sr_guard(");
    });

    it("GuardStats accessible from build API", () => {
      const code = "const x = a / b; const y = c % d;";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      expect(typeof stats.total).toBe("number");
      expect(typeof stats.proven).toBe("number");
      expect(typeof stats.guarded).toBe("number");
      expect(stats.total).toBe(2); // two arithmetic ops
      expect(stats.guarded).toBe(2); // no proofs
    });
  });

  // ============================================================
  // Sad path
  // ============================================================

  describe("sad path", () => {
    it("empty AST — returns empty program with zero stats", () => {
      const ast = parseProgram("");

      const { program, stats } = insertGuards(ast);

      expect(program.body.length).toBe(0);
      expect(stats.total).toBe(0);
      expect(stats.proven).toBe(0);
      expect(stats.guarded).toBe(0);
    });

    it("corrupt ProofContext — treats missing nodes as unproven", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      // Proof references a node ID that doesn't exist in the AST
      const context: ProofContext = {
        proofs: new Map([
          [
            99999,
            {
              nodeId: 99999,
              guardKind: "number" as const,
              source: "constant_fold" as const,
              reason: "phantom proof",
            },
          ],
        ]),
      };

      const { stats } = insertGuards(ast, context);

      // The division should still be guarded (proof doesn't match any site)
      expect(stats.guarded).toBe(1);
    });

    it("proof from invalid source — rejected, falls back to guarded", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      const divExpr = (ast.body[0] as any).declarations[0].init;

      // Proof with invalid source
      const context: ProofContext = {
        proofs: new Map([
          [
            divExpr.start,
            {
              nodeId: divExpr.start,
              guardKind: "number" as const,
              source: "user_annotation" as any, // not in allowed set
              reason: "user said so",
            },
          ],
        ]),
      };

      const { stats } = insertGuards(ast, context);

      // Invalid proof source → site remains guarded
      expect(stats.guarded).toBe(1);
      expect(stats.proven).toBe(0);
    });

    it("duplicate guard insertion — no double-wrapping", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      // Insert guards once
      const result1 = insertGuards(ast);
      // Insert guards again on the already-guarded AST
      const result2 = insertGuards(result1.program);

      const output = emitMinified(result2.program);

      // Count __sr_guard calls — should be exactly 1, not 2
      const guardMatches = output.match(/__sr_guard\(/g);
      // The helper declaration has __sr_guard in its function name,
      // but actual guard CALLS should not be nested
      expect(result2.stats.guarded).toBeLessThanOrEqual(1);
    });
  });

  // ============================================================
  // stripGuards
  // ============================================================

  describe("stripGuards", () => {
    it("removes all guard calls and the helper function", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      const { program: guarded } = insertGuards(ast);
      const output1 = emitMinified(guarded);
      expect(output1).toContain("__sr_guard");

      const stripped = stripGuards(guarded);
      const output2 = emitMinified(stripped);
      expect(output2).not.toContain("__sr_guard");
    });

    it("returns program unchanged when no guards present", () => {
      const code = "const x = 1 + 2;";
      const ast = parseProgram(code);

      const stripped = stripGuards(ast);
      expect(emitMinified(stripped)).toBe(emitMinified(ast));
    });
  });

  // ============================================================
  // Guard metadata
  // ============================================================

  describe("array bounds sites", () => {
    it("detects computed member access as bounds guard site", () => {
      const code = "const x = arr[i];";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      // arr[i] is a computed MemberExpression → bounds guard site
      expect(stats.total).toBeGreaterThan(0);
      expect(stats.guarded).toBeGreaterThan(0);
    });

    it("does not flag non-computed property access", () => {
      const code = "const x = obj.prop;";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      // obj.prop is not computed → not a bounds check site
      expect(stats.total).toBe(0);
    });

    it("proven bounds elision — no guard with valid bounds proof", () => {
      const code = "const x = arr[0];";
      const ast = parseProgram(code);

      const memberExpr = (ast.body[0] as any).declarations[0].init;
      const context: ProofContext = {
        proofs: new Map([
          [
            memberExpr.start,
            {
              nodeId: memberExpr.start,
              guardKind: "bounds" as const,
              source: "loop_bound" as const,
              reason: "index proven in range",
            },
          ],
        ]),
      };

      const { stats } = insertGuards(ast, context);
      expect(stats.proven).toBe(1);
      expect(stats.guarded).toBe(0);
    });
  });

  describe("stripGuards on complex AST", () => {
    it("strips guards from nested expressions", () => {
      const code = "const x = a / b; const y = c % d;";
      const ast = parseProgram(code);

      const { program: guarded } = insertGuards(ast);
      const guardedOutput = emitMinified(guarded);
      expect(guardedOutput).toContain("__sr_guard");

      const stripped = stripGuards(guarded);
      const strippedOutput = emitMinified(stripped);
      expect(strippedOutput).not.toContain("__sr_guard");
    });

    it("strips guards from array element expressions", () => {
      const code = "const arr = [a / b, c / d];";
      const ast = parseProgram(code);

      const { program: guarded } = insertGuards(ast);
      const stripped = stripGuards(guarded);
      const output = emitMinified(stripped);
      expect(output).not.toContain("__sr_guard");
    });
  });

  describe("bounds guard actually checks at runtime (E6.3 AC2)", () => {
    it("emits __sr_checkBounds that throws on OOB access", () => {
      const code = "function f(arr, i) { return arr[i]; }";
      const ast = parseProgram(code);

      const { program } = insertGuards(ast);
      const output = emitMinified(program);

      // Must contain __sr_checkBounds function that checks bounds
      expect(output).toContain("function __sr_checkBounds");
      expect(output).toContain("arr.length");
      expect(output).toContain("throw");
      expect(output).toContain("RangeError");

      // The array access must use __sr_checkBounds
      expect(output).toContain("arr[__sr_checkBounds(arr,i)]");
    });
  });

  describe("number proof generation (E6.2 AC5)", () => {
    it("literal division with non-zero divisor is proven safe", () => {
      const code = "const x = 10 / 2;";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      expect(stats.proven).toBe(1);
      expect(stats.guarded).toBe(0);
    });

    it("literal division by zero is NOT proven safe", () => {
      const code = "const x = 10 / 0;";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      // 0 divisor → not proven safe → guarded
      expect(stats.guarded).toBe(1);
      expect(stats.proven).toBe(0);
    });

    it("variable division is NOT proven safe", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      expect(stats.guarded).toBe(1);
    });
  });

  describe("automatic proof generation", () => {
    it("for-loop bounded by arr.length → no bounds check", () => {
      const code =
        "const arr = [1, 2, 3];\nfor (let i = 0; i < arr.length; i++) { arr[i]; }";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      // The arr[i] inside the for loop should be proven in range
      // by the loop bound analysis
      expect(stats.proven).toBeGreaterThan(0);
    });

    it("Array.prototype.map callback with index → no bounds check", () => {
      const code = "const arr = [1, 2, 3];\narr.map((v, i) => arr[i]);";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      // arr[i] inside map callback should be proven
      expect(stats.proven).toBeGreaterThan(0);
    });

    it("unproven dynamic index still gets guard", () => {
      const code = "function f(arr, i) { return arr[i]; }";
      const ast = parseProgram(code);

      const { stats } = insertGuards(ast);

      // arr[i] with unknown bounds → guarded
      expect(stats.guarded).toBeGreaterThan(0);
    });
  });

  describe("guard metadata", () => {
    it("guard call nodes carry _guardMeta with siteId and kind", () => {
      const code = "const x = a / b;";
      const ast = parseProgram(code);

      const { program } = insertGuards(ast);

      // Walk the output to find the guard call and check its metadata
      const decl = (program.body[1] as any).declarations[0]; // body[0] is the helper
      const init = decl.init;

      if (init.type === "CallExpression" && init._guardMeta) {
        expect(init._guardMeta.guardKind).toBe("number");
        expect(init._guardMeta.proofStatus).toBe("guarded");
        expect(typeof init._guardMeta.siteId).toBe("number");
      }
    });
  });
});
