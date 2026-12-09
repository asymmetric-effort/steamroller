/**
 * @module tests/unit/harnesses/reproducibility
 * @description Tests for the reproducibility test harness.
 */

import { describe, it, expect } from "bun:test";
import { checkReproducibility } from "../../../harnesses/reproducibility.js";

describe("reproducibility harness", () => {
  describe("when builds are identical", () => {
    it("passes when both builds produce the same bytes", () => {
      const data = new Uint8Array([1, 2, 3, 4, 5]);
      const result = checkReproducibility(data, new Uint8Array(data));
      expect(result.passed).toBe(true);
      expect(result.firstMismatch).toBe(-1);
      expect(result.message).toContain("passed");
      expect(result.message).toContain("5 bytes");
    });

    it("passes for empty builds", () => {
      const result = checkReproducibility(new Uint8Array(0), new Uint8Array(0));
      expect(result.passed).toBe(true);
      expect(result.firstMismatch).toBe(-1);
    });

    it("passes for large identical builds", () => {
      const data = new Uint8Array(50000);
      for (let i = 0; i < data.length; i++) data[i] = i % 256;
      const copy = new Uint8Array(data);
      const result = checkReproducibility(data, copy);
      expect(result.passed).toBe(true);
    });

    it("passes for single-byte identical builds", () => {
      const result = checkReproducibility(
        new Uint8Array([42]),
        new Uint8Array([42]),
      );
      expect(result.passed).toBe(true);
    });
  });

  describe("when builds differ", () => {
    it("fails when bytes differ at a specific offset", () => {
      const first = new Uint8Array([1, 2, 3, 4, 5]);
      const second = new Uint8Array([1, 2, 99, 4, 5]);
      const result = checkReproducibility(first, second);
      expect(result.passed).toBe(false);
      expect(result.firstMismatch).toBe(2);
      expect(result.message).toContain("byte offset 2");
      expect(result.message).toContain("0x03");
      expect(result.message).toContain("0x63");
    });

    it("fails when first bytes differ", () => {
      const first = new Uint8Array([10, 20, 30]);
      const second = new Uint8Array([99, 20, 30]);
      const result = checkReproducibility(first, second);
      expect(result.passed).toBe(false);
      expect(result.firstMismatch).toBe(0);
    });

    it("fails when last bytes differ", () => {
      const first = new Uint8Array([1, 2, 3]);
      const second = new Uint8Array([1, 2, 99]);
      const result = checkReproducibility(first, second);
      expect(result.passed).toBe(false);
      expect(result.firstMismatch).toBe(2);
    });

    it("fails when lengths differ (first shorter)", () => {
      const first = new Uint8Array([1, 2]);
      const second = new Uint8Array([1, 2, 3, 4]);
      const result = checkReproducibility(first, second);
      expect(result.passed).toBe(false);
      expect(result.firstMismatch).toBe(2);
      expect(result.message).toContain("different lengths");
      expect(result.message).toContain("2 bytes");
      expect(result.message).toContain("4 bytes");
    });

    it("fails when lengths differ (second shorter)", () => {
      const first = new Uint8Array([1, 2, 3, 4, 5]);
      const second = new Uint8Array([1, 2]);
      const result = checkReproducibility(first, second);
      expect(result.passed).toBe(false);
      expect(result.firstMismatch).toBe(2);
    });

    it("fails when one build is empty", () => {
      const result = checkReproducibility(
        new Uint8Array([1]),
        new Uint8Array(0),
      );
      expect(result.passed).toBe(false);
      expect(result.firstMismatch).toBe(0);
    });
  });

  describe("result structure", () => {
    it("includes both build outputs in result", () => {
      const first = new Uint8Array([1, 2, 3]);
      const second = new Uint8Array([1, 2, 3]);
      const result = checkReproducibility(first, second);
      expect(result.firstBuild).toEqual(first);
      expect(result.secondBuild).toEqual(second);
    });

    it("message contains byte count on success", () => {
      const data = new Uint8Array([10, 20, 30]);
      const result = checkReproducibility(data, new Uint8Array(data));
      expect(result.message).toContain("3 bytes");
      expect(result.message).toContain("identical");
    });
  });
});
