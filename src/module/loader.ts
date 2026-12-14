/**
 * @module module/loader
 * @description Module loading pipeline for the bundler. Coordinates load hooks,
 * filesystem fallback, sequential transforms, AST parsing, and parallel
 * moduleParsed notifications with semaphore-based concurrency control.
 */

import { createSemaphore } from "../utils/semaphore.js";
import type { Semaphore } from "../utils/semaphore.js";
import type { FsModule } from "../fs/types.js";
import { parse } from "../parser/parser.js";
import { normalizePath } from "../utils/path.js";
import { extname } from "node:path";

/** JavaScript file extensions that are rejected for app source code. */
const REJECTED_JS_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".jsx"]);

/** Extension suggestion mapping for error messages. */
const EXTENSION_SUGGESTION: Readonly<Record<string, string>> = {
  ".js": ".ts",
  ".mjs": ".ts",
  ".cjs": ".ts",
  ".jsx": ".tsx",
};

/**
 * Check if a file path is inside node_modules (third-party dependency).
 * Third-party JS files are allowed for CommonJS conversion (E10.6).
 */
const isNodeModules = (id: string): boolean =>
  id.includes("/node_modules/") || id.includes("\\node_modules\\");

/**
 * Reject JavaScript source files that are not third-party dependencies.
 * Steamroller accepts TypeScript only. JS files in node_modules are
 * allowed for CommonJS conversion.
 *
 * @throws {Error} If the file is a JavaScript source file from app code.
 */
export const rejectJavaScriptFile = (id: string): void => {
  const ext = extname(id).toLowerCase();
  if (REJECTED_JS_EXTENSIONS.has(ext) && !isNodeModules(id)) {
    const suggestion = EXTENSION_SUGGESTION[ext] ?? ".ts";
    throw new Error(
      `JavaScript source file not supported: ${id}\n` +
        `Steamroller accepts TypeScript only. ` +
        `Rename the file from "${ext}" to "${suggestion}" to continue.`,
    );
  }
};

/**
 * Hook that provides custom loading for a module by its id.
 * The first hook returning a non-null result wins.
 */
export type LoadHook = (
  id: string,
) => Promise<LoadResult | null | undefined> | LoadResult | null | undefined;

/**
 * Hook that transforms module source code sequentially.
 * Each hook receives the output of the previous hook.
 */
export type TransformHook = (
  code: string,
  id: string,
) =>
  | Promise<TransformResult | null | undefined>
  | TransformResult
  | null
  | undefined;

/**
 * Hook fired after a module has been parsed.
 * All moduleParsed hooks fire in parallel.
 */
export type ModuleParsedHook = (info: unknown) => Promise<void> | void;

/** Result returned by a load hook. */
export interface LoadResult {
  readonly code: string;
  readonly map?: unknown;
  readonly ast?: unknown;
  readonly meta?: Record<string, unknown>;
  readonly syntheticNamedExports?: boolean | string;
  readonly moduleSideEffects?: boolean | "no-treeshake";
}

/** Result returned by a transform hook. */
export interface TransformResult {
  readonly code: string;
  readonly map?: unknown;
  readonly ast?: unknown;
  readonly meta?: Record<string, unknown>;
  readonly syntheticNamedExports?: boolean | string;
  readonly moduleSideEffects?: boolean | "no-treeshake";
}

/** Fully loaded and parsed module data. */
export interface LoadedModule {
  readonly code: string;
  readonly originalCode: string;
  readonly ast: unknown;
  readonly meta: Record<string, unknown>;
  readonly moduleSideEffects: boolean | "no-treeshake";
  readonly syntheticNamedExports: boolean | string;
}

/** Options for constructing a ModuleLoader. */
export interface LoaderOptions {
  readonly fs: FsModule;
  readonly maxParallelFileOps: number;
  readonly loadHooks: ReadonlyArray<LoadHook>;
  readonly transformHooks: ReadonlyArray<TransformHook>;
  readonly moduleParsedHooks: ReadonlyArray<ModuleParsedHook>;
  /** When true, reject JavaScript source files from app code. */
  readonly typescriptOnly?: boolean;
}

/**
 * Module loading pipeline that coordinates hooks, filesystem access,
 * transforms, and parsing with bounded concurrency.
 *
 * Pipeline stages:
 * 1. Try load hooks (first non-null wins)
 * 2. Default: read from filesystem
 * 3. Run transform hooks sequentially
 * 4. Parse to AST if not provided
 * 5. Fire moduleParsed hooks in parallel
 * 6. Return result
 */
export class ModuleLoader {
  private readonly fs: FsModule;
  private readonly semaphore: Semaphore;
  private readonly loadHooks: ReadonlyArray<LoadHook>;
  private readonly transformHooks: ReadonlyArray<TransformHook>;
  private readonly typescriptOnly: boolean;
  private readonly moduleParsedHooks: ReadonlyArray<ModuleParsedHook>;

  constructor(options: LoaderOptions) {
    this.fs = options.fs;
    this.semaphore = createSemaphore(options.maxParallelFileOps);
    this.loadHooks = options.loadHooks;
    this.transformHooks = options.transformHooks;
    this.moduleParsedHooks = options.moduleParsedHooks;
    this.typescriptOnly = options.typescriptOnly ?? true;
  }

  /**
   * Load a module by its resolved id.
   *
   * Acquires a semaphore slot, runs the load/transform/parse pipeline,
   * fires moduleParsed hooks, and returns the fully-loaded module data.
   *
   * @param id - The resolved module id (absolute path or virtual id).
   * @returns The loaded module with code, AST, and metadata.
   * @throws {Error} If the module cannot be loaded from hooks or filesystem.
   */
  async loadModule(id: string): Promise<LoadedModule> {
    await this.semaphore.acquire();
    try {
      return await this.executeLoadPipeline(id);
    } finally {
      this.semaphore.release();
    }
  }

  /**
   * Execute the full load pipeline for a single module.
   */
  private async executeLoadPipeline(id: string): Promise<LoadedModule> {
    const normalizedId = normalizePath(id);

    // Stage 0: Reject JavaScript source files (before any parsing)
    if (this.typescriptOnly) {
      rejectJavaScriptFile(normalizedId);
    }

    // Stage 1: Try load hooks (first non-null wins)
    const loadResult = await this.runLoadHooks(normalizedId);

    // Stage 2: Default filesystem read if no hook provided content
    let code: string;
    let ast: unknown = undefined;
    let meta: Record<string, unknown> = {};
    let syntheticNamedExports: boolean | string = false;
    let moduleSideEffects: boolean | "no-treeshake" = true;

    if (loadResult !== null && loadResult !== undefined) {
      code = loadResult.code;
      ast = loadResult.ast;
      meta = loadResult.meta ? { ...loadResult.meta } : {};
      syntheticNamedExports = loadResult.syntheticNamedExports ?? false;
      moduleSideEffects = loadResult.moduleSideEffects ?? true;
    } else {
      code = await this.readFromFilesystem(normalizedId);
    }

    // Save original code before transforms (used by type checker)
    const originalCode = code;

    // Stage 3: Run transform hooks sequentially
    const transformState = await this.runTransformHooks(
      code,
      normalizedId,
      ast,
      meta,
      syntheticNamedExports,
      moduleSideEffects,
    );
    code = transformState.code;
    ast = transformState.ast;
    meta = transformState.meta;
    syntheticNamedExports = transformState.syntheticNamedExports;
    moduleSideEffects = transformState.moduleSideEffects;

    // Stage 4: Parse to AST if not already provided
    // Enable typescript mode for .ts/.tsx files since the transform may
    // leave residual TS syntax (complex type annotations, etc.)
    if (ast === undefined || ast === null) {
      const isTsFile = /\.tsx?$/.test(normalizedId);
      ast = parse(code, {
        sourceType: "module",
        typescript: isTsFile,
        jsx: /\.tsx$/.test(normalizedId),
      });
    }

    // Stage 5: Fire moduleParsed hooks in parallel
    const moduleInfo: LoadedModule = Object.freeze({
      code,
      originalCode,
      ast,
      meta: Object.freeze({ ...meta }),
      moduleSideEffects,
      syntheticNamedExports,
    });

    await this.fireModuleParsedHooks(moduleInfo);

    // Stage 6: Return result
    return moduleInfo;
  }

  /**
   * Run load hooks iteratively; first non-null result wins.
   */
  private async runLoadHooks(
    id: string,
  ): Promise<LoadResult | null | undefined> {
    for (let i = 0; i < this.loadHooks.length; i++) {
      const result = await this.loadHooks[i](id);
      if (result !== null && result !== undefined) {
        return result;
      }
    }
    return null;
  }

  /**
   * Read module source from the filesystem.
   */
  private async readFromFilesystem(id: string): Promise<string> {
    return this.fs.readFile(id, "utf-8");
  }

  /**
   * Run transform hooks sequentially, threading state through each.
   */
  private async runTransformHooks(
    initialCode: string,
    id: string,
    initialAst: unknown,
    initialMeta: Record<string, unknown>,
    initialSyntheticNamedExports: boolean | string,
    initialModuleSideEffects: boolean | "no-treeshake",
  ): Promise<{
    code: string;
    ast: unknown;
    meta: Record<string, unknown>;
    syntheticNamedExports: boolean | string;
    moduleSideEffects: boolean | "no-treeshake";
  }> {
    let code = initialCode;
    let ast = initialAst;
    let meta = initialMeta;
    let syntheticNamedExports = initialSyntheticNamedExports;
    let moduleSideEffects = initialModuleSideEffects;

    for (let i = 0; i < this.transformHooks.length; i++) {
      const result = await this.transformHooks[i](code, id);
      if (result !== null && result !== undefined) {
        code = result.code;
        ast = result.ast ?? undefined;
        if (result.meta) {
          meta = { ...meta, ...result.meta };
        }
        if (result.syntheticNamedExports !== undefined) {
          syntheticNamedExports = result.syntheticNamedExports;
        }
        if (result.moduleSideEffects !== undefined) {
          moduleSideEffects = result.moduleSideEffects;
        }
      }
    }

    return { code, ast, meta, syntheticNamedExports, moduleSideEffects };
  }

  /**
   * Fire all moduleParsed hooks in parallel.
   */
  private async fireModuleParsedHooks(info: LoadedModule): Promise<void> {
    const promises: Array<Promise<void> | void> = [];
    for (let i = 0; i < this.moduleParsedHooks.length; i++) {
      promises.push(this.moduleParsedHooks[i](info));
    }
    await Promise.all(promises);
  }
}
