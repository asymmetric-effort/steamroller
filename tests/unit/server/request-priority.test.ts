import { describe, it, expect } from "bun:test";
import {
  toRFC9218Priority,
  parseRFC9218Priority,
  toFetchPriority,
  isValidRFC9218,
} from "../../../src/server/request-priority.js";

describe("request priority", () => {
  it("maps high to RFC 9218 u=1", () => {
    expect(toRFC9218Priority("high")).toBe("u=1");
  });

  it("maps low to RFC 9218 u=5", () => {
    expect(toRFC9218Priority("low")).toBe("u=5");
  });

  it("parses u=1 as high", () => {
    expect(parseRFC9218Priority("u=1")).toBe("high");
  });

  it("parses u=5 as low", () => {
    expect(parseRFC9218Priority("u=5")).toBe("low");
  });

  it("parses u=0 as high", () => {
    expect(parseRFC9218Priority("u=0")).toBe("high");
  });

  it("parses u=2 as high", () => {
    expect(parseRFC9218Priority("u=2")).toBe("high");
  });

  it("parses u=3 as low", () => {
    expect(parseRFC9218Priority("u=3")).toBe("low");
  });

  it("null header defaults to low", () => {
    expect(parseRFC9218Priority(null)).toBe("low");
  });

  it("empty header defaults to low", () => {
    expect(parseRFC9218Priority("")).toBe("low");
  });

  it("toFetchPriority returns same string", () => {
    expect(toFetchPriority("high")).toBe("high");
    expect(toFetchPriority("low")).toBe("low");
  });

  it("validates correct RFC 9218 headers", () => {
    expect(isValidRFC9218("u=0")).toBe(true);
    expect(isValidRFC9218("u=7")).toBe(true);
    expect(isValidRFC9218("u=1")).toBe(true);
    expect(isValidRFC9218("u=5, i")).toBe(true);
  });

  it("rejects invalid RFC 9218 headers", () => {
    expect(isValidRFC9218("high")).toBe(false);
    expect(isValidRFC9218("u=9")).toBe(false);
    expect(isValidRFC9218("")).toBe(false);
  });
});
