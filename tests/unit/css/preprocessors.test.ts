import { describe, it, expect } from "bun:test";
import { detectPreprocessor } from "../../../src/css/preprocessors.js";

describe("CSS preprocessors", () => {
  it("detects scss extension", () => {
    expect(detectPreprocessor("style.scss")).toBe("scss");
  });

  it("detects sass extension", () => {
    expect(detectPreprocessor("style.sass")).toBe("scss");
  });

  it("detects less extension", () => {
    expect(detectPreprocessor("style.less")).toBe("less");
  });

  it("detects plain css", () => {
    expect(detectPreprocessor("style.css")).toBe("css");
  });

  it("handles paths with directories", () => {
    expect(detectPreprocessor("/src/styles/main.scss")).toBe("scss");
  });
});
