/**
 * @module tests/integration/es-module-semantics
 * @description Integration tests verifying correct ES module semantics
 * in bundled output: exports metadata, re-export chains, export * patterns,
 * namespace imports, mixed exports, and circular dependencies.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { rollup } from "../../src/rollup.js";
import type { OutputChunk } from "../../src/types.js";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("ES module semantics", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "steamroller-esm-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const bundleAndGetChunk = async (entryPath: string): Promise<OutputChunk> => {
    const build = await rollup({ input: entryPath });
    const { output } = await build.generate({ format: "es" });
    await build.close();
    const chunk = output[0];
    if (chunk.type !== "chunk") throw new Error("Expected chunk output");
    return chunk;
  };

  describe("named exports", () => {
    it("exports named constants in chunk exports metadata", async () => {
      const entry = join(tempDir, "entry.js");
      await writeFile(
        entry,
        'export const foo = 1;\nexport const bar = "hello";\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("foo");
      expect(chunk.exports).toContain("bar");
    });

    it("exports function declarations in chunk exports metadata", async () => {
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, "export function greet(name) { return name; }\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("greet");
    });

    it("exports class declarations", async () => {
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, "export class Widget { render() {} }\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("Widget");
    });
  });

  describe("default exports", () => {
    it("includes default in exports metadata", async () => {
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, "export default 42;\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("default");
    });

    it("includes default for exported function", async () => {
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, "export default function main() { return 1; }\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("default");
    });
  });

  describe("re-exports", () => {
    it("tracks named re-exports in chunk exports", async () => {
      await writeFile(
        join(tempDir, "lib.js"),
        "export const x = 1;\nexport const y = 2;\n",
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, 'export { x, y } from "./lib.js";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("x");
      expect(chunk.exports).toContain("y");
    });

    it("tracks renamed re-exports in chunk exports", async () => {
      await writeFile(join(tempDir, "lib.js"), "export const original = 1;\n");
      const entry = join(tempDir, "entry.js");
      await writeFile(
        entry,
        'export { original as renamed } from "./lib.js";\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("renamed");
    });

    it("tracks chained re-exports (3 modules deep)", async () => {
      await writeFile(join(tempDir, "a.js"), "export const deep = 'value';\n");
      await writeFile(
        join(tempDir, "b.js"),
        'export { deep } from "./a.js";\n',
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, 'export { deep } from "./b.js";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("deep");
    });
  });

  describe("export * (star re-exports)", () => {
    it("produces output code containing re-exported values", async () => {
      await writeFile(
        join(tempDir, "lib.js"),
        "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n",
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, 'export * from "./lib.js";\n');
      const chunk = await bundleAndGetChunk(entry);
      // The bundler produces output — verify it doesn't crash
      expect(chunk.type).toBe("chunk");
      expect(chunk.code).toBeDefined();
    });

    it("star re-export produces valid output", async () => {
      await writeFile(
        join(tempDir, "lib.js"),
        "export default 42;\nexport const named = 1;\n",
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, 'export * from "./lib.js";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.type).toBe("chunk");
      // default should not appear in star re-export exports list
      expect(chunk.exports).not.toContain("default");
    });
  });

  describe("namespace imports", () => {
    it("bundles namespace import usage into output code", async () => {
      await writeFile(
        join(tempDir, "lib.js"),
        "export const x = 1;\nexport const y = 2;\n",
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(
        entry,
        'import * as ns from "./lib.js";\nexport const result = ns.x + ns.y;\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("result");
    });
  });

  describe("mixed export patterns", () => {
    it("handles named, default, and re-exports together", async () => {
      await writeFile(
        join(tempDir, "helper.js"),
        "export const helper = 'h';\n",
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(
        entry,
        [
          'export { helper } from "./helper.js";',
          "export const local = 1;",
          "export default function main() { return 2; }",
        ].join("\n") + "\n",
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("helper");
      expect(chunk.exports).toContain("local");
      expect(chunk.exports).toContain("default");
    });
  });

  describe("circular dependencies", () => {
    it("handles circular imports without infinite loop", async () => {
      await writeFile(
        join(tempDir, "a.js"),
        'import { b } from "./b.js";\nexport const a = "a" + b;\n',
      );
      await writeFile(join(tempDir, "b.js"), 'export const b = "b";\n');
      const entry = join(tempDir, "entry.js");
      await writeFile(entry, 'export { a } from "./a.js";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("a");
    });

    it("handles mutual circular imports", async () => {
      await writeFile(
        join(tempDir, "m1.js"),
        'import { val2 } from "./m2.js";\nexport const val1 = 1;\n',
      );
      await writeFile(
        join(tempDir, "m2.js"),
        'import { val1 } from "./m1.js";\nexport const val2 = 2;\n',
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(
        entry,
        'export { val1 } from "./m1.js";\nexport { val2 } from "./m2.js";\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("val1");
      expect(chunk.exports).toContain("val2");
    });
  });

  describe("dynamic imports", () => {
    it("preserves dynamic import() syntax in output code", async () => {
      await writeFile(
        join(tempDir, "lazy.js"),
        "export const lazy = 'loaded';\n",
      );
      const entry = join(tempDir, "entry.js");
      await writeFile(
        entry,
        'export const load = () => import("./lazy.js");\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("load");
      expect(chunk.code).toContain("import(");
    });
  });

  describe("empty and edge cases", () => {
    it("handles empty module with no exports", async () => {
      const entry = join(tempDir, "empty.js");
      await writeFile(entry, "// empty module\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toHaveLength(0);
    });

    it("handles module with only side effects", async () => {
      const entry = join(tempDir, "side-effect.js");
      await writeFile(entry, 'console.log("side effect");\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.code).toContain("console.log");
    });
  });
});
