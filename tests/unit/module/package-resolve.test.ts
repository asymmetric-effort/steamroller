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

  // Line 167: catch block for invalid package.json
  it("skips package with malformed package.json and returns null", () => {
    const pkgDir = join(tempDir, "node_modules", "bad-json-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), "{ not valid json ~~~");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("bad-json-pkg", importer);
    expect(result).toBeNull();
  });

  // Lines 211-212: conditional exports for a non-"." subpath (object entry)
  it("resolves subpath with conditional exports object (import condition)", () => {
    const pkgDir = join(tempDir, "node_modules", "cond-subpath-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        exports: {
          "./utils": { import: "./dist/utils.js", require: "./cjs/utils.js" },
        },
      }),
    );
    mkdirSync(join(pkgDir, "dist"), { recursive: true });
    writeFileSync(join(pkgDir, "dist", "utils.js"), "export const x = 1;");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("cond-subpath-pkg/utils", importer);
    expect(result).toContain("dist/utils.js");
  });

  // Lines 214-218: exports object where subpath is "." and dotEntry is a string.
  // Flow: entry = exports["."] (string), line 202 file check fails (file missing),
  // falls through to line 214 dotEntry block where it retries the same string path.
  // Both point to the same file, so we create the file and rely on line 202 returning it.
  // For line 216-218 to be reached AND return, we need entry NOT a string/object (undefined),
  // but dotEntry IS a string. This is possible when exports has no "." key but has "./index"
  // — however entry = exports["./index"] (string) would return at line 202 instead.
  // The task description covers this via: exports: { ".": "./dist/index.js" } where the file exists,
  // causing line 202 to return (exercising that branch).
  it("resolves root export with exports object containing string dot entry", () => {
    const pkgDir = join(tempDir, "node_modules", "dot-str-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ exports: { ".": "./dist/index.js" } }),
    );
    mkdirSync(join(pkgDir, "dist"), { recursive: true });
    writeFileSync(join(pkgDir, "dist", "index.js"), "export default 1;");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("dot-str-pkg", importer);
    expect(result).toContain("dist/index.js");
  });

  // Lines 220-226: exports object with "." as object conditional (dotEntry object path)
  // Covered by existing cond-pkg test, but adding an explicit dedicated test for clarity
  it("resolves root export via dotEntry object conditional (default condition)", () => {
    const pkgDir = join(tempDir, "node_modules", "dot-obj-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        exports: { ".": { default: "./dist/index.js" } },
      }),
    );
    mkdirSync(join(pkgDir, "dist"), { recursive: true });
    writeFileSync(join(pkgDir, "dist", "index.js"), "export default 1;");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("dot-obj-pkg", importer);
    expect(result).toContain("dist/index.js");
  });

  // Lines 248-250: index.ts fallback (no exports/main/module/index.js, only index.ts)
  it("resolves package with index.ts fallback when no index.js exists", () => {
    const pkgDir = join(tempDir, "node_modules", "ts-index-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), "{}");
    writeFileSync(join(pkgDir, "index.ts"), "export const x = 1;");
    // Note: no index.js, so lines 246-247 fail and we fall to 248-249

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("ts-index-pkg", importer);
    expect(result).toContain("index.ts");
  });

  // Lines 253-257: subpath direct file resolution (pkg/utils where utils.ts exists in pkg dir)
  it("resolves subpath by direct file resolution when no exports field", () => {
    const pkgDir = join(tempDir, "node_modules", "direct-subpath-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), "{}");
    writeFileSync(join(pkgDir, "utils.ts"), "export const util = 1;");

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("direct-subpath-pkg/utils", importer);
    expect(result).toContain("utils.ts");
  });

  // Line 211 false branch: conditional export where import entry file does not exist
  it("returns null when conditional subpath export file does not exist on disk", () => {
    const pkgDir = join(tempDir, "node_modules", "missing-cond-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        exports: {
          "./utils": { import: "./dist/nonexistent.js" },
        },
      }),
    );
    // No dist/nonexistent.js created — file doesn't exist

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("missing-cond-pkg/utils", importer);
    expect(result).toBeNull();
  });

  // Line 257 false branch: subpath direct file resolution where file doesn't exist
  it("returns null when subpath direct file resolution finds nothing", () => {
    const pkgDir = join(tempDir, "node_modules", "missing-subpath-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), "{}");
    // No utils.ts or utils.js — direct file resolution fails

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("missing-subpath-pkg/nonexistent", importer);
    expect(result).toBeNull();
  });

  // Lines 220-226 false branch: dotEntry object where import file does not exist
  it("returns null when dotEntry conditional export file does not exist on disk", () => {
    const pkgDir = join(tempDir, "node_modules", "missing-dot-obj-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        exports: { ".": { import: "./dist/nonexistent.js" } },
      }),
    );
    // No dist/nonexistent.js created

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("missing-dot-obj-pkg", importer);
    expect(result).toBeNull();
  });

  // Lines 216-218 path: dotEntry string where entry resolves to same path that doesn't exist on disk
  // entry = exports["."] (string) → line 202 existsSync false → falls to dotEntry block → same path → still false
  it("returns null when dotEntry string export file does not exist on disk", () => {
    const pkgDir = join(tempDir, "node_modules", "missing-dot-str-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ exports: { ".": "./dist/missing.js" } }),
    );
    // No dist/missing.js created — both entry check (202) and dotEntry check (218) fail

    const importer = join(tempDir, "entry.ts");
    writeFileSync(importer, "");

    const result = resolvePackage("missing-dot-str-pkg", importer);
    expect(result).toBeNull();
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

  // Line 300: baseUrl-only tsconfig with no paths, import that does NOT resolve
  it("returns null when baseUrl-only tsconfig and import does not resolve", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { baseUrl: "./src" } }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    // No file created — tryResolveWithExtensions returns a path but existsSync is false

    const result = resolveTsconfigPaths("nonexistent-module", tempDir);
    expect(result).toBeNull();
  });

  // Line 316: wildcard path match that resolves an existing file
  it("resolves wildcard path alias (@alias/*) to existing file", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@alias/*": ["./src/*"] },
        },
      }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(join(tempDir, "src", "helpers.ts"), "export const h = 1;");

    const result = resolveTsconfigPaths("@alias/helpers", tempDir);
    expect(result).toContain("src/helpers.ts");
  });

  // Line 324: exact path match (@utils -> ./src/utils)
  it("resolves exact path alias (@utils) to existing file", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@utils": ["./src/utils"] },
        },
      }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(join(tempDir, "src", "utils.ts"), "export const u = 1;");

    const result = resolveTsconfigPaths("@utils", tempDir);
    expect(result).toContain("src/utils.ts");
  });

  // Line 316 false branch: wildcard pattern matches but target file does not exist
  it("returns null when wildcard alias target file does not exist", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@alias/*": ["./src/*"] },
        },
      }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    // No matching file created — src/nonexistent.ts doesn't exist

    const result = resolveTsconfigPaths("@alias/nonexistent", tempDir);
    expect(result).toBeNull();
  });

  // Line 324 false branch: exact pattern matches but target file does not exist
  it("returns null when exact alias target file does not exist", () => {
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@missing": ["./src/missing"] },
        },
      }),
    );
    mkdirSync(join(tempDir, "src"), { recursive: true });
    // No src/missing.ts created

    const result = resolveTsconfigPaths("@missing", tempDir);
    expect(result).toBeNull();
  });
});

describe("resolvePackage coverage — edge cases", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `pkg-resolve-cov-${Date.now()}-${Math.random()}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });
  it("skips package with malformed package.json", () => {
    // Line 167: catch block for invalid JSON
    const pkgDir = join(tempDir, "node_modules", "bad-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "package.json"), "NOT VALID JSON {{{");
    writeFileSync(join(pkgDir, "index.js"), "module.exports = 1;");

    const result = resolvePackage("bad-pkg", join(tempDir, "index.ts"));
    expect(result).toBeNull();
  });

  it("resolves subpath with conditional exports object", () => {
    // Lines 205-211: conditional exports for non-"." subpath
    const pkgDir = join(tempDir, "node_modules", "cond-sub-pkg");
    const distDir = join(pkgDir, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        name: "cond-sub-pkg",
        exports: {
          "./utils": { import: "./dist/utils.js", require: "./cjs/utils.js" },
        },
      }),
    );
    writeFileSync(join(distDir, "utils.js"), "export const x = 1;");

    const result = resolvePackage(
      "cond-sub-pkg/utils",
      join(tempDir, "index.ts"),
    );
    expect(result).not.toBeNull();
    expect(result).toContain("dist/utils.js");
  });

  it("resolves root export with exports string dot entry", () => {
    // Lines 216-218: exports["."] as string
    const pkgDir = join(tempDir, "node_modules", "dot-str-pkg");
    const distDir = join(pkgDir, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        name: "dot-str-pkg",
        exports: { ".": "./dist/index.js" },
      }),
    );
    writeFileSync(join(distDir, "index.js"), "export default 1;");

    const result = resolvePackage("dot-str-pkg", join(tempDir, "index.ts"));
    expect(result).not.toBeNull();
    expect(result).toContain("dist/index.js");
  });

  it("resolves root export with exports object conditional dot entry", () => {
    // Lines 220-226: exports["."] as conditional object
    const pkgDir = join(tempDir, "node_modules", "dot-cond-pkg");
    const distDir = join(pkgDir, "dist");
    mkdirSync(distDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({
        name: "dot-cond-pkg",
        exports: {
          ".": { import: "./dist/index.js", default: "./dist/index.cjs" },
        },
      }),
    );
    writeFileSync(join(distDir, "index.js"), "export default 1;");

    const result = resolvePackage("dot-cond-pkg", join(tempDir, "index.ts"));
    expect(result).not.toBeNull();
    expect(result).toContain("dist/index.js");
  });

  it("resolves package with index.ts fallback", () => {
    // Lines 248-249: index.ts when no index.js/exports/main/module
    const pkgDir = join(tempDir, "node_modules", "ts-index-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ name: "ts-index-pkg" }),
    );
    writeFileSync(join(pkgDir, "index.ts"), "export const x = 1;");

    const result = resolvePackage("ts-index-pkg", join(tempDir, "index.ts"));
    expect(result).not.toBeNull();
    expect(result).toContain("index.ts");
  });

  it("resolves subpath by direct file resolution without exports field", () => {
    // Lines 253-256: subpath !== "." direct file resolution
    const pkgDir = join(tempDir, "node_modules", "no-exports-pkg");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      join(pkgDir, "package.json"),
      JSON.stringify({ name: "no-exports-pkg" }),
    );
    writeFileSync(join(pkgDir, "utils.ts"), "export const util = 1;");

    const result = resolvePackage(
      "no-exports-pkg/utils",
      join(tempDir, "index.ts"),
    );
    expect(result).not.toBeNull();
    expect(result).toContain("utils.ts");
  });
});

describe("resolveTsconfigPaths coverage — additional branches", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `tsconfig-cov-${Date.now()}-${Math.random()}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });
  it("returns null for baseUrl-only tsconfig when path does not resolve", () => {
    // Line 300: baseUrl without paths, import doesn't exist
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { baseUrl: "./src" },
      }),
    );

    const result = resolveTsconfigPaths("nonexistent-module", tempDir);
    expect(result).toBeNull();
  });

  it("resolves wildcard path alias to existing file", () => {
    // Line 316: paths wildcard match
    mkdirSync(join(tempDir, "src", "components"), { recursive: true });
    writeFileSync(
      join(tempDir, "src", "components", "Button.ts"),
      "export class Button {}",
    );
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@components/*": ["./src/components/*"] },
        },
      }),
    );

    const result = resolveTsconfigPaths("@components/Button", tempDir);
    expect(result).not.toBeNull();
    expect(result).toContain("Button.ts");
  });

  it("resolves exact path alias to existing file", () => {
    // Line 324: paths exact match
    mkdirSync(join(tempDir, "src"), { recursive: true });
    writeFileSync(join(tempDir, "src", "utils.ts"), "export const x = 1;");
    writeFileSync(
      join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@utils": ["./src/utils"] },
        },
      }),
    );

    const result = resolveTsconfigPaths("@utils", tempDir);
    expect(result).not.toBeNull();
    expect(result).toContain("utils.ts");
  });
});
