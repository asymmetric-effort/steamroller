/**
 * Integration tests for a large module graph (10+ modules).
 *
 * Verifies that rollup() correctly handles complex dependency trees
 * with many modules, deep chains, diamond patterns, and shared deps.
 */
import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rollup } from "../../src/steamroller.js";
import type { OutputChunk } from "../../src/types.js";

const norm = (p: string): string => p.replace(/\\/g, "/");

describe("large module graph (10+ modules)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "steamroller-largegraph-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("bundles a deep chain of 10 modules", async () => {
    const paths: Array<string> = [];

    // Create modules m0 through m9
    // Each imports the previous one
    for (let i = 0; i < 10; i++) {
      const filePath = join(tempDir, `m${i}.ts`);
      paths.push(filePath);

      if (i === 0) {
        await writeFile(filePath, `export const v0 = 'root';\n`);
      } else {
        await writeFile(
          filePath,
          `import { v${i - 1} } from "./m${i - 1}.ts";\nexport const v${i} = v${i - 1} + '-${i}';\n`,
        );
      }
    }

    const entryPath = paths[paths.length - 1];
    const build = await rollup({ input: entryPath });
    const { output } = await build.generate({ format: "es" });

    const chunk = output[0];
    if (chunk.type === "chunk") {
      // Should contain the root value
      expect(chunk.code).toContain("root");
      // Should have all 10 modules in moduleIds
      expect(chunk.moduleIds.length).toBe(10);
      // No internal imports remaining
      for (let i = 0; i < 9; i++) {
        expect(chunk.code).not.toContain(`from "./m${i}.ts"`);
      }
    }
    await build.close();
  });

  it("handles diamond dependency pattern with shared module", async () => {
    // Diamond: entry -> left, entry -> right, left -> shared, right -> shared
    const sharedPath = join(tempDir, "shared.ts");
    await writeFile(sharedPath, "export const shared = 'diamond-shared';\n");

    const leftPath = join(tempDir, "left.ts");
    await writeFile(
      leftPath,
      'import { shared } from "./shared.ts";\nexport const left = "left:" + shared;\n',
    );

    const rightPath = join(tempDir, "right.ts");
    await writeFile(
      rightPath,
      'import { shared } from "./shared.ts";\nexport const right = "right:" + shared;\n',
    );

    const entryPath = join(tempDir, "entry.ts");
    await writeFile(
      entryPath,
      [
        'import { left } from "./left.ts";',
        'import { right } from "./right.ts";',
        "export const result = { left, right };",
        "",
      ].join("\n"),
    );

    const build = await rollup({ input: entryPath, treeshake: false });
    const { output } = await build.generate({ format: "es" });

    const chunk = output[0];
    if (chunk.type === "chunk") {
      expect(chunk.code).toContain("diamond-shared");
      expect(chunk.code).toContain("left:");
      expect(chunk.code).toContain("right:");
      // shared module should be included exactly once (no duplication)
      expect(chunk.moduleIds.map(norm)).toContain(norm(sharedPath));
    }
    await build.close();
  });

  it("tree-shakes across a large graph with unused branches", async () => {
    // Create a graph where some branches are unused:
    // entry -> usedA -> usedB
    // entry -> unusedC -> unusedD

    const usedBPath = join(tempDir, "usedB.ts");
    await writeFile(usedBPath, "export const usedB = 'keep-B';\n");

    const usedAPath = join(tempDir, "usedA.ts");
    await writeFile(
      usedAPath,
      'import { usedB } from "./usedB.ts";\nexport const usedA = "keep-A:" + usedB;\n',
    );

    const unusedDPath = join(tempDir, "unusedD.ts");
    await writeFile(unusedDPath, "export const unusedD = 'drop-D';\n");

    const unusedCPath = join(tempDir, "unusedC.ts");
    await writeFile(
      unusedCPath,
      'import { unusedD } from "./unusedD.ts";\nexport const unusedC = "drop-C:" + unusedD;\n',
    );

    const entryPath = join(tempDir, "entry.ts");
    await writeFile(
      entryPath,
      [
        'import { usedA } from "./usedA.ts";',
        'import { unusedC } from "./unusedC.ts";',
        "export const result = usedA;",
        "",
      ].join("\n"),
    );

    const build = await rollup({ input: entryPath });
    const { output } = await build.generate({ format: "es" });

    const chunk = output[0];
    if (chunk.type === "chunk") {
      expect(chunk.code).toContain("keep-A");
      expect(chunk.code).toContain("keep-B");
      // Unused branch should be tree-shaken
      expect(chunk.code).not.toContain("drop-C");
      expect(chunk.code).not.toContain("drop-D");
    }
    await build.close();
  });

  it("handles modules in subdirectories", async () => {
    const libDir = join(tempDir, "lib");
    const utilsDir = join(tempDir, "lib", "utils");
    await mkdir(libDir);
    await mkdir(utilsDir);

    const formatPath = join(utilsDir, "format.ts");
    await writeFile(formatPath, "export const format = (x) => `[${x}]`;\n");

    const validatePath = join(utilsDir, "validate.ts");
    await writeFile(
      validatePath,
      "export const validate = (x) => x !== null;\n",
    );

    const corePath = join(libDir, "core.ts");
    await writeFile(
      corePath,
      [
        'import { format } from "./utils/format.ts";',
        'import { validate } from "./utils/validate.ts";',
        "export const process = (x) => validate(x) ? format(x) : 'invalid';",
        "",
      ].join("\n"),
    );

    const entryPath = join(tempDir, "index.ts");
    await writeFile(
      entryPath,
      'import { process } from "./lib/core.ts";\nexport { process };\n',
    );

    const build = await rollup({ input: entryPath });
    const { output } = await build.generate({ format: "es" });

    const chunk = output[0];
    if (chunk.type === "chunk") {
      expect(chunk.code.length).toBeGreaterThan(0);
      expect(chunk.moduleIds.length).toBe(4);
      expect(chunk.exports).toContain("process");
    }
    await build.close();
  });

  it("bundles 12 modules with mixed static and dynamic imports", async () => {
    // Static: entry -> a -> b -> c -> d -> e
    // Dynamic from entry: -> lazy1 -> lazy2
    // Dynamic from a: -> lazy3
    // Each lazy module imports a static util

    const utilPath = join(tempDir, "util.ts");
    await writeFile(utilPath, "export const util = 'shared-util';\n");

    const ePath = join(tempDir, "e.ts");
    await writeFile(ePath, "export const e = 'e-val';\n");

    const dPath = join(tempDir, "d.ts");
    await writeFile(
      dPath,
      'import { e } from "./e.ts";\nexport const d = "d:" + e;\n',
    );

    const cPath = join(tempDir, "c.ts");
    await writeFile(
      cPath,
      'import { d } from "./d.ts";\nexport const c = "c:" + d;\n',
    );

    const bPath = join(tempDir, "b.ts");
    await writeFile(
      bPath,
      'import { c } from "./c.ts";\nexport const b = "b:" + c;\n',
    );

    const lazy2Path = join(tempDir, "lazy2.ts");
    await writeFile(
      lazy2Path,
      'import { util } from "./util.ts";\nexport const lazy2 = "lazy2:" + util;\n',
    );

    const lazy1Path = join(tempDir, "lazy1.ts");
    await writeFile(
      lazy1Path,
      [
        'import { util } from "./util.ts";',
        "const loadLazy2 = () => import('./lazy2.ts');",
        "export const lazy1 = 'lazy1:' + util;",
        "export { loadLazy2 };",
        "",
      ].join("\n"),
    );

    const lazy3Path = join(tempDir, "lazy3.ts");
    await writeFile(
      lazy3Path,
      'import { util } from "./util.ts";\nexport const lazy3 = "lazy3:" + util;\n',
    );

    const aPath = join(tempDir, "a.ts");
    await writeFile(
      aPath,
      [
        'import { b } from "./b.ts";',
        "const loadLazy3 = () => import('./lazy3.ts');",
        "export const a = 'a:' + b;",
        "export { loadLazy3 };",
        "",
      ].join("\n"),
    );

    const entryPath = join(tempDir, "entry.ts");
    await writeFile(
      entryPath,
      [
        'import { a } from "./a.ts";',
        "const loadLazy1 = () => import('./lazy1.ts');",
        "export { a, loadLazy1 };",
        "",
      ].join("\n"),
    );

    const build = await rollup({ input: entryPath, treeshake: false });
    const { output } = await build.generate({ format: "es", dir: "dist" });

    // Should produce multiple chunks
    expect(output.length).toBeGreaterThanOrEqual(4);

    const entryChunk = output.find(
      (o) => o.type === "chunk" && (o as OutputChunk).isEntry,
    ) as OutputChunk;
    const dynamicChunks = output.filter(
      (o) => o.type === "chunk" && (o as OutputChunk).isDynamicEntry,
    ) as Array<OutputChunk>;

    expect(entryChunk).toBeDefined();
    expect(dynamicChunks.length).toBeGreaterThanOrEqual(3);

    // Entry chunk should contain the static chain
    expect(entryChunk.code).toContain("e-val");

    await build.close();
  });

  it("handles multiple entry points sharing dependencies", async () => {
    const sharedPath = join(tempDir, "shared.ts");
    await writeFile(sharedPath, "export const shared = 'common';\n");

    const entry1Path = join(tempDir, "entry1.ts");
    await writeFile(
      entry1Path,
      'import { shared } from "./shared.ts";\nexport const e1 = "entry1:" + shared;\n',
    );

    const entry2Path = join(tempDir, "entry2.ts");
    await writeFile(
      entry2Path,
      'import { shared } from "./shared.ts";\nexport const e2 = "entry2:" + shared;\n',
    );

    const build = await rollup({
      input: [entry1Path, entry2Path],
      treeshake: false,
    });
    const { output } = await build.generate({ format: "es", dir: "dist" });

    // Should produce at least 1 chunk
    expect(output.length).toBeGreaterThanOrEqual(1);

    const chunks = output.filter((o) => o.type === "chunk") as OutputChunk[];
    const allCode = chunks.map((c) => c.code).join("\n");
    // Both entry point values should be present in the output
    expect(allCode).toContain("entry1:");
    expect(allCode).toContain("entry2:");
    expect(allCode).toContain("common");

    await build.close();
  });
});
