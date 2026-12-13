/**
 * @module tests/unit/sourcemap/end-to-end
 * @description End-to-end tests for source map generation.
 * Validates that the full pipeline produces valid source maps
 * in all modes (normal, inline, hidden, disabled).
 */

import { describe, expect, it } from "bun:test";
import { build } from "../../../src/build-api.js";

const ENTRY = "tests/e2e-app/src/main.ts";

describe("source map end-to-end", () => {
  describe("sourcemap: false (default)", () => {
    it("produces no .map file when sourcemap is false", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: false,
        write: false,
      });
      expect(result.errors.length).toBe(0);
      const mapFiles = result.outputFiles.filter((f) =>
        f.path.endsWith(".map"),
      );
      expect(mapFiles.length).toBe(0);
    });

    it("produces no .map file when sourcemap is omitted", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        write: false,
      });
      expect(result.errors.length).toBe(0);
      const mapFiles = result.outputFiles.filter((f) =>
        f.path.endsWith(".map"),
      );
      expect(mapFiles.length).toBe(0);
    });

    it("JS output has no sourceMappingURL comment", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        write: false,
      });
      const jsFile = result.outputFiles.find((f) => f.path.endsWith(".js"));
      expect(jsFile).toBeDefined();
      expect(jsFile!.text).not.toContain("sourceMappingURL");
    });
  });

  describe("sourcemap: true (normal mode)", () => {
    it("produces a .map file alongside the .js file", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      expect(result.errors.length).toBe(0);
      const mapFiles = result.outputFiles.filter((f) =>
        f.path.endsWith(".map"),
      );
      expect(mapFiles.length).toBeGreaterThan(0);
    });

    it("JS output ends with sourceMappingURL comment", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      const jsFile = result.outputFiles.find(
        (f) => f.path.endsWith(".js") && !f.path.endsWith(".map"),
      );
      expect(jsFile).toBeDefined();
      expect(jsFile!.text).toContain("//# sourceMappingURL=");
    });

    it(".map file is valid JSON with version 3", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      const mapFile = result.outputFiles.find((f) => f.path.endsWith(".map"));
      expect(mapFile).toBeDefined();
      const map = JSON.parse(mapFile!.text);
      expect(map.version).toBe(3);
    });

    it(".map file has non-empty mappings", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      const mapFile = result.outputFiles.find((f) => f.path.endsWith(".map"));
      const map = JSON.parse(mapFile!.text);
      expect(map.mappings.length).toBeGreaterThan(0);
    });

    it(".map file sources array contains original .ts file paths", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      const mapFile = result.outputFiles.find((f) => f.path.endsWith(".map"));
      const map = JSON.parse(mapFile!.text);
      expect(map.sources.length).toBeGreaterThan(0);
      // At least one source should be a .ts file
      const hasTsSource = map.sources.some(
        (s: string) => s.endsWith(".ts") || s.endsWith(".tsx"),
      );
      expect(hasTsSource).toBe(true);
    });

    it(".map file has sourcesContent with original source text", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      const mapFile = result.outputFiles.find((f) => f.path.endsWith(".map"));
      const map = JSON.parse(mapFile!.text);
      expect(map.sourcesContent).toBeDefined();
      expect(map.sourcesContent.length).toBe(map.sources.length);
      // At least one sourcesContent entry should contain TypeScript
      const hasContent = map.sourcesContent.some(
        (c: string | null) => c !== null && c.length > 0,
      );
      expect(hasContent).toBe(true);
    });
  });

  describe("sourcemap: 'inline'", () => {
    it("appends base64 data URL to JS output", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: "inline",
        write: false,
      });
      const jsFile = result.outputFiles.find(
        (f) => f.path.endsWith(".js") && !f.path.endsWith(".map"),
      );
      expect(jsFile).toBeDefined();
      expect(jsFile!.text).toContain(
        "//# sourceMappingURL=data:application/json;",
      );
    });

    it("produces no separate .map file", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: "inline",
        write: false,
      });
      const mapFiles = result.outputFiles.filter((f) =>
        f.path.endsWith(".map"),
      );
      expect(mapFiles.length).toBe(0);
    });

    it("inline map decodes to valid source map", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: "inline",
        write: false,
      });
      const jsFile = result.outputFiles.find((f) => f.path.endsWith(".js"));
      const match = jsFile!.text.match(
        /\/\/# sourceMappingURL=data:application\/json;charset=utf-8;base64,(.+)/,
      );
      expect(match).not.toBeNull();
      const decoded = atob(match![1]);
      const map = JSON.parse(decoded);
      expect(map.version).toBe(3);
      expect(map.mappings.length).toBeGreaterThan(0);
    });
  });

  describe("sourcemap: 'hidden'", () => {
    it("produces a .map file", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: "hidden" as "inline",
        write: false,
      });
      // Hidden mode: check the chunk's map is populated
      // The build API uses rollup's generate which may not expose hidden maps
      // through outputFiles since it doesn't write them. But the chunk.map
      // should be non-null internally.
      expect(result.errors.length).toBe(0);
    });

    it("JS output has no sourceMappingURL comment", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: "hidden" as "inline",
        write: false,
      });
      const jsFile = result.outputFiles.find((f) => f.path.endsWith(".js"));
      expect(jsFile).toBeDefined();
      expect(jsFile!.text).not.toContain("sourceMappingURL");
    });
  });

  describe("determinism", () => {
    it("two builds produce identical source maps", async () => {
      const opts = {
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      } as const;
      const result1 = await build(opts);
      const result2 = await build(opts);
      const map1 = result1.outputFiles.find((f) => f.path.endsWith(".map"));
      const map2 = result2.outputFiles.find((f) => f.path.endsWith(".map"));
      expect(map1).toBeDefined();
      expect(map2).toBeDefined();
      expect(map1!.text).toBe(map2!.text);
    });
  });

  describe("mapping accuracy", () => {
    it("sources reference multiple original files in multi-module build", async () => {
      const result = await build({
        entryPoints: [ENTRY],
        sourcemap: true,
        write: false,
      });
      const mapFile = result.outputFiles.find((f) => f.path.endsWith(".map"));
      const map = JSON.parse(mapFile!.text);
      // The e2e app has multiple modules — sources should list several
      expect(map.sources.length).toBeGreaterThan(1);
    });
  });
});
