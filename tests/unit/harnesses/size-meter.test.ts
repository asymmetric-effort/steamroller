/**
 * @module tests/unit/harnesses/size-meter
 * @description Tests for the size-meter test harness.
 */

import { describe, it, expect } from "bun:test";
import { measureSize } from "../../../harnesses/size-meter.js";

describe("size-meter harness", () => {
  describe("size measurement", () => {
    it("reports raw and compressed sizes for non-empty input", () => {
      const data = new Uint8Array(1000);
      for (let i = 0; i < data.length; i++) data[i] = i % 256;
      const result = measureSize(data);
      expect(result.rawSize).toBe(1000);
      expect(result.compressedSize).toBeGreaterThan(0);
      expect(result.compressedSize).toBeLessThan(result.rawSize);
      expect(result.passed).toBe(true);
      expect(result.message).toContain("1000 bytes");
    });

    it("reports sizes for empty input", () => {
      const result = measureSize(new Uint8Array(0));
      expect(result.rawSize).toBe(0);
      expect(result.compressedSize).toBeGreaterThan(0); // gzip header
      expect(result.passed).toBe(true);
    });

    it("reports sizes for small input", () => {
      const data = new TextEncoder().encode("hello world");
      const result = measureSize(data);
      expect(result.rawSize).toBe(11);
      expect(result.compressedSize).toBeGreaterThan(0);
      expect(result.passed).toBe(true);
    });

    it("compresses repetitive data well", () => {
      const data = new Uint8Array(10000);
      data.fill(65); // all 'A's
      const result = measureSize(data);
      expect(result.rawSize).toBe(10000);
      expect(result.compressedSize).toBeLessThan(100); // highly compressible
    });
  });

  describe("threshold checking", () => {
    it("passes when compressed size is within threshold", () => {
      const data = new Uint8Array(100);
      const result = measureSize(data, 10000); // generous threshold
      expect(result.passed).toBe(true);
      expect(result.threshold).toBe(10000);
      expect(result.message).toContain("passed");
      expect(result.message).toContain("remaining");
    });

    it("passes when compressed size exactly equals threshold", () => {
      const data = new Uint8Array(100);
      const measured = measureSize(data);
      // Set threshold to exact compressed size
      const result = measureSize(data, measured.compressedSize);
      expect(result.passed).toBe(true);
    });

    it("fails when compressed size exceeds threshold", () => {
      const data = new Uint8Array(1000);
      for (let i = 0; i < data.length; i++) data[i] = i % 256;
      const result = measureSize(data, 1); // impossibly small threshold
      expect(result.passed).toBe(false);
      expect(result.threshold).toBe(1);
      expect(result.message).toContain("exceeded");
      expect(result.message).toContain("Over budget by");
    });

    it("passes with no threshold specified", () => {
      const data = new Uint8Array(5000);
      const result = measureSize(data);
      expect(result.passed).toBe(true);
      expect(result.threshold).toBeUndefined();
    });
  });

  describe("result structure", () => {
    it("includes all required fields", () => {
      const data = new Uint8Array([1, 2, 3]);
      const result = measureSize(data, 1000);
      expect(typeof result.passed).toBe("boolean");
      expect(typeof result.rawSize).toBe("number");
      expect(typeof result.compressedSize).toBe("number");
      expect(result.threshold).toBe(1000);
      expect(typeof result.message).toBe("string");
    });

    it("message includes raw size, compressed size, and threshold on failure", () => {
      const data = new Uint8Array(1000);
      for (let i = 0; i < data.length; i++) data[i] = i % 256;
      const result = measureSize(data, 1);
      expect(result.message).toContain("Raw size:");
      expect(result.message).toContain("Compressed size:");
      expect(result.message).toContain("Threshold:");
      expect(result.message).toContain("Over budget by:");
    });

    it("message includes remaining budget on success", () => {
      const data = new Uint8Array(100);
      const result = measureSize(data, 100000);
      expect(result.message).toContain("remaining");
    });
  });
});
