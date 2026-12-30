/**
 * @module build-api
 * @description esbuild-compatible build() API for steamroller.
 * Translates esbuild-style options into rollup() + generate()/write() calls
 * and returns an esbuild-like result object.
 */

import { resolve } from "node:path";
import { rollup } from "./steamroller.js";
import { zstdEncode } from "./build/zstd-encoder.js";
import { checkLoadBudget } from "./build/load-budget.js";
import type {
  InputOptions,
  OutputOptions,
  ModuleFormat,
  RollupLog,
  OutputChunk,
  OutputAsset,
  Plugin,
} from "./types.js";

// ============================================================
// Public types
// ============================================================

/**
 * A build output asset entry for the generateBundle hook.
 * Represents a single file in the output bundle before writing.
 */
export interface SteamrollerOutputAsset {
  /** Asset type — always "asset" for non-JS files, "chunk" for JS. */
  readonly type: "asset" | "chunk";
  /** The file content as a string (text assets) or Uint8Array (binary). */
  source: string | Uint8Array;
}

/**
 * Plugin interface for the build() API.
 *
 * Provides three optional hooks that run at different stages of the build:
 * - `generateBundle` — after bundling, before writing (modify/add assets)
 * - `transformIndexHtml` — transform HTML entry content before writing
 * - `closeBundle` — after all files are written to disk (post-processing)
 *
 * Plugins execute in array order. For `transformIndexHtml`, each plugin
 * receives the previous plugin's output.
 */
export interface SteamrollerPlugin {
  /** Plugin name, used in error messages. */
  readonly name: string;

  /**
   * Called after bundling but before files are written to disk.
   * The bundle object maps filenames to their content. Plugins can
   * modify existing entries or add new ones (e.g., inject CSS banners,
   * add additional assets).
   *
   * @param options - Build context with the output directory path.
   * @param bundle - Mutable map of output filename → asset content.
   */
  readonly generateBundle?: (
    options: { readonly outdir: string },
    bundle: Record<string, SteamrollerOutputAsset>,
  ) => void | Promise<void>;

  /**
   * Called with the contents of index.html (or any .html asset) before
   * it is written to disk. Returns the modified HTML string. Plugins
   * run in array order — each receives the previous plugin's output.
   *
   * @param html - The current HTML content.
   * @returns Modified HTML, or void/undefined to leave unchanged.
   */
  readonly transformIndexHtml?: (
    html: string,
  ) => string | void | Promise<string | void>;

  /**
   * Called after all output files have been written to disk.
   * Used for post-processing: generating additional files, running
   * validation, or modifying output files.
   *
   * @param options - Build context with the output directory path.
   */
  readonly closeBundle?: (options: {
    readonly outdir: string;
  }) => void | Promise<void>;
}

/** Supported esbuild-style output formats. */
export type BuildFormat = "esm" | "iife" | "cjs";

/** Supported esbuild-style platform targets. */
export type BuildPlatform = "browser" | "node" | "neutral";

/** A single output file produced by a build. */
export interface BuildOutputFile {
  /** Absolute or relative path where the file would be written. */
  readonly path: string;
  /** The file contents as a Uint8Array. */
  readonly contents: Uint8Array;
  /** The file contents as a UTF-8 string. */
  readonly text: string;
}

/** Structured error or warning from a build. */
export interface BuildMessage {
  readonly text: string;
  readonly location?: {
    readonly file?: string;
    readonly line?: number;
    readonly column?: number;
  } | null;
}

/** The result object returned by build(). */
export interface BuildResult {
  /** Output files produced by the build. */
  readonly outputFiles: ReadonlyArray<BuildOutputFile>;
  /** Errors encountered during the build (empty on success). */
  readonly errors: ReadonlyArray<BuildMessage>;
  /** Warnings encountered during the build. */
  readonly warnings: ReadonlyArray<BuildMessage>;
}

/** Options accepted by the build() function, following esbuild conventions. */
export interface BuildOptions {
  /** Entry point file paths. */
  readonly entryPoints?: ReadonlyArray<string>;
  /** Output directory (used when there are multiple entry points or when outfile is not set). */
  readonly outdir?: string;
  /** Output file path (used for a single entry point). */
  readonly outfile?: string;
  /** Output format: "esm", "iife", or "cjs". Default: "esm". */
  readonly format?: BuildFormat;
  /** Whether to bundle dependencies into the output. Defaults to false. */
  readonly bundle?: boolean;
  /** Whether to minify the output. Defaults to false. */
  readonly minify?: boolean;
  /** Module specifiers to exclude from the bundle. */
  readonly external?: ReadonlyArray<string>;
  /** Whether to generate source maps. */
  readonly sourcemap?: boolean | "inline" | "external";
  /** ECMAScript target for syntax downleveling. Supported: "esnext" (default), "es2022", "es2021", "es2020". When set, syntax newer than the target is transformed to equivalent older syntax. */
  readonly target?: string;
  /** Target platform. */
  readonly platform?: BuildPlatform;
  /** Text to prepend to output files, keyed by file type. */
  readonly banner?: Readonly<Record<string, string>>;
  /** Map of import specifiers to replacement paths (resolved relative to cwd). */
  readonly alias?: Readonly<Record<string, string>>;
  /** Enable code splitting for ESM output. Shared modules are extracted into separate chunks. */
  readonly splitting?: boolean;
  /** Naming pattern for generated chunks. Supports [name] and [hash] placeholders. */
  readonly chunkNames?: string;
  /** Compile-time constant replacement. Keys are identifiers or dotted paths. */
  readonly define?: Readonly<Record<string, string>>;
  /** Whether to write output files to disk. Default: true. */
  readonly write?: boolean;
  /** Plugins to run during the build. Hooks execute in array order. */
  readonly plugins?: ReadonlyArray<SteamrollerPlugin>;
}

// ============================================================
// Format mapping
// ============================================================

/**
 * Maps an esbuild-style format string to a rollup ModuleFormat.
 *
 * @param format - The esbuild format ("esm" or "iife").
 * @returns The corresponding rollup ModuleFormat.
 */
export const mapFormat = (format: BuildFormat | undefined): ModuleFormat => {
  switch (format) {
    case "esm":
      return "es";
    case "iife":
      return "iife";
    case "cjs":
      return "cjs";
    default:
      return "es";
  }
};

// ============================================================
// Sourcemap mapping
// ============================================================

/**
 * Maps the esbuild-style sourcemap option to the rollup sourcemap option.
 *
 * @param sourcemap - The esbuild sourcemap option.
 * @returns The rollup-compatible sourcemap option.
 */
const mapSourcemap = (
  sourcemap: boolean | "inline" | "external" | undefined,
): boolean | "inline" | "hidden" => {
  if (sourcemap === true || sourcemap === "external") {
    return true;
  }
  if (sourcemap === "inline") {
    return "inline";
  }
  return false;
};

// ============================================================
// build()
// ============================================================

/**
 * Build JavaScript bundles using an esbuild-compatible interface.
 *
 * Internally delegates to steamroller's rollup() + generate() pipeline,
 * translating esbuild-style options to rollup options and converting
 * the output back into an esbuild-like result object.
 *
 * @param options - esbuild-style build options.
 * @returns A BuildResult containing output files, errors, and warnings.
 */
export const build = async (options: BuildOptions): Promise<BuildResult> => {
  const errors: Array<BuildMessage> = [];
  const warnings: Array<BuildMessage> = [];

  // Determine entry points
  const entryPoints = options.entryPoints ?? [];
  if (entryPoints.length === 0) {
    errors.push({ text: "No entry points provided" });
    return { outputFiles: [], errors, warnings };
  }

  // Validate splitting constraints
  if (options.splitting) {
    if (options.outfile) {
      errors.push({
        text: "splitting requires outdir, not outfile — multiple chunks cannot be written to a single file",
      });
      return { outputFiles: [], errors, warnings };
    }
    if (options.format && options.format !== "esm") {
      errors.push({
        text: `splitting is only supported with format "esm", got "${options.format}"`,
      });
      return { outputFiles: [], errors, warnings };
    }
  }

  // Build the input option — single string for one entry, array for multiple
  const input: string | ReadonlyArray<string> =
    entryPoints.length === 1 ? entryPoints[0] : entryPoints;

  // Map external option
  const external: ReadonlyArray<string> | undefined = options.external;

  // Build plugins array
  const plugins: Array<Plugin> = [];

  // Alias plugin: remap import specifiers to cwd-relative paths
  if (options.alias) {
    // Sort by key length descending — longer (more specific) keys match first.
    // "specifyjs/hooks" must match before "specifyjs".
    const aliasEntries = Object.entries(options.alias).sort(
      (a, b) => b[0].length - a[0].length,
    );
    plugins.push({
      name: "steamroller-alias",
      resolveId(source: string) {
        for (let i = 0; i < aliasEntries.length; i++) {
          const [key, value] = aliasEntries[i];
          if (source === key) {
            return resolve(process.cwd(), value);
          }
          if (source.startsWith(key + "/")) {
            // Prefix match: only valid when the value is a directory-like
            // path (no file extension). File paths like "./src/index.ts"
            // should not have subpaths appended.
            const hasFileExt = /\.\w+$/.test(value);
            if (hasFileExt) continue;
            const remainder = source.slice(key.length);
            return resolve(process.cwd(), value + remainder);
          }
        }
        return null;
      },
    });
  }

  // Translate to rollup InputOptions
  const inputOptions: InputOptions & Record<string, unknown> = {
    input,
    external: external as InputOptions["external"],
    plugins: plugins.length > 0 ? plugins : undefined,
    treeshake: options.bundle !== false,
    ...(options.define ? { define: options.define } : {}),
    onLog: (_level, log) => {
      const rollupLog = log as RollupLog;
      warnings.push({
        text: typeof log === "string" ? log : rollupLog.message,
        location: rollupLog.loc
          ? {
              file: rollupLog.loc.file,
              line: rollupLog.loc.line,
              column: rollupLog.loc.column,
            }
          : null,
      });
    },
  };

  // Determine output file/dir
  const outfile = options.outfile;
  const outdir = options.outdir ?? (outfile ? undefined : "dist");

  // Translate to rollup OutputOptions
  const outputOptions: OutputOptions = {
    format: mapFormat(options.format),
    file: outfile,
    dir: outdir,
    sourcemap: mapSourcemap(options.sourcemap),
    compact: options.minify === true,
    target: options.target,
    banner: options.banner?.js,
    chunkFileNames: options.splitting ? options.chunkNames : undefined,
    // When splitting is explicitly false, inline everything into single chunks.
    // When splitting is true or unset with multiple entries, allow code splitting.
    inlineDynamicImports: options.splitting === false ? true : undefined,
  };

  try {
    const bundle = await rollup(inputOptions);

    try {
      const result = await bundle.generate(outputOptions);
      const userPlugins = options.plugins ?? [];
      const effectiveOutdir = outdir ?? "dist";

      // Build a mutable bundle map for generateBundle plugins.
      // Keys are relative filenames, values are { type, source }.
      const bundleMap: Record<string, SteamrollerOutputAsset> = {};

      for (let i = 0; i < result.output.length; i++) {
        const item = result.output[i];
        if (item.type === "chunk") {
          const chunk = item as OutputChunk;
          bundleMap[chunk.fileName] = {
            type: "chunk",
            source: chunk.code,
          };
          if (chunk.map) {
            bundleMap[`${chunk.fileName}.map`] = {
              type: "asset",
              source: JSON.stringify(chunk.map),
            };
          }
        } else if (item.type === "asset") {
          const asset = item as OutputAsset;
          bundleMap[asset.fileName] = {
            type: "asset",
            source: asset.source,
          };
        }
      }

      // ── generateBundle hook ──────────────────────────────────
      // Runs after bundling, before writing. Plugins can modify
      // existing entries or add new ones.
      for (const plugin of userPlugins) {
        if (plugin.generateBundle) {
          await plugin.generateBundle({ outdir: effectiveOutdir }, bundleMap);
        }
      }

      // ── transformIndexHtml hook ──────────────────────────────
      // For each .html asset in the bundle, run through all plugins
      // in order. Each plugin receives the previous plugin's output.
      for (const fileName of Object.keys(bundleMap)) {
        if (!fileName.endsWith(".html")) continue;
        const entry = bundleMap[fileName];
        if (typeof entry.source !== "string") continue;

        let html = entry.source;
        for (const plugin of userPlugins) {
          if (plugin.transformIndexHtml) {
            const transformed = await plugin.transformIndexHtml(html);
            if (typeof transformed === "string") {
              html = transformed;
            }
          }
        }
        entry.source = html;
      }

      // ── Convert bundle map to esbuild-style outputFiles ──────
      const outputFiles: Array<BuildOutputFile> = [];
      const encoder = new TextEncoder();

      for (const [fileName, entry] of Object.entries(bundleMap)) {
        // When outfile is set, the main JS chunk uses outfile as its path.
        // All other files (assets, sourcemaps) use outdir-relative paths.
        let filePath: string;
        if (outfile && entry.type === "chunk" && !fileName.endsWith(".map")) {
          filePath = outfile;
        } else if (outdir) {
          filePath = `${outdir}/${fileName}`;
        } else {
          filePath = fileName;
        }

        const text =
          typeof entry.source === "string"
            ? entry.source
            : new TextDecoder().decode(entry.source);
        const contents =
          typeof entry.source === "string"
            ? encoder.encode(entry.source)
            : new Uint8Array(entry.source);
        outputFiles.push({ path: filePath, contents, text });
      }

      // Generate zstd-compressed variants for JS files (§9.1)
      const jsFiles = outputFiles.filter(
        (f) => f.path.endsWith(".js") && !f.path.endsWith(".map"),
      );
      for (const jsFile of jsFiles) {
        const compressed = zstdEncode(jsFile.contents);
        outputFiles.push({
          path: `${jsFile.path}.zst`,
          contents: new Uint8Array(compressed),
          text: "", // Binary content — text representation not meaningful
        });
      }

      // Check load budget (§9.2) — emit warnings if output exceeds thresholds
      const zstSizes = outputFiles
        .filter((f) => f.path.endsWith(".zst"))
        .map((f) => f.contents.length);
      if (zstSizes.length > 0) {
        const budgetResult = checkLoadBudget(zstSizes);
        for (const violation of budgetResult.violations) {
          warnings.push({
            text: `Load budget "${violation.mark}" exceeded: ${violation.actualBytes} bytes > ${violation.budgetBytes} bytes (at 64 kbps / 8 KB/s)`,
          });
        }
      }

      // Write output files to disk if write !== false (default: true)
      if (options.write !== false && outputFiles.length > 0) {
        const { mkdirSync, writeFileSync } = await import("node:fs");
        const { dirname: dirnameFn } = await import("node:path");
        for (const file of outputFiles) {
          const dir = dirnameFn(file.path);
          mkdirSync(dir, { recursive: true });
          writeFileSync(file.path, file.contents);
        }
      }

      // ── closeBundle hook ─────────────────────────────────────
      // Runs after all files are written. Plugins can generate
      // additional files, run validation, or modify output.
      for (const plugin of userPlugins) {
        if (plugin.closeBundle) {
          await plugin.closeBundle({ outdir: effectiveOutdir });
        }
      }

      await bundle.close();
      return { outputFiles, errors, warnings };
    } catch (generateError: unknown) {
      await bundle.close();
      throw generateError;
    }
  } catch (buildError: unknown) {
    const message =
      buildError instanceof Error ? buildError.message : String(buildError);
    errors.push({ text: message });
    return { outputFiles: [], errors, warnings };
  }
};
