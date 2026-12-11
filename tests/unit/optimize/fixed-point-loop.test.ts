/**
 * @module tests/unit/optimize/fixed-point-loop
 * @description Tests for the seeded fixed-point optimization loop.
 */

import { describe, it, expect } from "bun:test";
import {
  runFixedPointLoop,
  type OptimizationPass,
  type FixedPointResult,
} from "../../../src/optimize/fixed-point-loop.js";
import { parse } from "../../../src/parser/parser.js";
import type { Program } from "../../../src/ast/types.js";

const parseProgram = (code: string): Program =>
  parse(code, { sourceType: "module" });

/** A pass that removes the last statement (simulating DCE). */
const removeLastPass: OptimizationPass = {
  name: "removeLast",
  transform: (program) => {
    if (program.body.length <= 1) return program;
    return Object.freeze({
      ...program,
      body: Object.freeze(program.body.slice(0, -1)),
      end:
        program.body.length > 1
          ? program.body[program.body.length - 2].end
          : program.start,
    });
  },
};

/** A no-op pass that returns the program unchanged. */
const noopPass: OptimizationPass = {
  name: "noop",
  transform: (program) => program,
};

/** A pass that always "improves" by decrementing end (for testing convergence). */
const shrinkPass: OptimizationPass = {
  name: "shrink",
  transform: (program) => {
    if (program.end <= program.start) return program;
    return Object.freeze({ ...program, end: program.end - 1 });
  },
};

describe("runFixedPointLoop", () => {
  describe("basic operation", () => {
    it("returns the program unchanged when no passes are provided", () => {
      const program = parseProgram("const x = 1;");
      const result = runFixedPointLoop(program, []);

      expect(result.program).toBe(program);
      expect(result.winningSeed).toBe(0);
      expect(result.totalIterations).toBe(0);
    });

    it("applies a single pass that reduces size", () => {
      const program = parseProgram("const x = 1;\nconst y = 2;\nconst z = 3;");
      const result = runFixedPointLoop(program, [removeLastPass]);

      expect(result.program.body.length).toBeLessThan(program.body.length);
      expect(result.totalIterations).toBeGreaterThan(0);
    });

    it("converges when no pass produces improvement", () => {
      const program = parseProgram("const x = 1;");
      const result = runFixedPointLoop(program, [noopPass]);

      expect(result.totalIterations).toBe(1); // one iteration, no improvement → stop
    });
  });

  describe("termination", () => {
    it("terminates at maxIterations cap", () => {
      const program = parseProgram("const x = 1;");
      const result = runFixedPointLoop(program, [shrinkPass], {
        maxIterations: 5,
      });

      expect(result.totalIterations).toBeLessThanOrEqual(5);
    });

    it("respects maxIterations even when passes keep improving", () => {
      // shrinkPass always reduces end, so it always "improves"
      const program = parseProgram("const x = 1; const y = 2; const z = 3;");
      const result = runFixedPointLoop(program, [shrinkPass], {
        maxIterations: 3,
        sizeEstimator: (p) => p.end - p.start,
      });

      expect(result.totalIterations).toBe(3);
    });
  });

  describe("multi-seed selection", () => {
    it("tries multiple seeds and selects the smallest result", () => {
      const program = parseProgram("const a = 1;\nconst b = 2;\nconst c = 3;");
      const result = runFixedPointLoop(program, [removeLastPass, noopPass], {
        seeds: 3,
      });

      expect(result.winningSeed).toBeGreaterThanOrEqual(0);
      expect(result.winningSeed).toBeLessThan(3);
      expect(result.finalSize).toBeGreaterThan(0);
    });

    it("records the winning seed value", () => {
      const program = parseProgram("const x = 1; const y = 2;");
      const result = runFixedPointLoop(program, [removeLastPass], {
        seeds: 5,
      });

      expect(typeof result.winningSeed).toBe("number");
      expect(result.winningSeed).toBeGreaterThanOrEqual(0);
    });
  });

  describe("determinism", () => {
    it("produces identical output for the same seed", () => {
      const program = parseProgram("const a = 1;\nconst b = 2;\nconst c = 3;");

      const result1 = runFixedPointLoop(program, [removeLastPass], {
        seeds: 1,
      });
      const result2 = runFixedPointLoop(program, [removeLastPass], {
        seeds: 1,
      });

      expect(result1.winningSeed).toBe(result2.winningSeed);
      expect(result1.finalSize).toBe(result2.finalSize);
      expect(result1.totalIterations).toBe(result2.totalIterations);
    });

    it("pass order is deterministic for the same seed", () => {
      let callOrder1: string[] = [];
      let callOrder2: string[] = [];

      const trackingPass = (
        name: string,
        order: string[],
      ): OptimizationPass => ({
        name,
        transform: (p) => {
          order.push(name);
          return p;
        },
      });

      const program = parseProgram("const x = 1;");

      runFixedPointLoop(
        program,
        [
          trackingPass("A", callOrder1),
          trackingPass("B", callOrder1),
          trackingPass("C", callOrder1),
        ],
        { seeds: 1, maxIterations: 1 },
      );

      runFixedPointLoop(
        program,
        [
          trackingPass("A", callOrder2),
          trackingPass("B", callOrder2),
          trackingPass("C", callOrder2),
        ],
        { seeds: 1, maxIterations: 1 },
      );

      expect(callOrder1).toEqual(callOrder2);
    });
  });

  describe("size estimation", () => {
    it("uses custom sizeEstimator when provided", () => {
      let estimatorCalled = false;
      const customEstimator = (p: Program): number => {
        estimatorCalled = true;
        return p.body.length * 100;
      };

      const program = parseProgram("const x = 1;");
      runFixedPointLoop(program, [noopPass], {
        sizeEstimator: customEstimator,
      });

      expect(estimatorCalled).toBe(true);
    });

    it("no wall-clock time budget influences selection", () => {
      // This test verifies the API: there is no timeout option
      const program = parseProgram("const x = 1;");
      const result = runFixedPointLoop(program, [noopPass], {
        maxIterations: 10,
        seeds: 3,
        // No timeout option exists — this is the invariant
      });

      expect(result).toBeDefined();
    });
  });

  describe("iterative implementation", () => {
    it("loop is purely iterative (no stack overflow for many iterations)", () => {
      const program = parseProgram("const x = 1; const y = 2; const z = 3;");

      // This should not stack overflow even with many iterations
      const result = runFixedPointLoop(program, [shrinkPass], {
        maxIterations: 1000,
        sizeEstimator: (p) => Math.max(1, p.end - p.start),
      });

      expect(result.totalIterations).toBeLessThanOrEqual(1000);
    });
  });
});
