/**
 * @module plugins/html-entry-plugin
 * @description Handles index.html as an entry point. Extracts script/link
 * references, rewrites them with hashed bundle paths, and emits the
 * processed HTML as an asset in the output directory.
 */

import { generateBootstrap } from "../build/bootstrap.js";
import type {
  Plugin,
  NormalizedOutputOptions,
  OutputBundle,
} from "../types.js";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname, basename } from "node:path";

/** Configuration for the HTML entry plugin. */
export interface HtmlEntryOptions {
  /** Path to the HTML file. Default: index.html in the project root. */
  readonly htmlPath?: string;
}

/**
 * Create the HTML entry plugin.
 * Reads index.html, processes it after bundling, and emits it with
 * correct asset references.
 */
export const htmlEntryPlugin = (options?: HtmlEntryOptions): Plugin => {
  let htmlContent: string | null = null;
  let htmlDir: string = process.cwd();
  const cssFiles: string[] = [];

  return {
    name: "steamroller:html-entry",

    transform(_code: string, id: string): null {
      // Track CSS files for later HTML link injection.
      // The CSS plugin processes CSS first, so by transform time we know it's CSS.
      if (id.endsWith(".css") || id.endsWith(".scss") || id.endsWith(".less")) {
        const name = id.split("/").pop() ?? "styles.css";
        if (!cssFiles.includes(name)) {
          cssFiles.push(name);
        }
      }
      return null;
    },

    buildStart(inputOptions: unknown): void {
      // Find and read index.html — search CWD and entry file directories
      if (options?.htmlPath) {
        const htmlPath = resolve(options.htmlPath);
        if (existsSync(htmlPath)) {
          htmlContent = readFileSync(htmlPath, "utf-8");
          htmlDir = dirname(htmlPath);
          return;
        }
      }

      // Search for index.html near the entry file or CWD
      const opts = inputOptions as {
        input?: Record<string, string> | string[];
      };
      const searchDirs = [process.cwd()];
      if (opts?.input) {
        const entries =
          typeof opts.input === "object" && !Array.isArray(opts.input)
            ? Object.values(opts.input)
            : Array.isArray(opts.input)
              ? opts.input
              : [];
        for (const entry of entries) {
          searchDirs.push(dirname(entry));
          // Also check parent directory (entry might be in src/)
          searchDirs.push(dirname(dirname(entry)));
        }
      }

      for (const dir of searchDirs) {
        const candidate = resolve(dir, "index.html");
        if (existsSync(candidate)) {
          htmlContent = readFileSync(candidate, "utf-8");
          htmlDir = dirname(candidate);
          return;
        }
      }
    },

    generateBundle(
      outputOptions: NormalizedOutputOptions,
      bundle: OutputBundle,
    ): void {
      if (!htmlContent) return;

      let html = htmlContent;
      const base = outputOptions.base ?? "/";
      const prefix = base === "/" ? "./" : base;

      // Find all chunks in the bundle
      const jsChunks: string[] = [];
      const cssAssets: string[] = [];

      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type === "chunk") {
          jsChunks.push(fileName);
        } else if (item.type === "asset" && fileName.endsWith(".css")) {
          cssAssets.push(fileName);
        }
      }

      // Also include CSS files tracked during transform phase.
      // Try both root-level and assets/ paths to match assetFileNames patterns.
      for (const css of cssFiles) {
        if (!cssAssets.includes(css) && !cssAssets.includes(`assets/${css}`)) {
          // Check if the file exists at assets/ path
          const assetsDir = outputOptions.assetsDir ?? "assets";
          cssAssets.push(`${assetsDir}/${css}`);
        }
      }

      // Remove original <script type="module" src="..."> tags
      // Loop to handle any residual matches after replacement
      const scriptTypeModuleRe =
        /<script\s+[^>]*type\s*=\s*["']module["'][^>]*src\s*=\s*["'][^"']*["'][^>]*>\s*<\/script>/gi;
      const scriptSrcTypeRe =
        /<script\s+[^>]*src\s*=\s*["'][^"']*["'][^>]*type\s*=\s*["']module["'][^>]*>\s*<\/script>/gi;
      while (scriptTypeModuleRe.test(html)) {
        html = html.replace(scriptTypeModuleRe, "");
      }
      while (scriptSrcTypeRe.test(html)) {
        html = html.replace(scriptSrcTypeRe, "");
      }

      // Inject bundled JS before </body>
      const jsScripts = jsChunks
        .map(
          (f) =>
            `<script type="module" crossorigin src="${prefix}${f}"></script>`,
        )
        .join("\n    ");

      // Inject CSS before </head>
      const cssLinks = cssAssets
        .map((f) => `<link rel="stylesheet" crossorigin href="${prefix}${f}">`)
        .join("\n    ");

      if (cssLinks) {
        html = html.replace("</head>", `    ${cssLinks}\n  </head>`);
      }
      if (jsScripts) {
        // Inject bootstrap IIFE before module scripts (§9.3: first 8 KB)
        const bootstrap = `<script>${generateBootstrap()}</script>`;
        html = html.replace(
          "</body>",
          `    ${bootstrap}\n    ${jsScripts}\n  </body>`,
        );
      }

      // Emit as asset
      (bundle as Record<string, unknown>)["index.html"] = {
        type: "asset" as const,
        fileName: "index.html",
        name: "index.html",
        names: ["index.html"],
        needsCodeReference: false,
        originalFileName: null,
        originalFileNames: [],
        source: html,
      };
    },
  };
};
