/**
 * Behavioral parity tests verifying steamroller produces correct output
 * for common Rollup patterns. Each test creates temporary input files,
 * runs rollup() + generate(), and verifies the output code.
 *
 * Ported from Rollup's test fixture patterns per issue #246.
 */
import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rollup } from "../../../src/steamroller.js";
import type { OutputChunk, RollupLog } from "../../../src/types.js";

/** Normalize Windows backslashes to forward slashes for cross-platform comparison. */
const norm = (p: string): string => p.replace(/\\/g, "/");

/** Extract the first chunk from output. */
const getChunk = (
  output: readonly [OutputChunk, ...(OutputChunk | { type: string })[]],
): OutputChunk => {
  const chunk = output[0];
  if (chunk.type !== "chunk") {
    throw new Error("Expected first output item to be a chunk");
  }
  return chunk as OutputChunk;
};

describe("rollup-suite behavioral parity", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "steamroller-compat-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  // ----------------------------------------------------------------
  // 1. Simple re-exports: export { x } from './y'
  // ----------------------------------------------------------------
  describe("simple re-exports", () => {
    it("re-exports a named binding from another module", async () => {
      await writeFile(
        join(tempDir, "utils.ts"),
        "export const add = (a, b) => a + b;\n",
      );
      await writeFile(
        join(tempDir, "index.ts"),
        ['import { add } from "./utils.ts";', "export { add };", ""].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // The dependency module's code should be inlined
      expect(chunk.code).toContain("add");
      expect(chunk.code).toContain("a + b");
      // The binding should be listed in exports
      expect(chunk.exports).toContain("add");
      await build.close();
    });

    it("re-exports multiple named bindings", async () => {
      await writeFile(
        join(tempDir, "math.ts"),
        [
          "export const add = (a, b) => a + b;",
          "export const mul = (a, b) => a * b;",
          "export const sub = (a, b) => a - b;",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import { add, mul } from "./math.ts";',
          "export { add, mul };",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.exports).toContain("add");
      expect(chunk.exports).toContain("mul");
      expect(chunk.code).toContain("a + b");
      expect(chunk.code).toContain("a * b");
      await build.close();
    });

    it("re-exports with renaming", async () => {
      await writeFile(join(tempDir, "lib.ts"), "export const foo = 42;\n");
      await writeFile(
        join(tempDir, "index.ts"),
        ['import { foo } from "./lib.ts";', "export { foo as bar };", ""].join(
          "\n",
        ),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.code).toContain("42");
      await build.close();
    });

    it("export-from syntax produces output with the re-export", async () => {
      await writeFile(
        join(tempDir, "origin.ts"),
        "export const value = 'from-origin';\n",
      );
      await writeFile(
        join(tempDir, "index.ts"),
        'export { value } from "./origin.ts";\n',
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });

      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // The re-exported binding should be listed in exports
      expect(chunk.exports).toContain("value");
      // The entry module should be in watchFiles
      const watchFiles = build.watchFiles.map(norm);
      expect(watchFiles).toContain(norm(join(tempDir, "index.ts")));
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 2. Namespace imports: import * as ns from './y'
  // ----------------------------------------------------------------
  describe("namespace imports", () => {
    it("bundles namespace import into a single chunk", async () => {
      await writeFile(
        join(tempDir, "constants.ts"),
        ["export const WIDTH = 800;", "export const HEIGHT = 600;", ""].join(
          "\n",
        ),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import * as C from "./constants.ts";',
          "export const area = C.WIDTH * C.HEIGHT;",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // The constants module content should be inlined
      expect(chunk.code).toContain("800");
      expect(chunk.code).toContain("600");
      expect(chunk.code).toContain("area");
      await build.close();
    });

    it("namespace import resolves all exported members", async () => {
      await writeFile(
        join(tempDir, "data.ts"),
        [
          "export const x = 1;",
          "export const y = 2;",
          "export const z = 3;",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import * as data from "./data.ts";',
          "export const sum = data.x + data.y + data.z;",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.code).toContain("1");
      expect(chunk.code).toContain("2");
      expect(chunk.code).toContain("3");
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 3. Default + named exports combined
  // ----------------------------------------------------------------
  describe("default + named exports combined", () => {
    it("bundles module with both default and named exports", async () => {
      await writeFile(
        join(tempDir, "greeter.ts"),
        [
          "export const version = '1.0';",
          "const greet = (name) => `Hello, ${name}!`;",
          "export default greet;",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import greet, { version } from "./greeter.ts";',
          "export { greet, version };",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.code).toContain("1.0");
      expect(chunk.code).toContain("Hello");
      await build.close();
    });

    it("default export function is preserved", async () => {
      await writeFile(
        join(tempDir, "util.ts"),
        [
          "export default function double(n) { return n * 2; }",
          "export const label = 'double';",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import double, { label } from "./util.ts";',
          "export { double, label };",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.code).toContain("n * 2");
      expect(chunk.code).toContain("double");
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 4. Circular dependencies (should warn but not fail)
  // ----------------------------------------------------------------
  describe("circular dependencies", () => {
    it("handles circular imports without failing", async () => {
      await writeFile(
        join(tempDir, "a.ts"),
        [
          'import { bValue } from "./b.ts";',
          "export const aValue = 'A';",
          "export const combined = aValue + bValue;",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "b.ts"),
        [
          'import { aValue } from "./a.ts";',
          "export const bValue = 'B';",
          "export const pair = aValue + bValue;",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        ['import { combined } from "./a.ts";', "export { combined };", ""].join(
          "\n",
        ),
      );

      const warnings: Array<RollupLog> = [];
      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
        onLog(_level, log) {
          warnings.push(log);
        },
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // Build should succeed despite circular dependency
      expect(chunk.type).toBe("chunk");
      expect(chunk.code).toBeDefined();

      // Should emit a circular dependency warning
      const hasCircularWarning = warnings.some(
        (w) =>
          w.code === "CIRCULAR_DEPENDENCY" ||
          w.message.toLowerCase().includes("circular"),
      );
      expect(hasCircularWarning).toBe(true);
      await build.close();
    });

    it("produces output that contains declarations from both sides of the cycle", async () => {
      await writeFile(
        join(tempDir, "even.ts"),
        [
          'import { isOdd } from "./odd.ts";',
          "export const isEven = (n) => n === 0 ? true : isOdd(n - 1);",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "odd.ts"),
        [
          'import { isEven } from "./even.ts";',
          "export const isOdd = (n) => n === 0 ? false : isEven(n - 1);",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        ['import { isEven } from "./even.ts";', "export { isEven };", ""].join(
          "\n",
        ),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // Both isEven and isOdd should appear in the bundled output
      expect(chunk.code).toContain("isEven");
      expect(chunk.code).toContain("isOdd");
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 5. Dynamic imports producing separate chunks
  // ----------------------------------------------------------------
  describe("dynamic imports produce separate chunks", () => {
    it("splits dynamic import into its own chunk", async () => {
      await writeFile(
        join(tempDir, "lazy.ts"),
        "export const lazy = 'loaded-lazily';\n",
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'const loadLazy = () => import("./lazy.ts");',
          "export { loadLazy };",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es", dir: "dist" });

      const chunks = output.filter(
        (o) => o.type === "chunk",
      ) as Array<OutputChunk>;
      expect(chunks.length).toBeGreaterThanOrEqual(2);

      const entryChunk = chunks.find((c) => c.isEntry);
      const dynamicChunk = chunks.find((c) => c.isDynamicEntry);

      expect(entryChunk).toBeDefined();
      expect(dynamicChunk).toBeDefined();

      // Dynamic chunk should contain the lazy module's code
      expect(dynamicChunk!.code).toContain("loaded-lazily");

      // Entry chunk should NOT contain the lazy module's code
      expect(entryChunk!.code).not.toContain("loaded-lazily");

      // Entry chunk should reference the dynamic chunk via import()
      expect(entryChunk!.code).toContain("import(");
      await build.close();
    });

    it("static dependencies remain in the entry chunk alongside dynamic splits", async () => {
      await writeFile(
        join(tempDir, "static-dep.ts"),
        "export const dep = 'static-value';\n",
      );
      await writeFile(
        join(tempDir, "dynamic-dep.ts"),
        "export const dyn = 'dynamic-value';\n",
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import { dep } from "./static-dep.ts";',
          'const loadDyn = () => import("./dynamic-dep.ts");',
          "export { dep, loadDyn };",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es", dir: "dist" });

      const chunks = output.filter(
        (o) => o.type === "chunk",
      ) as Array<OutputChunk>;
      const entryChunk = chunks.find((c) => c.isEntry)!;
      const dynamicChunk = chunks.find((c) => c.isDynamicEntry)!;

      // Static dep is in the entry chunk
      expect(entryChunk.code).toContain("static-value");
      // Dynamic dep is in the dynamic chunk
      expect(dynamicChunk.code).toContain("dynamic-value");
      // Static dep is NOT in the dynamic chunk
      expect(dynamicChunk.code).not.toContain("static-value");
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 6. Tree-shaking removes unused exports
  // ----------------------------------------------------------------
  describe("tree-shaking removes unused exports", () => {
    it("removes unused named exports from dependencies", async () => {
      await writeFile(
        join(tempDir, "helpers.ts"),
        [
          "export const used = 'keep-me';",
          "export const unused = 'remove-me';",
          "export const alsoUnused = 'also-remove';",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import { used } from "./helpers.ts";',
          "export const result = used;",
          "",
        ].join("\n"),
      );

      const build = await rollup({ input: join(tempDir, "index.ts") });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.code).toContain("keep-me");
      expect(chunk.code).not.toContain("remove-me");
      expect(chunk.code).not.toContain("also-remove");
      await build.close();
    });

    it("preserves side-effectful statements even when exports are unused", async () => {
      await writeFile(
        join(tempDir, "side-effects.ts"),
        [
          "console.log('initializing');",
          "export const unused = 'not-used';",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import "./side-effects.ts";',
          "export const main = 'entry';",
          "",
        ].join("\n"),
      );

      const build = await rollup({ input: join(tempDir, "index.ts") });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // Side effect must be preserved
      expect(chunk.code).toContain("console.log");
      expect(chunk.code).toContain("initializing");
      await build.close();
    });

    it("includes everything when treeshake is disabled", async () => {
      await writeFile(
        join(tempDir, "all.ts"),
        [
          "export const a = 'alpha';",
          "export const b = 'beta';",
          "export const c = 'gamma';",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "index.ts"),
        ['import { a } from "./all.ts";', "export const result = a;", ""].join(
          "\n",
        ),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // With treeshake off, all exports should be present
      expect(chunk.code).toContain("alpha");
      expect(chunk.code).toContain("beta");
      expect(chunk.code).toContain("gamma");
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 7. External modules preserved in output
  // ----------------------------------------------------------------
  describe("external modules preserved in output", () => {
    it("preserves external import statements in ES format", async () => {
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import { readFile } from "node:fs/promises";',
          "export const read = readFile;",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        external: ["node:fs/promises"],
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      // External import should remain in the output
      expect(chunk.code).toContain("node:fs/promises");
      expect(chunk.code).toContain("import");
      // External module should appear in the imports list
      expect(chunk.imports).toContain("node:fs/promises");
      await build.close();
    });

    it("preserves multiple external modules", async () => {
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import { readFile } from "node:fs/promises";',
          'import { resolve } from "node:path";',
          "export const load = (p) => readFile(resolve(p));",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        external: ["node:fs/promises", "node:path"],
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.imports).toContain("node:fs/promises");
      expect(chunk.imports).toContain("node:path");
      expect(chunk.code).toContain("node:fs/promises");
      expect(chunk.code).toContain("node:path");
      await build.close();
    });

    it("external function predicate marks modules as external", async () => {
      await writeFile(
        join(tempDir, "index.ts"),
        [
          'import { join } from "node:path";',
          "export const p = join('a', 'b');",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "index.ts"),
        external: (id) => id.startsWith("node:"),
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.imports).toContain("node:path");
      expect(chunk.code).toContain("node:path");
      await build.close();
    });
  });

  // ----------------------------------------------------------------
  // 8. Multiple entry points with shared dependencies
  // ----------------------------------------------------------------
  describe("multiple entry points with shared dependencies", () => {
    it("resolves all entry points and their shared dependencies", async () => {
      await mkdir(join(tempDir, "lib"), { recursive: true });
      await writeFile(
        join(tempDir, "lib", "shared.ts"),
        "export const shared = 'shared-value';\n",
      );
      await writeFile(
        join(tempDir, "entry-a.ts"),
        [
          'import { shared } from "./lib/shared.ts";',
          "export const a = shared + '-a';",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "entry-b.ts"),
        [
          'import { shared } from "./lib/shared.ts";',
          "export const b = shared + '-b';",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: [join(tempDir, "entry-a.ts"), join(tempDir, "entry-b.ts")],
        treeshake: false,
      });

      // All three modules should be tracked
      const watchFiles = build.watchFiles.map(norm);
      expect(watchFiles).toContain(norm(join(tempDir, "entry-a.ts")));
      expect(watchFiles).toContain(norm(join(tempDir, "entry-b.ts")));
      expect(watchFiles).toContain(norm(join(tempDir, "lib", "shared.ts")));
      await build.close();
    });

    it("generates output that includes shared dependency code", async () => {
      await writeFile(
        join(tempDir, "shared.ts"),
        "export const common = 'shared-code';\n",
      );
      await writeFile(
        join(tempDir, "main.ts"),
        [
          'import { common } from "./shared.ts";',
          "export const main = common + '-main';",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: join(tempDir, "main.ts"),
        treeshake: false,
      });
      const { output } = await build.generate({ format: "es" });
      const chunk = getChunk(output);

      expect(chunk.code).toContain("shared-code");
      expect(chunk.code).toContain("main");
      await build.close();
    });

    it("handles named entry points via object input", async () => {
      await writeFile(join(tempDir, "shared.ts"), "export const val = 100;\n");
      await writeFile(
        join(tempDir, "app.ts"),
        [
          'import { val } from "./shared.ts";',
          "export const app = val;",
          "",
        ].join("\n"),
      );
      await writeFile(
        join(tempDir, "worker.ts"),
        [
          'import { val } from "./shared.ts";',
          "export const worker = val * 2;",
          "",
        ].join("\n"),
      );

      const build = await rollup({
        input: {
          app: join(tempDir, "app.ts"),
          worker: join(tempDir, "worker.ts"),
        },
        treeshake: false,
      });

      const watchFiles = build.watchFiles.map(norm);
      expect(watchFiles).toContain(norm(join(tempDir, "app.ts")));
      expect(watchFiles).toContain(norm(join(tempDir, "worker.ts")));
      expect(watchFiles).toContain(norm(join(tempDir, "shared.ts")));
      await build.close();
    });
  });
});
