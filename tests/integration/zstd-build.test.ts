/**
 * @module tests/integration/zstd-build
 * @description Integration tests verifying the build() API produces
 * zstd-compressed .zst files alongside JS output.
 */

import { describe, expect, it } from "bun:test";
import { build } from "../../src/build-api.js";
import { zstdDecode } from "../../src/build/zstd-decoder.js";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const TEMP = "/tmp/steamroller-zstd-test";
const ENTRY = join(TEMP, "src/index.ts");

// Create a test entry file
mkdirSync(join(TEMP, "src"), { recursive: true });
writeFileSync(
  ENTRY,
  'export const greet = (name: string): string => `Hello, ${name}!`;\nexport const VERSION = "1.0.0";\n',
);

describe("build() zstd output", () => {
  it("write:false includes .zst entries in outputFiles", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-nowrite"),
      format: "esm",
      write: false,
    });
    expect(r.errors.length).toBe(0);
    const zstFiles = r.outputFiles.filter((f) => f.path.endsWith(".zst"));
    expect(zstFiles.length).toBeGreaterThan(0);
  });

  it(".zst file has valid zstd magic number", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-magic"),
      format: "esm",
      write: false,
    });
    const zstFile = r.outputFiles.find((f) => f.path.endsWith(".zst"));
    expect(zstFile).toBeDefined();
    expect(zstFile!.contents[0]).toBe(0x28);
    expect(zstFile!.contents[1]).toBe(0xb5);
    expect(zstFile!.contents[2]).toBe(0x2f);
    expect(zstFile!.contents[3]).toBe(0xfd);
  });

  it(".zst decompresses to the original JS content", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-roundtrip"),
      format: "esm",
      write: false,
    });
    const jsFile = r.outputFiles.find(
      (f) => f.path.endsWith(".js") && !f.path.endsWith(".zst"),
    );
    const zstFile = r.outputFiles.find((f) => f.path.endsWith(".js.zst"));
    expect(jsFile).toBeDefined();
    expect(zstFile).toBeDefined();
    const decompressed = zstdDecode(zstFile!.contents);
    expect(new TextDecoder().decode(decompressed)).toBe(jsFile!.text);
  });

  it("write:true produces .zst files on disk", async () => {
    const outdir = join(TEMP, "dist-write");
    const r = await build({
      entryPoints: [ENTRY],
      outdir,
      format: "esm",
      write: true,
    });
    expect(r.errors.length).toBe(0);
    const jsFile = r.outputFiles.find(
      (f) => f.path.endsWith(".js") && !f.path.endsWith(".zst"),
    );
    expect(jsFile).toBeDefined();
    expect(existsSync(jsFile!.path + ".zst")).toBe(true);
  });

  it("CJS format also produces .zst", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-cjs"),
      format: "cjs",
      write: false,
    });
    expect(r.errors.length).toBe(0);
    const zstFiles = r.outputFiles.filter((f) => f.path.endsWith(".zst"));
    expect(zstFiles.length).toBeGreaterThan(0);
  });

  it(".zst size is <= JS size (no size regression)", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-size"),
      format: "esm",
      write: false,
    });
    const jsFile = r.outputFiles.find(
      (f) => f.path.endsWith(".js") && !f.path.endsWith(".zst"),
    );
    const zstFile = r.outputFiles.find((f) => f.path.endsWith(".js.zst"));
    expect(zstFile!.contents.length).toBeLessThanOrEqual(
      jsFile!.contents.length + 50,
    ); // Allow small frame overhead
  });

  it("source map files are NOT zstd-compressed", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-sourcemap"),
      format: "esm",
      sourcemap: true,
      write: false,
    });
    const mapZst = r.outputFiles.filter((f) => f.path.endsWith(".map.zst"));
    expect(mapZst.length).toBe(0);
  });

  it("banner survives compression", async () => {
    const r = await build({
      entryPoints: [ENTRY],
      outdir: join(TEMP, "dist-banner"),
      format: "esm",
      banner: { js: "/* copyright */" },
      write: false,
    });
    const zstFile = r.outputFiles.find((f) => f.path.endsWith(".js.zst"));
    expect(zstFile).toBeDefined();
    const decompressed = new TextDecoder().decode(
      zstdDecode(zstFile!.contents),
    );
    expect(decompressed.startsWith("/* copyright */")).toBe(true);
  });
});
