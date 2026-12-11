import { describe, it, expect } from "bun:test";
import {
  generateBootstrap,
  isValidIIFE,
} from "../../../src/build/bootstrap.js";

describe("bootstrap", () => {
  it("generates an IIFE", () => {
    const script = generateBootstrap();
    expect(isValidIIFE(script)).toBe(true);
  });

  it("starts with (function and ends with )()", () => {
    const script = generateBootstrap();
    expect(script.trim().startsWith("(function")).toBe(true);
    expect(script.trim().endsWith("})();")).toBe(true);
  });

  it("contains __sr_push for stream part processing", () => {
    expect(generateBootstrap()).toContain("__sr_push");
  });

  it("contains __sr_init sentinel", () => {
    expect(generateBootstrap()).toContain("__sr_init");
  });

  it("contains upgrade message removal", () => {
    const script = generateBootstrap();
    expect(script).toContain("steamroller-upgrade");
    expect(script).toContain("removeChild");
  });

  it("contains error handling for corrupt parts", () => {
    expect(generateBootstrap()).toContain("catch");
  });

  it("has no import or require statements", () => {
    const script = generateBootstrap();
    expect(script).not.toContain("import ");
    expect(script).not.toContain("require(");
  });

  it("isValidIIFE rejects non-IIFE", () => {
    expect(isValidIIFE("const x = 1;")).toBe(false);
    expect(isValidIIFE("function f() {}")).toBe(false);
  });
});
