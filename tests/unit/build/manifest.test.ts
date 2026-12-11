/**
 * @module tests/unit/build/manifest
 * @description Tests for the build manifest writer.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import {
  writeBuildManifest,
  readBuildManifest,
  hashContent,
  isValidSeed,
  type BuildManifest,
} from "../../../src/build/manifest.js";
import { mkdirSync, rmSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("Build manifest", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `manifest-${Date.now()}-${Math.random()}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe("writeBuildManifest", () => {
    it("writes valid JSON manifest to disk", () => {
      const path = join(tempDir, "build-manifest.json");
      writeBuildManifest(path, 0, "1.0.0", [], tempDir);

      expect(existsSync(path)).toBe(true);
      const content = readFileSync(path, "utf-8");
      expect(() => JSON.parse(content)).not.toThrow();
    });

    it("manifest has correct schema", () => {
      const path = join(tempDir, "build-manifest.json");
      const manifest = writeBuildManifest(
        path,
        42,
        "1.0.0",
        [{ path: join(tempDir, "out.js"), content: "const x = 1;" }],
        tempDir,
      );

      expect(typeof manifest.seed).toBe("number");
      expect(manifest.seed).toBe(42);
      expect(typeof manifest.timestamp).toBe("string");
      expect(typeof manifest.version).toBe("string");
      expect(manifest.version).toBe("1.0.0");
      expect(Array.isArray(manifest.outputs)).toBe(true);
      expect(manifest.outputs[0].path).toBe("out.js");
      expect(typeof manifest.outputs[0].hash).toBe("string");
      expect(manifest.outputs[0].hash.length).toBe(64); // SHA-256 hex
    });

    it("timestamp is valid ISO 8601", () => {
      const path = join(tempDir, "build-manifest.json");
      const manifest = writeBuildManifest(path, 0, "1.0.0", [], tempDir);
      const date = new Date(manifest.timestamp);
      expect(date.getTime()).not.toBeNaN();
      // Should be within last 60 seconds
      expect(Date.now() - date.getTime()).toBeLessThan(60000);
    });

    it("creates directory if it doesn't exist", () => {
      const nestedPath = join(tempDir, "deep", "nested", "build-manifest.json");
      writeBuildManifest(nestedPath, 0, "1.0.0", [], tempDir);
      expect(existsSync(nestedPath)).toBe(true);
    });

    it("outputs list includes all files with hashes", () => {
      const path = join(tempDir, "build-manifest.json");
      const manifest = writeBuildManifest(
        path,
        0,
        "1.0.0",
        [
          { path: join(tempDir, "a.js"), content: "const a = 1;" },
          { path: join(tempDir, "b.js"), content: "const b = 2;" },
        ],
        tempDir,
      );

      expect(manifest.outputs.length).toBe(2);
      expect(manifest.outputs[0].path).toBe("a.js");
      expect(manifest.outputs[1].path).toBe("b.js");
    });

    it("overwrites on rebuild", () => {
      const path = join(tempDir, "build-manifest.json");
      writeBuildManifest(path, 1, "1.0.0", [], tempDir);
      writeBuildManifest(path, 2, "1.0.0", [], tempDir);

      const manifest = readBuildManifest(path);
      expect(manifest?.seed).toBe(2);
    });
  });

  describe("readBuildManifest", () => {
    it("reads existing manifest", () => {
      const path = join(tempDir, "build-manifest.json");
      writeBuildManifest(path, 7, "1.0.0", [], tempDir);

      const manifest = readBuildManifest(path);
      expect(manifest).not.toBeNull();
      expect(manifest!.seed).toBe(7);
    });

    it("returns null for non-existent file", () => {
      expect(readBuildManifest(join(tempDir, "nope.json"))).toBeNull();
    });
  });

  describe("hashContent", () => {
    it("produces consistent SHA-256 hex", () => {
      const h1 = hashContent("hello");
      const h2 = hashContent("hello");
      expect(h1).toBe(h2);
      expect(h1.length).toBe(64);
    });

    it("different content produces different hash", () => {
      expect(hashContent("a")).not.toBe(hashContent("b"));
    });
  });

  describe("isValidSeed", () => {
    it("accepts valid seeds", () => {
      expect(isValidSeed(0)).toBe(true);
      expect(isValidSeed(42)).toBe(true);
      expect(isValidSeed(1000)).toBe(true);
    });

    it("rejects invalid seeds", () => {
      expect(isValidSeed(NaN)).toBe(false);
      expect(isValidSeed(-1)).toBe(false);
      expect(isValidSeed(1.5)).toBe(false);
      expect(isValidSeed(Infinity)).toBe(false);
      expect(isValidSeed("42")).toBe(false);
      expect(isValidSeed(null)).toBe(false);
    });
  });
});
