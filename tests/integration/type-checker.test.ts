/**
 * Integration tests for the type checker pipeline.
 *
 * Tests the full flow: parse → type check → diagnostics, including
 * cross-module type resolution, strict/non-strict modes, and integration
 * with the build pipeline via rollup().
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { rollup } from "../../src/steamroller.js";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { typeCheck } from "../../src/type-checker/index.js";
import { parse } from "../../src/parser/parser.js";
import type { ModuleAST } from "../../src/type-checker/index.js";

describe("Type checker integration", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "steamroller-tc-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const makeModuleAST = (code: string, file: string): ModuleAST => ({
    file,
    ast: parse(code, { sourceType: "module", typescript: true }) as any,
    code,
  });

  describe("full pipeline with strict", () => {
    it("build fails with strict when any annotation is present", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export const x: any = 1;\n");

      await expect(
        rollup({ input: entry, strict: true } as any),
      ).rejects.toThrow(/Type error/);
    });

    it("build succeeds with strict when code is clean", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export const x: number = 1;\n");

      const build = await rollup({ input: entry, strict: true } as any);
      const { output } = await build.generate({ format: "es" });
      await build.close();
      expect(output[0].type).toBe("chunk");
    });

    it("build succeeds without strict even with any annotation", async () => {
      const entry = join(tempDir, "entry.ts");
      await writeFile(entry, "export const x: any = 1;\n");

      const build = await rollup({ input: entry });
      const { output } = await build.generate({ format: "es" });
      await build.close();
      expect(output[0].type).toBe("chunk");
    });
  });

  describe("multi-module type checking", () => {
    it("detects any annotation across multiple parsed modules", () => {
      const modA = makeModuleAST("export const x: any = 1;", "a.ts");
      const modB = makeModuleAST("export const y: number = 2;", "b.ts");
      const diags = typeCheck([modA, modB], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
      expect(diags.filter((d) => d.code === "STRICT_ANY")).toHaveLength(1);
      expect(diags[0].loc.file).toBe("a.ts");
    });

    it("cross-module: flags import of any-typed export", () => {
      const modA = makeModuleAST("export const x: any = 1;", "src/a.ts");
      const modB = makeModuleAST(
        'import { x } from "./a.ts";\nexport const y = x;',
        "src/b.ts",
      );
      const diags = typeCheck([modA, modB], false);
      expect(diags.some((d) => d.code === "STRICT_UNCHECKED")).toBe(true);
      const unchecked = diags.find((d) => d.code === "STRICT_UNCHECKED");
      expect(unchecked!.loc.file).toBe("src/b.ts");
    });

    it("no cross-module diagnostic for clean exports", () => {
      const modA = makeModuleAST("export const x: number = 1;", "src/a.ts");
      const modB = makeModuleAST(
        'import { x } from "./a.ts";\nexport const y = x;',
        "src/b.ts",
      );
      const diags = typeCheck([modA, modB], false);
      expect(diags.filter((d) => d.code === "STRICT_UNCHECKED")).toHaveLength(
        0,
      );
    });
  });

  describe("diagnostic format", () => {
    it("includes code, message, loc, severity, and frame", () => {
      const mod = makeModuleAST("const x: any = 1;", "test.ts");
      const diags = typeCheck([mod], false);
      const diag = diags.find((d) => d.code === "STRICT_ANY");
      expect(diag).toBeDefined();
      expect(diag!.code).toBe("STRICT_ANY");
      expect(diag!.message).toContain("any");
      expect(diag!.loc.file).toBe("test.ts");
      expect(diag!.loc.line).toBeGreaterThan(0);
      expect(diag!.loc.column).toBeGreaterThanOrEqual(0);
      expect(diag!.severity).toBe("warning");
      expect(typeof diag!.frame).toBe("string");
      expect(diag!.frame.length).toBeGreaterThan(0);
    });

    it("frame contains the source line", () => {
      const mod = makeModuleAST("const x: any = 1;", "test.ts");
      const diags = typeCheck([mod], false);
      const diag = diags.find((d) => d.code === "STRICT_ANY");
      expect(diag!.frame).toContain("const x: any = 1;");
    });
  });

  describe("condition severity by mode", () => {
    it("any is warning in default mode, error in strict", () => {
      const mod = makeModuleAST("const x: any = 1;", "test.ts");

      const defaultDiags = typeCheck([mod], false);
      expect(defaultDiags.find((d) => d.code === "STRICT_ANY")!.severity).toBe(
        "warning",
      );

      const strictDiags = typeCheck([mod], true);
      expect(strictDiags.find((d) => d.code === "STRICT_ANY")!.severity).toBe(
        "error",
      );
    });
  });
});
