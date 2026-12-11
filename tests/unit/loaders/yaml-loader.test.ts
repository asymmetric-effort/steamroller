import { describe, it, expect } from "bun:test";
import {
  parseSimpleYAML,
  isYAMLFile,
} from "../../../src/loaders/yaml-loader.js";

describe("YAML loader", () => {
  it("detects .yml files", () => {
    expect(isYAMLFile("config.yml")).toBe(true);
    expect(isYAMLFile("config.yaml")).toBe(true);
    expect(isYAMLFile("config.json")).toBe(false);
  });

  it("parses string values", () => {
    const data = parseSimpleYAML('name: "steamroller"');
    expect(data.name).toBe("steamroller");
  });

  it("parses number values", () => {
    const data = parseSimpleYAML("count: 42\nprice: 3.14");
    expect(data.count).toBe(42);
    expect(data.price).toBe(3.14);
  });

  it("parses boolean values", () => {
    const data = parseSimpleYAML("enabled: true\ndisabled: false");
    expect(data.enabled).toBe(true);
    expect(data.disabled).toBe(false);
  });

  it("parses null values", () => {
    const data = parseSimpleYAML("empty: null\ntilde: ~");
    expect(data.empty).toBeNull();
    expect(data.tilde).toBeNull();
  });

  it("skips comments", () => {
    const data = parseSimpleYAML("# comment\nkey: value");
    expect(data.key).toBe("value");
    expect(data["# comment"]).toBeUndefined();
  });

  it("handles empty input", () => {
    const data = parseSimpleYAML("");
    expect(Object.keys(data).length).toBe(0);
  });

  it("handles unquoted string values", () => {
    const data = parseSimpleYAML("name: hello world");
    expect(data.name).toBe("hello world");
  });
});
