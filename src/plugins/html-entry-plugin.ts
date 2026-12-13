/**
 * @module plugins/html-entry-plugin
 * @description Handles index.html as an entry point. Extracts script/link
 * references, rewrites them with hashed bundle paths, and emits the
 * processed HTML as an asset in the output directory.
 */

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

  return {
    name: "steamroller:html-entry",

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

      // Remove original <script type="module" src="..."> tags
      html = html.replace(
        /<script\s+[^>]*type\s*=\s*["']module["'][^>]*src\s*=\s*["'][^"']*["'][^>]*>\s*<\/script>/gi,
        "",
      );
      // Also handle src before type
      html = html.replace(
        /<script\s+[^>]*src\s*=\s*["'][^"']*["'][^>]*type\s*=\s*["']module["'][^>]*>\s*<\/script>/gi,
        "",
      );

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
        html = html.replace("</body>", `    ${jsScripts}\n  </body>`);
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
