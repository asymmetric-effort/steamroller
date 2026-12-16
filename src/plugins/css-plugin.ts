/**
 * @module plugins/css-plugin
 * @description Built-in CSS plugin for steamroller.
 * Handles .css file imports: plain CSS is collected and emitted as an asset,
 * while .module.css files are transformed into JS modules exporting
 * scoped class name mappings alongside the emitted CSS asset.
 */

import { readFileSync as _readFileSync } from "node:fs";
import type { Plugin, TransformResult, LoadResult } from "../types.js";
import type { CSSModuleMapping } from "../css/css-modules.js";
import { parseCSS } from "../css/css-parser.js";
import { printCSS } from "../css/css-printer.js";
import { processCSSModule, generateJSMapping } from "../css/css-modules.js";
import { minifyCSS } from "../css/css-minifier.js";
import {
  detectPreprocessor,
  compileSass,
  compileLess,
  detectPostCSSConfig,
  applyPostCSS,
} from "../css/preprocessors.js";

/** Options for the CSS plugin. */
export interface CSSPluginOptions {
  /** Whether to minify CSS output. Default: false. */
  readonly minify?: boolean;
  /** Whether to enable CSS Modules for .module.css files. Default: true. */
  readonly modules?: boolean;
  /** Banner string to prepend to all CSS output. */
  readonly banner?: string;
}

/**
 * Check whether a file path is a CSS file.
 *
 * @param id - The module ID / file path.
 * @returns True if the file has a .css extension.
 */
export const isCSSFile = (id: string): boolean => {
  return /\.css$/.test(id);
};

/**
 * Check whether a file path is a CSS preprocessor file (.scss, .sass, .less).
 */
const isPreprocessorFile = (id: string): boolean => {
  return /\.(scss|sass|less)$/.test(id);
};

/**
 * Check whether a file is any style file (CSS or preprocessor).
 */
const isStyleFile = (id: string): boolean => {
  return isCSSFile(id) || isPreprocessorFile(id);
};

/**
 * Check whether a file path is a CSS Module file.
 *
 * @param id - The module ID / file path.
 * @returns True if the file has a .module.css extension.
 */
export const isCSSModuleFile = (id: string): boolean => {
  return /\.module\.css$/.test(id);
};

/**
 * Process CSS source into a transform result.
 * Shared by both sync (CSS/SCSS) and async (Less) paths.
 * If postcssPlugins is provided, returns a Promise (PostCSS is async).
 */
const processCSS = (
  cssSource: string,
  id: string,
  enableModules: boolean,
  minify: boolean,
  collectedCSS: Map<string, string>,
  postcssPlugins?: unknown[],
): TransformResult | Promise<TransformResult> => {
  // Apply PostCSS if plugins are configured
  if (postcssPlugins && postcssPlugins.length > 0) {
    return applyPostCSS(cssSource, postcssPlugins, id).then((processed) =>
      processCSSSync(processed, id, enableModules, minify, collectedCSS),
    );
  }
  return processCSSSync(cssSource, id, enableModules, minify, collectedCSS);
};

/**
 * Synchronous CSS processing (after any async preprocessing is done).
 */
const processCSSSync = (
  cssSource: string,
  id: string,
  enableModules: boolean,
  minify: boolean,
  collectedCSS: Map<string, string>,
): TransformResult => {
  const ast = parseCSS(cssSource);

  // CSS Modules: .module.css files
  if (enableModules && isCSSModuleFile(id)) {
    const result = processCSSModule(ast, id);
    let finalAST = result.ast;

    if (minify) {
      finalAST = minifyCSS(finalAST);
    }

    const cssOutput = printCSS(finalAST, { minify });
    collectedCSS.set(id, cssOutput);

    const assetFileName = id
      .replace(/^.*\//, "")
      .replace(/\.module\.css$/, ".css");

    const jsMapping = generateJSMapping(result.mapping, result.composes);

    const jsCode = [
      jsMapping.trim(),
      `/* CSS Module: ${assetFileName} */`,
    ].join("\n");

    return {
      code: jsCode,
      map: { mappings: "" },
      meta: {
        css: cssOutput,
        cssModuleMapping: result.mapping,
      },
    };
  }

  // Plain CSS: side-effect import
  let finalAST = ast;
  if (minify) {
    finalAST = minifyCSS(finalAST);
  }

  const cssOutput = printCSS(finalAST, { minify });
  collectedCSS.set(id, cssOutput);

  return {
    code: `/* CSS: ${id.replace(/^.*\//, "")} */\nexport default undefined;\n`,
    map: { mappings: "" },
    meta: {
      css: cssOutput,
    },
  };
};

/**
 * Create the built-in CSS plugin.
 *
 * @param options - Plugin options.
 * @returns A Plugin that handles .css and .module.css imports.
 */
export const cssPlugin = (options?: CSSPluginOptions): Plugin => {
  const minify = options?.minify ?? false;
  const enableModules = options?.modules ?? true;
  const cssBanner = options?.banner ?? "";
  const collectedCSS = new Map<string, string>();
  /** Cache of CSS Module mappings by file path, for cross-file composes resolution. */
  const moduleMappings = new Map<string, CSSModuleMapping>();

  // Auto-detect PostCSS config from project root
  const postcssConfig = detectPostCSSConfig(process.cwd());
  const postcssPlugins = postcssConfig?.plugins ?? [];

  return {
    name: "steamroller:css",

    resolveId(source: string, importer: string | undefined) {
      if (!isStyleFile(source)) {
        return null;
      }
      // Let the default resolver handle path resolution
      return null;
    },

    load(id: string): LoadResult {
      if (!isStyleFile(id)) {
        return null;
      }
      // Read CSS and process it in the load hook to prevent the JS parser
      // from seeing CSS syntax. Returns a JS module with side-effect CSS.
      const cleanId = id.split("?")[0];
      let cssContent: string;
      try {
        cssContent = _readFileSync(cleanId, "utf-8");
      } catch {
        return null;
      }

      // Preprocess SCSS (sync) in load; Less (async) deferred to transform
      const preprocessorType = detectPreprocessor(cleanId);
      if (preprocessorType === "less") {
        // Less is async — return stub JS, process in transform via meta
        return {
          code: `/* CSS: ${cleanId} */\nexport default undefined;\n`,
          map: { mappings: "" },
          meta: { rawCSS: cssContent, cssId: cleanId, needsLess: true },
        };
      }

      let cssSource = cssContent;
      if (preprocessorType === "scss") {
        const result = compileSass(cssContent, cleanId);
        cssSource = result.css;
      }

      return processCSS(
        cssSource,
        cleanId,
        enableModules,
        minify,
        collectedCSS,
        postcssPlugins,
      ) as LoadResult;
    },

    transform(
      code: string,
      id: string,
    ): TransformResult | Promise<TransformResult> {
      if (!isStyleFile(id)) {
        return null;
      }

      // If the load hook already processed this CSS file, skip transform.
      // The load hook handles plain CSS and SCSS; only Less needs transform (async).
      if (code.startsWith("/* CSS:") || code.startsWith("export default")) {
        return null;
      }

      // Preprocess SCSS/Less to plain CSS before parsing
      const preprocessorType = detectPreprocessor(id);
      if (preprocessorType === "less") {
        // Less compilation is async — return a promise
        return compileLess(code, id).then((lessResult) =>
          processCSS(
            lessResult.css,
            id,
            enableModules,
            minify,
            collectedCSS,
            postcssPlugins,
          ),
        );
      }

      let cssSource = code;
      if (preprocessorType === "scss") {
        const result = compileSass(code, id);
        cssSource = result.css;
      }

      return processCSS(
        cssSource,
        id,
        enableModules,
        minify,
        collectedCSS,
        postcssPlugins,
      );
    },

    generateBundle() {
      // Emit collected CSS as assets with optional banner
      for (const [id, css] of collectedCSS) {
        const fileName = id
          .replace(/^.*\//, "")
          .replace(/\.module\.css$/, ".css");
        const finalCss = cssBanner ? cssBanner + "\n" + css : css;
        if (typeof this?.emitFile === "function") {
          this.emitFile({
            type: "asset",
            name: fileName,
            source: finalCss,
          });
        }
      }
    },
  };
};

/**
 * Check whether any input files or their dependencies import CSS files,
 * and if so, check whether a CSS plugin is already registered.
 * Returns the built-in plugin if needed, or null if not.
 *
 * @param inputFiles - Array of input file paths.
 * @param existingPlugins - Currently registered plugins.
 * @returns The css plugin if needed, or null.
 */
export const maybeCreateCSSPlugin = (
  inputFiles: ReadonlyArray<string>,
  existingPlugins: ReadonlyArray<Plugin>,
): Plugin | null => {
  const hasCSSInputs = inputFiles.some((file) => isCSSFile(file));

  // Even if no direct CSS inputs, auto-register for CSS imports found during bundling
  // Check if a CSS plugin is already registered
  const cssPluginNames = [
    "css",
    "steamroller:css",
    "rollup-plugin-css-only",
    "rollup-plugin-postcss",
    "@rollup/plugin-css",
  ];

  const hasExistingCSSPlugin = existingPlugins.some((plugin) =>
    cssPluginNames.some(
      (name) =>
        plugin.name === name || plugin.name.toLowerCase().includes("css"),
    ),
  );

  if (hasExistingCSSPlugin) {
    return null;
  }

  // Auto-register the CSS plugin - it will only activate for .css imports
  return cssPlugin();
};
