/**
 * Integration tests for multiple output formats from the same build.
 *
 * Verifies that a single rollup() build can generate output multiple times
 * with different formats, producing correct results for each.
 */
import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rollup } from "../../src/steamroller.js";

describe("multiple output formats from same build", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "steamroller-multiformat-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("generates ES and IIFE from the same build", async () => {
    const indexPath = join(tempDir, "index.ts");
    await writeFile(
      indexPath,
      "export const value = 42;\nexport const name = 'multi';\n",
    );

    const build = await rollup({ input: indexPath });

    const esOutput = await build.generate({ format: "es" });
    const iifeOutput = await build.generate({ format: "iife", name: "MyLib" });

    const esChunk = esOutput.output[0];
    const iifeChunk = iifeOutput.output[0];

    if (esChunk.type === "chunk" && iifeChunk.type === "chunk") {
      // ES format should have export statements
      expect(esChunk.code).toContain("export");
      expect(esChunk.code).toContain("42");

      // IIFE format should have 'use strict' and self-executing function
      expect(iifeChunk.code).toContain("'use strict'");
      expect(iifeChunk.code).toContain("42");

      // Both should contain the same values
      expect(esChunk.code).toContain("multi");
      expect(iifeChunk.code).toContain("multi");

      // Exports metadata should match
      expect(esChunk.exports).toContain("value");
      expect(esChunk.exports).toContain("name");
      expect(iifeChunk.exports).toContain("value");
      expect(iifeChunk.exports).toContain("name");
    }
    await build.close();
  });

  it("generates with different banners per format", async () => {
    const indexPath = join(tempDir, "index.ts");
    await writeFile(indexPath, "export const x = 1;\n");

    const build = await rollup({ input: indexPath });

    const esOutput = await build.generate({
      format: "es",
      banner: "/* ES Module */",
    });
    const iifeOutput = await build.generate({
      format: "iife",
      name: "MyLib",
      banner: "/* IIFE */",
    });

    const esChunk = esOutput.output[0];
    const iifeChunk = iifeOutput.output[0];

    if (esChunk.type === "chunk" && iifeChunk.type === "chunk") {
      expect(esChunk.code).toContain("/* ES Module */");
      expect(esChunk.code).not.toContain("/* IIFE */");
      expect(iifeChunk.code).toContain("/* IIFE */");
      expect(iifeChunk.code).not.toContain("/* ES Module */");
    }
    await build.close();
  });

  it("generates consistent module IDs across formats", async () => {
    const helperPath = join(tempDir, "helper.ts");
    await writeFile(helperPath, "export const h = 'helper';\n");

    const indexPath = join(tempDir, "index.ts");
    await writeFile(
      indexPath,
      'import { h } from "./helper.ts";\nexport const result = h;\n',
    );

    const build = await rollup({ input: indexPath });

    const esOutput = await build.generate({ format: "es" });
    const iifeOutput = await build.generate({ format: "iife", name: "MyLib" });

    const esChunk = esOutput.output[0];
    const iifeChunk = iifeOutput.output[0];

    if (esChunk.type === "chunk" && iifeChunk.type === "chunk") {
      // Module IDs should be the same regardless of format
      expect(esChunk.moduleIds).toEqual(iifeChunk.moduleIds);
    }
    await build.close();
  });

  it("writes ES and IIFE to different directories", async () => {
    const indexPath = join(tempDir, "index.ts");
    await writeFile(indexPath, "export const val = 'dual-output';\n");

    const build = await rollup({ input: indexPath });

    const esDir = join(tempDir, "dist-es");
    const iifeDir = join(tempDir, "dist-iife");

    const esResult = await build.write({ format: "es", dir: esDir });
    const iifeResult = await build.write({
      format: "iife",
      dir: iifeDir,
      name: "MyLib",
    });

    const { readFile: rf } = await import("node:fs/promises");

    const esChunk = esResult.output[0];
    const iifeChunk = iifeResult.output[0];

    if (esChunk.type === "chunk" && iifeChunk.type === "chunk") {
      const esContent = await rf(join(esDir, esChunk.fileName), "utf-8");
      const iifeContent = await rf(join(iifeDir, iifeChunk.fileName), "utf-8");

      expect(esContent).toContain("dual-output");
      expect(iifeContent).toContain("dual-output");
      expect(iifeContent).toContain("'use strict'");
    }
    await build.close();
  });

  it("handles external imports differently per format", async () => {
    const indexPath = join(tempDir, "index.ts");
    await writeFile(
      indexPath,
      'import { readFile } from "node:fs/promises";\nexport const read = readFile;\n',
    );

    const build = await rollup({
      input: indexPath,
      external: ["node:fs/promises"],
    });

    const esOutput = await build.generate({ format: "es" });
    const iifeOutput = await build.generate({ format: "iife", name: "MyApp" });

    const esChunk = esOutput.output[0];
    const iifeChunk = iifeOutput.output[0];

    if (esChunk.type === "chunk" && iifeChunk.type === "chunk") {
      // ES should use import statement
      expect(esChunk.code).toContain("import");
      expect(esChunk.code).toContain("node:fs/promises");

      // IIFE should wrap in a function (not use ES import syntax at top level)
      expect(iifeChunk.code).toContain("(function");
    }
    await build.close();
  });
});
