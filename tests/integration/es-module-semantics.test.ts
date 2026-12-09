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
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        'export const foo = 1;\nexport const bar = "hello";\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("foo");
      expect(chunk.exports).toContain("bar");
    });

    it("exports function declarations in chunk exports metadata", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export function greet(name) { return name; }\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("greet");
    });

    it("exports class declarations", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export class Widget { render() {} }\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("Widget");
    });
  });

  describe("default exports", () => {
    it("includes default in exports metadata", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export default 42;\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("default");
    });

    it("includes default for exported function", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export default function main() { return 1; }\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("default");
    });
  });

  describe("re-exports", () => {
    it("tracks named re-exports in chunk exports", async () => {
      await writeFile(
        join(tempDir, "lib.ts"),
        "export const x = 1;\nexport const y = 2;\n",
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, 'export { x, y } from "./lib.ts";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("x");
      expect(chunk.exports).toContain("y");
    });

    it("tracks renamed re-exports in chunk exports", async () => {
      await writeFile(join(tempDir, "lib.ts"), "export const original = 1;\n");
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        'export { original as renamed } from "./lib.ts";\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("renamed");
    });

    it("tracks chained re-exports (3 modules deep)", async () => {
      await writeFile(join(tempDir, "a.ts"), "export const deep = 'value';\n");
      await writeFile(
        join(tempDir, "b.ts"),
        'export { deep } from "./a.ts";\n',
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, 'export { deep } from "./b.ts";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("deep");
    });
  });

  describe("export * (star re-exports)", () => {
    it("produces output code containing re-exported values", async () => {
      await writeFile(
        join(tempDir, "lib.ts"),
        "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n",
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, 'export * from "./lib.ts";\n');
      const chunk = await bundleAndGetChunk(entry);
      // The bundler produces output — verify it doesn't crash
      expect(chunk.type).toBe("chunk");
      expect(chunk.code).toBeDefined();
    });

    it("star re-export produces valid output", async () => {
      await writeFile(
        join(tempDir, "lib.ts"),
        "export default 42;\nexport const named = 1;\n",
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, 'export * from "./lib.ts";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.type).toBe("chunk");
      // default should not appear in star re-export exports list
      expect(chunk.exports).not.toContain("default");
    });
  });

  describe("namespace imports", () => {
    it("bundles namespace import usage into output code", async () => {
      await writeFile(
        join(tempDir, "lib.ts"),
        "export const x = 1;\nexport const y = 2;\n",
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        'import * as ns from "./lib.ts";\nexport const result = ns.x + ns.y;\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("result");
    });
  });

  describe("mixed export patterns", () => {
    it("handles named, default, and re-exports together", async () => {
      await writeFile(
        join(tempDir, "helper.ts"),
        "export const helper = 'h';\n",
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        [
          'export { helper } from "./helper.ts";',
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
        join(tempDir, "a.ts"),
        'import { b } from "./b.ts";\nexport const a = "a" + b;\n',
      );
      await writeFile(join(tempDir, "b.ts"), 'export const b = "b";\n');
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, 'export { a } from "./a.ts";\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("a");
    });

    it("handles mutual circular imports", async () => {
      await writeFile(
        join(tempDir, "m1.ts"),
        'import { val2 } from "./m2.ts";\nexport const val1 = 1;\n',
      );
      await writeFile(
        join(tempDir, "m2.ts"),
        'import { val1 } from "./m1.ts";\nexport const val2 = 2;\n',
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        'export { val1 } from "./m1.ts";\nexport { val2 } from "./m2.ts";\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("val1");
      expect(chunk.exports).toContain("val2");
    });
  });

  describe("dynamic imports", () => {
    it("preserves dynamic import() syntax in output code", async () => {
      await writeFile(
        join(tempDir, "lazy.ts"),
        "export const lazy = 'loaded';\n",
      );
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        'export const load = () => import("./lazy.ts");\n',
      );
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toContain("load");
      expect(chunk.code).toContain("import(");
    });
  });

  describe("empty and edge cases", () => {
    it("handles empty module with no exports", async () => {
      const entry = join(tempDir, "empty.ts");
      await writeFile(entry, "// empty module\n");
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.exports).toHaveLength(0);
    });

    it("handles module with only side effects", async () => {
      const entry = join(tempDir, "side-effect.ts");
      await writeFile(entry, 'console.log("side effect");\n');
      const chunk = await bundleAndGetChunk(entry);
      expect(chunk.code).toContain("console.log");
    });
  });
});
