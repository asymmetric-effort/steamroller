/**
 * @module css/preprocessors
 * @description CSS preprocessor support. Handles SCSS/Sass and Less compilation
 * by detecting the installed compiler and running it. PostCSS config is auto-detected
 * and applied to all CSS output.
 *
 * No user-installed plugin is required — steamroller auto-detects and runs the
 * preprocessor if the corresponding compiler package is available.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, extname } from "node:path";
import { createRequire } from "node:module";

const _require = createRequire(import.meta.url);

/** Supported CSS preprocessor types. */
export type PreprocessorType = "scss" | "sass" | "less" | "css";

/**
 * Detect the preprocessor type from a file extension.
 */
export const detectPreprocessor = (filePath: string): PreprocessorType => {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".scss" || ext === ".sass") return "scss";
  if (ext === ".less") return "less";
  return "css";
};

/**
 * Compile SCSS/Sass to CSS.
 * Uses the `sass` package if available, otherwise returns the source unchanged
 * with a warning.
 *
 * @param source - The SCSS source code.
 * @param filePath - The file path (for @import resolution).
 * @returns The compiled CSS.
 */
export const compileSass = (
  source: string,
  filePath: string,
): { css: string; warnings: string[] } => {
  const warnings: string[] = [];

  try {
    // Try to use the sass package
    const sass = _require("sass");
    const result = sass.compileString(source, {
      url: new URL(`file://${resolve(filePath)}`),
      loadPaths: [dirname(filePath)],
    });
    return { css: result.css, warnings };
  } catch (e: unknown) {
    if ((e as { code?: string }).code === "MODULE_NOT_FOUND") {
      warnings.push(
        `Sass compiler not found. Install "sass" package to compile ${filePath}. Passing through as plain CSS.`,
      );
      return { css: source, warnings };
    }
    throw e;
  }
};

/**
 * Compile Less to CSS.
 * Uses the `less` package if available, otherwise returns the source unchanged
 * with a warning.
 *
 * @param source - The Less source code.
 * @param filePath - The file path (for @import resolution).
 * @returns The compiled CSS.
 */
export const compileLess = async (
  source: string,
  filePath: string,
): Promise<{ css: string; warnings: string[] }> => {
  const warnings: string[] = [];

  try {
    const less = _require("less");
    const result = await less.render(source, {
      filename: filePath,
      paths: [dirname(filePath)],
    });
    return { css: result.css, warnings };
  } catch (e: unknown) {
    if ((e as { code?: string }).code === "MODULE_NOT_FOUND") {
      warnings.push(
        `Less compiler not found. Install "less" package to compile ${filePath}. Passing through as plain CSS.`,
      );
      return { css: source, warnings };
    }
    throw e;
  }
};

/**
 * Detect and load PostCSS config from the project root.
 *
 * @param projectRoot - The project root directory.
 * @returns The PostCSS config object, or null if not found.
 */
export const detectPostCSSConfig = (
  projectRoot: string,
): { plugins: unknown[] } | null => {
  const configNames = [
    "postcss.config.js",
    "postcss.config.cjs",
    "postcss.config.mjs",
    "postcss.config.ts",
  ];

  for (const name of configNames) {
    const configPath = join(projectRoot, name);
    if (existsSync(configPath)) {
      try {
        const config = _require(configPath);
        return { plugins: config.plugins ?? [] };
      } catch {
        return null;
      }
    }
  }

  return null;
};

/**
 * Apply PostCSS plugins to CSS content.
 *
 * @param css - The CSS to process.
 * @param plugins - PostCSS plugin instances.
 * @param filePath - The source file path.
 * @returns The processed CSS.
 */
export const applyPostCSS = async (
  css: string,
  plugins: unknown[],
  filePath: string,
): Promise<string> => {
  if (plugins.length === 0) return css;

  try {
    const postcss = _require("postcss");
    const result = await postcss(plugins).process(css, { from: filePath });
    return result.css;
  } catch (e: unknown) {
    if ((e as { code?: string }).code === "MODULE_NOT_FOUND") {
      return css; // PostCSS not installed — pass through
    }
    throw e;
  }
};
