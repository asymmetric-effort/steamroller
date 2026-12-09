/**
 * @module tests/unit/harnesses/golden-output
 * @description Tests for the golden-output test harness.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { compareGolden } from "../../../harnesses/golden-output.js";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("golden-output harness", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `golden-test-${Date.now()}-${Math.random()}`);
    mkdirSync(tempDir, { recursive: true });
    delete process.env["UPDATE_SNAPSHOTS"];
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
    delete process.env["UPDATE_SNAPSHOTS"];
  });

  describe("when snapshot matches", () => {
    it("passes when actual bytes exactly match the snapshot", () => {
      const data = new Uint8Array([1, 2, 3, 4, 5]);
      const snapshotPath = join(tempDir, "match.snap");
      writeFileSync(snapshotPath, data);

      const result = compareGolden(snapshotPath, data);
      expect(result.passed).toBe(true);
      expect(result.firstDivergence).toBe(-1);
      expect(result.message).toContain("matches");
      expect(result.message).toContain("5 bytes");
    });

    it("passes for empty output when snapshot is also empty", () => {
      const data = new Uint8Array(0);
      const snapshotPath = join(tempDir, "empty.snap");
      writeFileSync(snapshotPath, data);

      const result = compareGolden(snapshotPath, data);
      expect(result.passed).toBe(true);
      expect(result.firstDivergence).toBe(-1);
    });

    it("passes for large identical outputs", () => {
      const data = new Uint8Array(10000);
      for (let i = 0; i < data.length; i++) data[i] = i % 256;
      const snapshotPath = join(tempDir, "large.snap");
      writeFileSync(snapshotPath, data);

      const result = compareGolden(snapshotPath, data);
      expect(result.passed).toBe(true);
    });
  });

  describe("when snapshot mismatches", () => {
    it("fails when actual bytes differ from snapshot", () => {
      const expected = new Uint8Array([1, 2, 3, 4, 5]);
      const actual = new Uint8Array([1, 2, 99, 4, 5]);
      const snapshotPath = join(tempDir, "mismatch.snap");
      writeFileSync(snapshotPath, expected);

      const result = compareGolden(snapshotPath, actual);
      expect(result.passed).toBe(false);
      expect(result.firstDivergence).toBe(2);
      expect(result.message).toContain("byte offset 2");
      expect(result.message).toContain("0x03");
      expect(result.message).toContain("0x63");
    });

    it("fails when actual is shorter than snapshot", () => {
      const expected = new Uint8Array([1, 2, 3, 4, 5]);
      const actual = new Uint8Array([1, 2, 3]);
      const snapshotPath = join(tempDir, "shorter.snap");
      writeFileSync(snapshotPath, expected);

      const result = compareGolden(snapshotPath, actual);
      expect(result.passed).toBe(false);
      expect(result.firstDivergence).toBe(3);
      expect(result.message).toContain("5 bytes");
      expect(result.message).toContain("3 bytes");
    });

    it("fails when actual is longer than snapshot", () => {
      const expected = new Uint8Array([1, 2]);
      const actual = new Uint8Array([1, 2, 3, 4]);
      const snapshotPath = join(tempDir, "longer.snap");
      writeFileSync(snapshotPath, expected);

      const result = compareGolden(snapshotPath, actual);
      expect(result.passed).toBe(false);
      expect(result.firstDivergence).toBe(2);
    });

    it("fails when first byte differs", () => {
      const expected = new Uint8Array([10, 20, 30]);
      const actual = new Uint8Array([99, 20, 30]);
      const snapshotPath = join(tempDir, "first.snap");
      writeFileSync(snapshotPath, expected);

      const result = compareGolden(snapshotPath, actual);
      expect(result.passed).toBe(false);
      expect(result.firstDivergence).toBe(0);
    });
  });

  describe("when no snapshot exists", () => {
    it("fails when snapshot file is missing and UPDATE_SNAPSHOTS is not set", () => {
      const actual = new Uint8Array([1, 2, 3]);
      const snapshotPath = join(tempDir, "nonexistent.snap");

      const result = compareGolden(snapshotPath, actual);
      expect(result.passed).toBe(false);
      expect(result.expected).toBeNull();
      expect(result.message).toContain("No snapshot found");
      expect(result.message).toContain("UPDATE_SNAPSHOTS=1");
    });

    it("creates snapshot when UPDATE_SNAPSHOTS=1 and no snapshot exists", () => {
      process.env["UPDATE_SNAPSHOTS"] = "1";
      const actual = new Uint8Array([10, 20, 30]);
      const snapshotPath = join(tempDir, "sub", "new.snap");

      const result = compareGolden(snapshotPath, actual);
      expect(result.passed).toBe(true);
      expect(result.message).toContain("created");
      expect(existsSync(snapshotPath)).toBe(true);
    });
  });

  describe("update mode", () => {
    it("overwrites existing snapshot when UPDATE_SNAPSHOTS=1", () => {
      const old = new Uint8Array([1, 2, 3]);
      const updated = new Uint8Array([4, 5, 6, 7]);
      const snapshotPath = join(tempDir, "update.snap");
      writeFileSync(snapshotPath, old);

      process.env["UPDATE_SNAPSHOTS"] = "1";
      const result = compareGolden(snapshotPath, updated);
      expect(result.passed).toBe(true);
      expect(result.message).toContain("updated");

      // Verify the file was overwritten
      delete process.env["UPDATE_SNAPSHOTS"];
      const result2 = compareGolden(snapshotPath, updated);
      expect(result2.passed).toBe(true);
    });
  });

  describe("result structure", () => {
    it("includes actual and expected bytes in result", () => {
      const expected = new Uint8Array([1, 2, 3]);
      const actual = new Uint8Array([1, 2, 3]);
      const snapshotPath = join(tempDir, "struct.snap");
      writeFileSync(snapshotPath, expected);

      const result = compareGolden(snapshotPath, actual);
      expect(result.actual).toEqual(actual);
      expect(result.expected).toEqual(expected);
    });
  });
});
