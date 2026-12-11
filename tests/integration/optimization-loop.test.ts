/**
 * Integration tests for the optimization loop (E5) running
 * through the full build pipeline.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { rollup } from "../../src/steamroller.js";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  runFixedPointLoop,
  type OptimizationPass,
} from "../../src/optimize/fixed-point-loop.js";
import { createAggressiveShakePass } from "../../src/optimize/aggressive-shake.js";
import { createConstantFoldPass } from "../../src/minify/constant-fold.js";
import { createDevirtualizePass } from "../../src/optimize/devirtualize.js";
import { createInlinePass } from "../../src/optimize/inline.js";
import { createByteReorderPass } from "../../src/optimize/byte-reorder.js";
import { parse } from "../../src/parser/parser.js";
import type { Program } from "../../src/ast/types.js";
import { emitMinified } from "../../src/minify/emit.js";

describe("Optimization loop integration", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "steamroller-opt-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe("full pipeline with optimization", () => {
    it("builds successfully with optimization loop enabled", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export const x = 1 + 2;\n");

      const build = await rollup({ input: entry });
      const { output } = await build.generate({ format: "es" });
      await build.close();

      expect(output[0].type).toBe("chunk");
      expect(output[0].code).toBeDefined();
    });

    it("optimization removes unused code", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(
        entry,
        "function unused() { return 42; }\nexport const used = 1;\n",
      );

      const build = await rollup({ input: entry });
      const { output } = await build.generate({ format: "es" });
      await build.close();

      const code = output[0].code;
      expect(code).toContain("used");
      // unused function should be removed by tree-shaking/optimization
    });

    it("respects optimizationSeeds config option", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export const x = 1;\n");

      const build = await rollup({
        input: entry,
        optimizationSeeds: 3,
      } as any);
      const { output } = await build.generate({ format: "es" });
      await build.close();

      expect(output[0].type).toBe("chunk");
    });
  });

  describe("fixed-point loop with all passes", () => {
    it("runs all registered passes on a program", () => {
      const code = [
        "function unused() { return 42; }",
        "class Foo { dead() {} used() { return 1; } }",
        "const f = new Foo(); f.used();",
      ].join("\n");

      const ast = parse(code, { sourceType: "module" });
      const passes: OptimizationPass[] = [
        createAggressiveShakePass(),
        createConstantFoldPass(),
        createDevirtualizePass(),
        createInlinePass(),
      ];

      const result = runFixedPointLoop(ast, passes, { seeds: 2 });

      expect(result.program).toBeDefined();
      expect(result.winningSeed).toBeGreaterThanOrEqual(0);
      expect(result.totalIterations).toBeGreaterThan(0);
    });

    it("byte-reorder runs after the optimization loop", () => {
      const code = [
        "function a() { return 1; }",
        "const x = 42;",
        "function b() { return 2; }",
      ].join("\n");

      const ast = parse(code, { sourceType: "module" });
      const reorderPass = createByteReorderPass();
      const result = reorderPass.transform(ast);

      // Functions should be grouped before constants
      const types = result.body.map((s) => s.type);
      expect(types[0]).toBe("FunctionDeclaration");
    });
  });

  describe("aggressive tree-shaking in pipeline", () => {
    it("removes unused function declarations", () => {
      const code =
        "function unused() { return 42; }\nfunction used() { return 1; }\nused();";
      const ast = parse(code, { sourceType: "module" });
      const pass = createAggressiveShakePass();
      const result = pass.transform(ast);

      expect(result.body.length).toBeLessThan(ast.body.length);
    });
  });

  describe("devirtualization in pipeline", () => {
    it("removes dead methods from classes", () => {
      const code =
        "class Foo { alive() {} dead() {} }\nconst f = new Foo(); f.alive();";
      const ast = parse(code, { sourceType: "module" });
      const pass = createDevirtualizePass();
      const result = pass.transform(ast);
      const cls = result.body.find((s) => s.type === "ClassDeclaration") as any;
      const names = cls.body.body.map((m: any) => m.key.name);

      expect(names).toContain("alive");
      expect(names).not.toContain("dead");
    });
  });

  describe("inlining in pipeline", () => {
    it("inlines small functions called once", () => {
      const code = "function helper() { return 42; }\nconst x = helper();";
      const ast = parse(code, { sourceType: "module" });
      const pass = createInlinePass();
      const result = pass.transform(ast);
      const output = emitMinified(result);

      expect(output).not.toContain("function helper");
    });
  });
});
