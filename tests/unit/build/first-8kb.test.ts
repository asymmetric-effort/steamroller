import { describe, it, expect } from "bun:test";
import { generateFirst8KB } from "../../../src/build/first-8kb.js";

describe("first 8KB", () => {
  it("default HTML fits within 8192 bytes", () => {
    const result = generateFirst8KB();
    expect(result.withinBudget).toBe(true);
    expect(result.byteSize).toBeLessThanOrEqual(8192);
  });

  it("includes title in first 8KB", () => {
    const result = generateFirst8KB({ title: "My App" });
    expect(result.contents.hasTitle).toBe(true);
  });

  it("includes background color", () => {
    const result = generateFirst8KB({ backgroundColor: "#1a1a2e" });
    expect(result.contents.hasBackgroundColor).toBe(true);
  });

  it("includes SVG spinner", () => {
    const result = generateFirst8KB();
    expect(result.contents.hasSpinner).toBe(true);
  });

  it("includes Loading text", () => {
    const result = generateFirst8KB();
    expect(result.contents.hasLoadingText).toBe(true);
  });

  it("different app configs produce correct values", () => {
    const result = generateFirst8KB({
      title: "My Other App",
      backgroundColor: "#1a1a2e",
    });
    expect(result.html).toContain("My Other App");
    expect(result.html).toContain("#1a1a2e");
    expect(result.withinBudget).toBe(true);
  });

  it("default title when none configured", () => {
    const result = generateFirst8KB();
    expect(result.html).toContain("<title>Loading...</title>");
  });

  it("default background when none configured", () => {
    const result = generateFirst8KB();
    expect(result.html).toContain("#ffffff");
  });
});
