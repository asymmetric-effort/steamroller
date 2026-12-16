/**
 * @module plugins/specifyjs-builtins
 * @description Built-in SpecifyJS plugin jobs. Provides SEO output (sitemap,
 * robots.txt, llms.txt), HTML injection (JSON-LD, noscript, version meta),
 * and static hosting support (404.html) without requiring user-installed plugins.
 *
 * Each feature is independently enabled/disabled via config.
 */

import type {
  Plugin,
  NormalizedOutputOptions,
  OutputBundle,
} from "../types.js";
import { readFileSync } from "node:fs";

/** Route entry for sitemap generation. */
export interface SitemapRoute {
  readonly path: string;
  readonly lastmod?: string;
  readonly changefreq?:
    "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  readonly priority?: number;
}

/** SEO configuration. */
export interface SeoConfig {
  /** Base URL for the site (e.g., "https://example.com"). */
  readonly siteUrl: string;
  /** Routes to include in sitemap. */
  readonly routes: ReadonlyArray<SitemapRoute>;
  /** JSON-LD structured data to inject into HTML <head>. */
  readonly jsonLd?: Record<string, unknown>;
  /** Content for robots.txt (auto-generated if not provided). */
  readonly robotsTxt?: string;
}

/** Configuration for built-in SpecifyJS features. */
export interface SpecifyJsBuiltinConfig {
  /** SEO features: sitemap.xml, robots.txt. */
  readonly seo?: SeoConfig;
  /** LLMs.txt content for LLM consumption. */
  readonly llmsTxt?: string;
  /** Noscript HTML content to inject into <body>. */
  readonly noscript?: string;
  /** Version string to inject as <meta name="version">. Auto-reads package.json if true. */
  readonly version?: string | true;
  /** Content for 404.html static hosting fallback. */
  readonly notFoundPage?: string;
}

/**
 * Generate sitemap.xml content.
 */
export const generateSitemap = (
  siteUrl: string,
  routes: ReadonlyArray<SitemapRoute>,
): string => {
  const urlEntries = routes.map((route) => {
    const loc = `${siteUrl.replace(/\/$/, "")}${route.path}`;
    const parts = [`    <loc>${loc}</loc>`];
    if (route.lastmod) parts.push(`    <lastmod>${route.lastmod}</lastmod>`);
    if (route.changefreq)
      parts.push(`    <changefreq>${route.changefreq}</changefreq>`);
    if (route.priority !== undefined)
      parts.push(`    <priority>${route.priority}</priority>`);
    return `  <url>\n${parts.join("\n")}\n  </url>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlEntries,
    "</urlset>",
    "",
  ].join("\n");
};

/**
 * Generate robots.txt content.
 */
export const generateRobotsTxt = (siteUrl: string, custom?: string): string => {
  if (custom) return custom;
  return [
    "User-agent: *",
    "Allow: /",
    "",
    `Sitemap: ${siteUrl.replace(/\/$/, "")}/sitemap.xml`,
    "",
  ].join("\n");
};

/**
 * Generate JSON-LD script tag.
 */
export const generateJsonLdTag = (data: Record<string, unknown>): string => {
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
};

/**
 * Generate noscript block.
 */
export const generateNoscriptTag = (content: string): string => {
  return `<noscript>${content}</noscript>`;
};

/**
 * Generate version meta tag.
 */
export const generateVersionMeta = (version: string): string => {
  return `<meta name="version" content="${version}" />`;
};

/**
 * Read version from package.json in the current working directory.
 */
const readPackageVersion = (): string => {
  try {
    const content = readFileSync(`${process.cwd()}/package.json`, "utf-8");
    const pkg = JSON.parse(content);
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
};

/**
 * Create the built-in SpecifyJS plugin that handles SEO, HTML injection,
 * and static hosting features.
 */
export const specifyJsBuiltinPlugin = (
  config: SpecifyJsBuiltinConfig,
): Plugin => {
  const version =
    config.version === true ? readPackageVersion() : config.version;

  return {
    name: "steamroller:specifyjs-builtins",

    transformIndexHtml(html: string): string {
      let result = html;

      // Inject JSON-LD into <head>
      if (config.seo?.jsonLd) {
        const tag = generateJsonLdTag(config.seo.jsonLd);
        result = result.replace("</head>", `${tag}\n</head>`);
      }

      // Inject version meta into <head>
      if (version) {
        const tag = generateVersionMeta(version);
        result = result.replace("</head>", `${tag}\n</head>`);
      }

      // Inject noscript into <body>
      if (config.noscript) {
        const tag = generateNoscriptTag(config.noscript);
        result = result.replace("<body>", `<body>\n${tag}`);
      }

      return result;
    },

    generateBundle(
      _options: NormalizedOutputOptions,
      bundle: OutputBundle,
    ): void {
      // Emit sitemap.xml
      if (config.seo) {
        const sitemap = generateSitemap(config.seo.siteUrl, config.seo.routes);
        (bundle as Record<string, unknown>)["sitemap.xml"] = {
          type: "asset" as const,
          fileName: "sitemap.xml",
          name: "sitemap.xml",
          names: ["sitemap.xml"],
          needsCodeReference: false,
          originalFileName: null,
          originalFileNames: [],
          source: sitemap,
        };

        // Emit robots.txt
        const robots = generateRobotsTxt(
          config.seo.siteUrl,
          config.seo.robotsTxt,
        );
        (bundle as Record<string, unknown>)["robots.txt"] = {
          type: "asset" as const,
          fileName: "robots.txt",
          name: "robots.txt",
          names: ["robots.txt"],
          needsCodeReference: false,
          originalFileName: null,
          originalFileNames: [],
          source: robots,
        };
      }

      // Emit llms.txt
      if (config.llmsTxt) {
        (bundle as Record<string, unknown>)["llms.txt"] = {
          type: "asset" as const,
          fileName: "llms.txt",
          name: "llms.txt",
          names: ["llms.txt"],
          needsCodeReference: false,
          originalFileName: null,
          originalFileNames: [],
          source: config.llmsTxt,
        };
      }

      // Emit 404.html
      if (config.notFoundPage) {
        (bundle as Record<string, unknown>)["404.html"] = {
          type: "asset" as const,
          fileName: "404.html",
          name: "404.html",
          names: ["404.html"],
          needsCodeReference: false,
          originalFileName: null,
          originalFileNames: [],
          source: config.notFoundPage,
        };
      }
    },
  } as Plugin;
};
