import { describe, it, expect } from "bun:test";
import {
  generateSitemap,
  generateRobotsTxt,
  generateJsonLdTag,
  generateNoscriptTag,
  generateVersionMeta,
  specifyJsBuiltinPlugin,
} from "../../../src/plugins/specifyjs-builtins.js";

describe("specifyjs-builtins", () => {
  describe("generateSitemap", () => {
    it("generates valid XML with loc elements", () => {
      const xml = generateSitemap("https://example.com", [
        { path: "/", changefreq: "daily", priority: 1.0 },
        { path: "/about", changefreq: "monthly" },
      ]);
      expect(xml).toContain('<?xml version="1.0"');
      expect(xml).toContain("<urlset");
      expect(xml).toContain("<loc>https://example.com/</loc>");
      expect(xml).toContain("<loc>https://example.com/about</loc>");
      expect(xml).toContain("<changefreq>daily</changefreq>");
      expect(xml).toContain("<priority>1</priority>");
    });

    it("includes lastmod when provided", () => {
      const xml = generateSitemap("https://example.com", [
        { path: "/", lastmod: "2024-01-01" },
      ]);
      expect(xml).toContain("<lastmod>2024-01-01</lastmod>");
    });

    it("strips trailing slash from siteUrl", () => {
      const xml = generateSitemap("https://example.com/", [{ path: "/about" }]);
      expect(xml).toContain("<loc>https://example.com/about</loc>");
    });
  });

  describe("generateRobotsTxt", () => {
    it("generates default robots.txt with sitemap", () => {
      const txt = generateRobotsTxt("https://example.com");
      expect(txt).toContain("User-agent: *");
      expect(txt).toContain("Allow: /");
      expect(txt).toContain("Sitemap: https://example.com/sitemap.xml");
    });

    it("uses custom content when provided", () => {
      const txt = generateRobotsTxt(
        "https://example.com",
        "User-agent: Googlebot\nDisallow: /private",
      );
      expect(txt).toContain("Googlebot");
      expect(txt).not.toContain("Allow: /");
    });
  });

  describe("generateJsonLdTag", () => {
    it("generates script tag with JSON-LD", () => {
      const tag = generateJsonLdTag({ "@type": "Organization", name: "Test" });
      expect(tag).toContain('type="application/ld+json"');
      expect(tag).toContain('"@type":"Organization"');
    });
  });

  describe("generateNoscriptTag", () => {
    it("wraps content in noscript tags", () => {
      const tag = generateNoscriptTag("Please enable JavaScript");
      expect(tag).toBe("<noscript>Please enable JavaScript</noscript>");
    });
  });

  describe("generateVersionMeta", () => {
    it("generates meta tag with version", () => {
      const tag = generateVersionMeta("1.2.3");
      expect(tag).toBe('<meta name="version" content="1.2.3" />');
    });
  });

  describe("specifyJsBuiltinPlugin", () => {
    it("creates plugin with correct name", () => {
      const plugin = specifyJsBuiltinPlugin({});
      expect(plugin.name).toBe("steamroller:specifyjs-builtins");
    });

    it("emits sitemap.xml in generateBundle", () => {
      const plugin = specifyJsBuiltinPlugin({
        seo: {
          siteUrl: "https://test.com",
          routes: [{ path: "/" }],
        },
      });
      const bundle: Record<string, unknown> = {};
      (plugin.generateBundle as Function)({}, bundle);
      expect(bundle["sitemap.xml"]).toBeDefined();
      expect((bundle["sitemap.xml"] as any).source).toContain(
        "<loc>https://test.com/</loc>",
      );
    });

    it("emits robots.txt in generateBundle", () => {
      const plugin = specifyJsBuiltinPlugin({
        seo: {
          siteUrl: "https://test.com",
          routes: [{ path: "/" }],
        },
      });
      const bundle: Record<string, unknown> = {};
      (plugin.generateBundle as Function)({}, bundle);
      expect(bundle["robots.txt"]).toBeDefined();
      expect((bundle["robots.txt"] as any).source).toContain("Sitemap:");
    });

    it("emits llms.txt when configured", () => {
      const plugin = specifyJsBuiltinPlugin({
        llmsTxt: "# LLM Info\nThis is a test.",
      });
      const bundle: Record<string, unknown> = {};
      (plugin.generateBundle as Function)({}, bundle);
      expect(bundle["llms.txt"]).toBeDefined();
      expect((bundle["llms.txt"] as any).source).toContain("# LLM Info");
    });

    it("emits 404.html when configured", () => {
      const plugin = specifyJsBuiltinPlugin({
        notFoundPage: "<html><body>Not Found</body></html>",
      });
      const bundle: Record<string, unknown> = {};
      (plugin.generateBundle as Function)({}, bundle);
      expect(bundle["404.html"]).toBeDefined();
      expect((bundle["404.html"] as any).source).toContain("Not Found");
    });

    it("does not emit when features are not configured", () => {
      const plugin = specifyJsBuiltinPlugin({});
      const bundle: Record<string, unknown> = {};
      (plugin.generateBundle as Function)({}, bundle);
      expect(Object.keys(bundle)).toHaveLength(0);
    });

    it("injects JSON-LD into HTML via transformIndexHtml", () => {
      const plugin = specifyJsBuiltinPlugin({
        seo: {
          siteUrl: "https://test.com",
          routes: [],
          jsonLd: { "@type": "WebSite" },
        },
      });
      const html = (plugin as any).transformIndexHtml(
        "<html><head></head><body></body></html>",
      );
      expect(html).toContain("application/ld+json");
      expect(html).toContain('"@type":"WebSite"');
    });

    it("injects version meta tag", () => {
      const plugin = specifyJsBuiltinPlugin({ version: "2.0.0" });
      const html = (plugin as any).transformIndexHtml(
        "<html><head></head><body></body></html>",
      );
      expect(html).toContain('<meta name="version" content="2.0.0"');
    });

    it("injects noscript block", () => {
      const plugin = specifyJsBuiltinPlugin({ noscript: "JS required" });
      const html = (plugin as any).transformIndexHtml(
        "<html><head></head><body></body></html>",
      );
      expect(html).toContain("<noscript>JS required</noscript>");
    });

    it("features are independently configurable", () => {
      // Only noscript, nothing else
      const plugin = specifyJsBuiltinPlugin({ noscript: "No JS" });
      const bundle: Record<string, unknown> = {};
      (plugin.generateBundle as Function)({}, bundle);
      expect(bundle["sitemap.xml"]).toBeUndefined();
      expect(bundle["robots.txt"]).toBeUndefined();
      expect(bundle["llms.txt"]).toBeUndefined();
      expect(bundle["404.html"]).toBeUndefined();
    });
  });
});
