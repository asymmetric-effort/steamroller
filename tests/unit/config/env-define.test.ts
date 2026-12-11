import { describe, it, expect } from "bun:test";
import {
  buildDefineMap,
  applyDefines,
} from "../../../src/config/env-define.js";

describe("env-define", () => {
  it("sets import.meta.env.MODE to production by default", () => {
    const map = buildDefineMap();
    expect(map.get("import.meta.env.MODE")).toBe("production");
  });

  it("sets import.meta.env.MODE to development when configured", () => {
    const map = buildDefineMap({ mode: "development" });
    expect(map.get("import.meta.env.MODE")).toBe("development");
  });

  it("sets PROD/DEV correctly for production", () => {
    const map = buildDefineMap({ mode: "production" });
    expect(map.get("import.meta.env.PROD")).toBe(true);
    expect(map.get("import.meta.env.DEV")).toBe(false);
  });

  it("sets PROD/DEV correctly for development", () => {
    const map = buildDefineMap({ mode: "development" });
    expect(map.get("import.meta.env.PROD")).toBe(false);
    expect(map.get("import.meta.env.DEV")).toBe(true);
  });

  it("sets process.env.NODE_ENV", () => {
    const map = buildDefineMap({ mode: "production" });
    expect(map.get("process.env.NODE_ENV")).toBe("production");
  });

  it("includes custom defines", () => {
    const map = buildDefineMap({
      define: { __VERSION__: "1.0.0", __DEBUG__: false },
    });
    expect(map.get("__VERSION__")).toBe("1.0.0");
    expect(map.get("__DEBUG__")).toBe(false);
  });

  it("supports dotted path defines", () => {
    const map = buildDefineMap({
      define: { "process.env.API_URL": "https://api.example.com" },
    });
    expect(map.get("process.env.API_URL")).toBe("https://api.example.com");
  });

  it("applyDefines doesn't throw", () => {
    expect(() => applyDefines({ mode: "production" })).not.toThrow();
  });

  it("applyDefines with undefined config doesn't throw", () => {
    expect(() => applyDefines()).not.toThrow();
  });
});
