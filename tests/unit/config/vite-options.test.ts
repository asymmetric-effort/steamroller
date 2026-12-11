import { describe, it, expect } from "bun:test";
import { normalizeOutputOptions } from "../../../src/config/normalize-output.js";

describe("Vite build options (E11.6)", () => {
  it("defaults base to /", () => {
    const opts = normalizeOutputOptions({});
    expect(opts.base).toBe("/");
  });

  it("supports custom base path", () => {
    const opts = normalizeOutputOptions({ base: "./" });
    expect(opts.base).toBe("./");
  });

  it("supports absolute base path", () => {
    const opts = normalizeOutputOptions({ base: "/app/" });
    expect(opts.base).toBe("/app/");
  });

  it("defaults assetsDir to assets", () => {
    const opts = normalizeOutputOptions({});
    expect(opts.assetsDir).toBe("assets");
  });

  it("supports custom assetsDir", () => {
    const opts = normalizeOutputOptions({ assetsDir: "static" });
    expect(opts.assetsDir).toBe("static");
  });

  it("defaults chunkSizeWarningLimit to 500", () => {
    const opts = normalizeOutputOptions({});
    expect(opts.chunkSizeWarningLimit).toBe(500);
  });

  it("supports custom chunkSizeWarningLimit", () => {
    const opts = normalizeOutputOptions({ chunkSizeWarningLimit: 1000 });
    expect(opts.chunkSizeWarningLimit).toBe(1000);
  });

  it("file name hashing enabled by default", () => {
    const opts = normalizeOutputOptions({});
    expect(opts.chunkFileNames).toContain("[hash]");
  });

  it("hashed file names are deterministic (same options = same pattern)", () => {
    const opts1 = normalizeOutputOptions({});
    const opts2 = normalizeOutputOptions({});
    expect(opts1.chunkFileNames).toBe(opts2.chunkFileNames);
    expect(opts1.entryFileNames).toBe(opts2.entryFileNames);
  });

  it("banner option is supported", () => {
    const opts = normalizeOutputOptions({ banner: "/* license */" });
    expect(typeof opts.banner).toBe("function");
  });

  it("footer option is supported", () => {
    const opts = normalizeOutputOptions({ footer: "/* end */" });
    expect(typeof opts.footer).toBe("function");
  });
});
