import { describe, it, expect } from "bun:test";
import { generateHtmlShell } from "../../../src/html/html-shell.js";

describe("HTML shell", () => {
  it("generates valid HTML5 with DOCTYPE", () => {
    const html = generateHtmlShell();
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<html lang=");
    expect(html).toContain('<meta charset="utf-8">');
  });

  it("includes inline bootstrap script (no src attribute)", () => {
    const html = generateHtmlShell();
    expect(html).toContain("<script>(function()");
    expect(html).not.toContain("<script src=");
  });

  it("bootstrap is first executable script", () => {
    const html = generateHtmlShell();
    const firstScript = html.indexOf("<script>");
    const secondScript = html.indexOf("<script>", firstScript + 1);
    // Only one script tag
    expect(secondScript).toBe(-1);
  });

  it("includes upgrade message with data attribute", () => {
    const html = generateHtmlShell();
    expect(html).toContain("data-steamroller-upgrade");
  });

  it("includes noscript fallback", () => {
    const html = generateHtmlShell();
    expect(html).toContain("<noscript>");
  });

  it("includes SVG spinner with animation", () => {
    const html = generateHtmlShell();
    expect(html).toContain("<svg");
    expect(html).toContain("animateTransform");
  });

  it("spinner uses no JavaScript", () => {
    const html = generateHtmlShell();
    // The SVG section should not contain script tags
    const svgStart = html.indexOf("<svg");
    const svgEnd = html.indexOf("</svg>") + 6;
    const svg = html.substring(svgStart, svgEnd);
    expect(svg).not.toContain("<script");
  });

  it("uses configured title", () => {
    const html = generateHtmlShell({ title: "My App" });
    expect(html).toContain("<title>My App</title>");
  });

  it("uses configured background color", () => {
    const html = generateHtmlShell({ backgroundColor: "#1a1a2e" });
    expect(html).toContain("#1a1a2e");
  });

  it("escapes XSS in title", () => {
    const html = generateHtmlShell({ title: "<script>alert('xss')</script>" });
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  it("throws for spinner with script tags", () => {
    expect(() =>
      generateHtmlShell({
        spinnerSvg: '<svg><script>alert("x")</script></svg>',
      }),
    ).toThrow(/script/i);
  });

  it("defaults title to Loading...", () => {
    const html = generateHtmlShell();
    expect(html).toContain("<title>Loading...</title>");
  });

  it("defaults background to white", () => {
    const html = generateHtmlShell();
    expect(html).toContain("#ffffff");
  });
});
