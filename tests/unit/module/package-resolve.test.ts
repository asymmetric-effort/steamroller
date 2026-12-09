/**
 * @module tests/unit/module/package-resolve
 * @description Tests for package.json resolution and tsconfig paths.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import {
  resolvePackage,
  resolveTsconfigPaths,
} from "../../../src/module/resolve.js";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("resolvePackage", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `pkg-resolve-${Date.now()}-${Math.random()}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("resolves package with main field", () => {
    const pkgDir = join(tempDir, "node_modules", "my-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ main: "./lib/index.js" }),
    );
    mkdirSync(join(pkgDir, "lib"), { recursive: true });
    writeFileSync(join(pkgDir, "lib", "index.js"), "module.exports = {}");

    const importer = join(tempDir, "src", "entry.ts");
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(importer, "");

    const result = resolvePackage("my-pkg", importer);
    expect(result).toContain("lib/index.js");
  });

  it("resolves package with exports field (string)", () => {
    const pkgDir = join(tempDir, "node_modules", "simple-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ exports: "./dist/index.mjs" }),
    );
    mkdirSync(join(pkgDir, "dist"), { recursive: true });
    writeFileSync(join(pkgDir, "dist", "index.mjs"), "export default 1");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("simple-pkg", importer);
    expect(result).toContain("dist/index.mjs");
  });

  it("resolves package with exports conditional (import)", () => {
    const pkgDir = join(tempDir, "node_modules", "cond-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        exports: {
          ".": { import: "./esm/index.js", require: "./cjs/index.js" },
        },
      }),
    );
    mkdirSync(join(pkgDir, "esm"), { recursive: true });
    writeFileSync(join(pkgDir, "esm", "index.js"), "export default 1");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("cond-pkg", importer);
    expect(result).toContain("esm/index.js");
  });

  it("resolves scoped package", () => {
    const pkgDir = join(tempDir, "node_modules", "@scope", "pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ main: "./index.js" }),
    );
    writeFileSync(join(pkgDir, "index.js"), "export default 1");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("@scope/pkg", importer);
    expect(result).toContain("index.js");
  });

  it("resolves package with module field", () => {
    const pkgDir = join(tempDir, "node_modules", "esm-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ module: "./esm.js" }),
    );
    writeFileSync(join(pkgDir, "esm.js"), "export default 1");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("esm-pkg", importer);
    expect(result).toContain("esm.js");
  });

  it("resolves package index.js fallback", () => {
    const pkgDir = join(tempDir, "node_modules", "index-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), "{}");
    writeFileSync(join(pkgDir, "index.js"), "export default 1");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("index-pkg", importer);
    expect(result).toContain("index.js");
  });

  it("returns null for nonexistent package", () => {
    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");
    const result = resolvePackage("nonexistent-pkg", importer);
    expect(result).toBeNull();
  });

  it("returns null when no importer and package not found", () => {
    const result = resolvePackage("nonexistent-pkg", undefined);
    expect(result).toBeNull();
  });

  it("resolves subpath exports", () => {
    const pkgDir = join(tempDir, "node_modules", "sub-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        exports: { ".": "./index.js", "./utils": "./lib/utils.js" },
      }),
    );
    writeFileSync(join(pkgDir, "index.js"), "");
    mkdirSync(join(pkgDir, "lib"), { recursive: true });
    writeFileSync(join(pkgDir, "lib", "utils.js"), "");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("sub-pkg/utils", importer);
    expect(result).toContain("lib/utils.js");
  });
});

describe("resolveTsconfigPaths", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `tsconfig-resolve-${Date.now()}-${Math.random()}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("resolves path alias with wildcard", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@/*": ["src/*"] },
        },
      }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(join(tempDir, "src", "utils.ts"), "export const x = 1;");

    const result = resolveTsconfigPaths("@/utils", tempDir);
    expect(result).toContain("src/utils.ts");
  });

  it("resolves exact path alias", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "~config": ["config/index.ts"] },
        },
      }),
    );
    mkdirSync(join(tempDir, "config"), { recursive: true });
    writeFileSync(join(tempDir, "config", "index.ts"), "");

    const result = resolveTsconfigPaths("~config", tempDir);
    expect(result).toContain("config/index.ts");
  });

  it("resolves with baseUrl only (no paths)", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { baseUrl: "./src" } }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(join(tempDir, "src", "helpers.ts"), "");

    const result = resolveTsconfigPaths("helpers", tempDir);
    expect(result).toContain("helpers.ts");
  });

  it("returns null when no tsconfig.json exists", () => {
    const result = resolveTsconfigPaths("@/foo", tempDir);
    expect(result).toBeNull();
  });

  it("returns null when path doesn't match any alias", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@/*": ["src/*"] } },
      }),
    );
    const result = resolveTsconfigPaths("lodash", tempDir);
    expect(result).toBeNull();
  });

  it("returns null for invalid tsconfig.json", () => {
    writeFileSync(join(tempDir, "tsconfig.json"), "invalid json{{{");
    const result = resolveTsconfigPaths("@/foo", tempDir);
    expect(result).toBeNull();
  });

  it("returns null when compilerOptions is missing", () => {
    writeFileSync(join(tempDir, "tsconfig.json"), "{}");
    const result = resolveTsconfigPaths("@/foo", tempDir);
    expect(result).toBeNull();
  });
});
