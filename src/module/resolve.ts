/**
 * @module module/resolve
 * @description Module resolution pipeline providing default path resolution,
 * external detection, and plugin hook integration for the resolveId pipeline.
 */

import { resolve, dirname, isAbsolute, extname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { normalizePath } from "../utils/path.js";
import type { ExternalOption, NullValue, ResolvedId } from "../types.js";

/** TypeScript extensions to try when resolving extensionless imports. */
const TS_EXTENSIONS = [".ts", ".tsx", ".d.ts"] as const;

/** Index file names to try for directory imports. */
const INDEX_FILES = [
  "index.ts",
  "index.tsx",
  "index.d.ts",
  "index.js",
] as const;

/**
 * Options controlling module resolution behavior.
 */
export interface ResolveOptions {
  readonly external?: ExternalOption;
  readonly makeAbsoluteExternalsRelative?: boolean | "ifRelativeSource";
  readonly preserveSymlinks?: boolean;
}

/**
 * Plugin hook signature for resolveId.
 */
export type ResolveIdHook = (
  source: string,
  importer: string | undefined,
  options: {
    readonly isEntry: boolean;
    readonly attributes: Readonly<Record<string, string>>;
  },
) => ResolveIdHookResult | Promise<ResolveIdHookResult>;

/**
 * Possible return types from a resolveId hook.
 */
export type ResolveIdHookResult = ResolvedId | string | null | undefined | void;

/**
 * Resolve a source path using default resolution logic.
 * Handles absolute paths and relative paths (resolved against the importer).
 * Returns null for bare specifiers or when importer is missing for relative paths.
 *
 * @param source - The import specifier to resolve
 * @param importer - The module that contains the import statement
 * @returns The resolved absolute path or null if not resolvable
 */
export const defaultResolve = (
  source: string,
  importer: string | undefined,
): string | null => {
  if (isAbsolute(source)) {
    return tryResolveWithExtensions(source);
  }
  if (source.startsWith("./") || source.startsWith("../")) {
    if (!importer) {
      return null;
    }
    const dir = dirname(importer);
    const resolved = resolve(dir, source);
    return tryResolveWithExtensions(resolved);
  }
  // Bare specifier — try package.json resolution
  const pkgResolved = resolvePackage(source, importer);
  if (pkgResolved) return pkgResolved;

  return null;
};

/**
 * Try to resolve a path by appending TypeScript extensions if the
 * path has no extension, or by looking for index files if the path
 * is a directory.
 *
 * Resolution order for extensionless `./foo`:
 * 1. `./foo.ts`
 * 2. `./foo.tsx`
 * 3. `./foo.d.ts`
 * 4. `./foo/index.ts`
 * 5. `./foo/index.tsx`
 * 6. `./foo/index.d.ts`
 * 7. `./foo/index.js` (for node_modules compat)
 * 8. `./foo` as-is (the file may exist without extension)
 *
 * If the path already has an extension, returns it normalized.
 */
export const tryResolveWithExtensions = (resolved: string): string | null => {
  const ext = extname(resolved);

  // If the path already has an extension, return it as-is
  if (ext !== "") {
    return normalizePath(resolved);
  }

  // Try appending TypeScript extensions
  for (const tsExt of TS_EXTENSIONS) {
    const candidate = resolved + tsExt;
    if (existsSync(candidate)) {
      return normalizePath(candidate);
    }
  }

  // Try index files (directory import)
  for (const indexFile of INDEX_FILES) {
    const candidate = join(resolved, indexFile);
    if (existsSync(candidate)) {
      return normalizePath(candidate);
    }
  }

  // Fall back to the original path (may exist without extension,
  // or the caller will handle the missing file error)
  return normalizePath(resolved);
};

/**
 * Resolve a bare specifier via node_modules package.json lookup.
 *
 * Walks up from the importer's directory looking for node_modules/<pkg>.
 * Reads package.json to find the entry point via `exports`, `main`, or
 * `module` fields.
 *
 * @param source - The bare import specifier (e.g., "lodash", "pkg/util")
 * @param importer - The file containing the import
 * @returns The resolved absolute path, or null if not found
 */
export const resolvePackage = (
  source: string,
  importer: string | undefined,
): string | null => {
  // Split scoped packages: "@scope/pkg" → "@scope/pkg", "pkg/sub" → "pkg"
  let pkgName: string;
  let subpath: string;
  if (source.startsWith("@")) {
    const parts = source.split("/");
    pkgName = parts.slice(0, 2).join("/");
    subpath = parts.length > 2 ? "./" + parts.slice(2).join("/") : ".";
  } else {
    const slashIdx = source.indexOf("/");
    pkgName = slashIdx === -1 ? source : source.substring(0, slashIdx);
    subpath = slashIdx === -1 ? "." : "./" + source.substring(slashIdx + 1);
  }

  // Walk up from importer looking for node_modules
  let searchDir = importer ? dirname(importer) : process.cwd();
  for (let i = 0; i < 50; i++) {
    const pkgDir = join(searchDir, "node_modules", pkgName);
    const pkgJsonPath = join(pkgDir, "package.json");

    if (existsSync(pkgJsonPath)) {
      try {
        const pkgJson = JSON.parse(
          readFileSync(pkgJsonPath, "utf-8"),
        ) as Record<string, unknown>;
        const entryPath = resolvePackageEntry(pkgDir, pkgJson, subpath);
        if (entryPath) return normalizePath(entryPath);
      } catch {
        // Invalid package.json — skip
      }
    }

    const parent = dirname(searchDir);
    if (parent === searchDir) break; // reached filesystem root
    searchDir = parent;
  }

  return null;
};

/**
 * Resolve an entry point from a package.json.
 *
 * Priority: exports[subpath] → exports["."] → module → main → index.js
 */
const resolvePackageEntry = (
  pkgDir: string,
  pkgJson: Record<string, unknown>,
  subpath: string,
): string | null => {
  // Try exports field (simplified — full exports resolution is complex)
  const exports = pkgJson["exports"] as
    Record<string, unknown> | string | undefined;
  if (exports) {
    if (typeof exports === "string" && subpath === ".") {
      const resolved = join(pkgDir, exports);
      if (existsSync(resolved)) return resolved;
    }
    if (typeof exports === "object" && exports !== null) {
      const entry = exports[subpath] ?? exports[subpath + "/index"];
      if (typeof entry === "string") {
        const resolved = join(pkgDir, entry);
        if (existsSync(resolved)) return resolved;
      }
      // Conditional exports (e.g., { import: "./dist/esm.js" })
      if (typeof entry === "object" && entry !== null) {
        const conditional = entry as Record<string, unknown>;
        const importEntry = conditional["import"] ?? conditional["default"];
        if (typeof importEntry === "string") {
          const resolved = join(pkgDir, importEntry);
          if (existsSync(resolved)) return resolved;
        }
      }
      // Try "." entry for the root
      if (subpath === ".") {
        const dotEntry = exports["."];
        if (typeof dotEntry === "string") {
          const resolved = join(pkgDir, dotEntry);
          if (existsSync(resolved)) return resolved;
        }
        if (typeof dotEntry === "object" && dotEntry !== null) {
          const conditional = dotEntry as Record<string, unknown>;
          const importEntry = conditional["import"] ?? conditional["default"];
          if (typeof importEntry === "string") {
            const resolved = join(pkgDir, importEntry);
            if (existsSync(resolved)) return resolved;
          }
        }
      }
    }
  }

  // Try module field (ESM entry)
  if (subpath === "." && typeof pkgJson["module"] === "string") {
    const resolved = join(pkgDir, pkgJson["module"] as string);
    if (existsSync(resolved)) return resolved;
  }

  // Try main field
  if (subpath === "." && typeof pkgJson["main"] === "string") {
    const resolved = join(pkgDir, pkgJson["main"] as string);
    if (existsSync(resolved)) return resolved;
  }

  // Try index.js fallback
  if (subpath === ".") {
    const indexPath = join(pkgDir, "index.js");
    if (existsSync(indexPath)) return indexPath;
    const indexTs = join(pkgDir, "index.ts");
    if (existsSync(indexTs)) return indexTs;
  }

  // For subpaths, try direct file resolution
  if (subpath !== ".") {
    const subpathResolved = join(pkgDir, subpath);
    const result = tryResolveWithExtensions(subpathResolved);
    if (result && existsSync(result)) return result;
  }

  return null;
};

/**
 * Resolve tsconfig.json path aliases.
 *
 * Reads tsconfig.json from the project root to resolve paths aliases
 * (e.g., `"@/*": ["src/*"]`). Also handles baseUrl.
 *
 * @param source - The import specifier
 * @param projectRoot - The project root directory (where tsconfig.json lives)
 * @returns The resolved path, or null if no alias matches
 */
export const resolveTsconfigPaths = (
  source: string,
  projectRoot: string,
): string | null => {
  const tsconfigPath = join(projectRoot, "tsconfig.json");
  if (!existsSync(tsconfigPath)) return null;

  try {
    const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf-8")) as Record<
      string,
      unknown
    >;
    const compilerOptions = tsconfig["compilerOptions"] as
      Record<string, unknown> | undefined;
    if (!compilerOptions) return null;

    const baseUrl =
      typeof compilerOptions["baseUrl"] === "string"
        ? resolve(projectRoot, compilerOptions["baseUrl"] as string)
        : projectRoot;

    const paths = compilerOptions["paths"] as
      Record<string, ReadonlyArray<string>> | undefined;
    if (!paths) {
      // No paths, but check if baseUrl resolves it
      const baseResolved = join(baseUrl, source);
      const result = tryResolveWithExtensions(baseResolved);
      if (result && existsSync(result)) return result;
      return null;
    }

    // Try each path pattern
    for (const [pattern, targets] of Object.entries(paths)) {
      if (pattern.endsWith("/*")) {
        const prefix = pattern.slice(0, -2);
        if (source.startsWith(prefix + "/") || source === prefix) {
          const remainder = source.substring(prefix.length + 1);
          for (const target of targets) {
            const targetBase = target.endsWith("/*")
              ? target.slice(0, -2)
              : target;
            const resolved = join(baseUrl, targetBase, remainder);
            const result = tryResolveWithExtensions(resolved);
            if (result && existsSync(result)) return normalizePath(result);
          }
        }
      } else if (pattern === source) {
        // Exact match
        for (const target of targets) {
          const resolved = join(baseUrl, target);
          const result = tryResolveWithExtensions(resolved);
          if (result && existsSync(result)) return normalizePath(result);
        }
      }
    }
  } catch {
    // Invalid tsconfig.json — skip
  }

  return null;
};

/**
 * Check if a module ID should be treated as external.
 *
 * @param id - The resolved module ID
 * @param source - The original import specifier
 * @param importer - The importing module
 * @param external - The external option configuration
 * @returns Whether the module is external
 */
export const isExternal = (
  id: string,
  source: string,
  importer: string | undefined,
  external: ExternalOption | undefined,
): boolean => {
  if (!external) {
    return false;
  }

  if (typeof external === "function") {
    const result: boolean | NullValue = external(
      source,
      importer,
      id === source,
    );
    return result === true;
  }

  if (typeof external === "string") {
    return id === external || source === external;
  }

  if (external instanceof RegExp) {
    return external.test(source);
  }

  if (Array.isArray(external)) {
    for (const ext of external) {
      if (typeof ext === "string") {
        if (id === ext || source === ext) {
          return true;
        }
      } else if (ext instanceof RegExp) {
        if (ext.test(source)) {
          return true;
        }
      }
    }
    return false;
  }

  return false;
};

/**
 * Build a default ResolvedId object from a resolved path and external status.
 */
const buildResolvedId = (
  id: string,
  ext: boolean,
  resolvedBy: string,
): ResolvedId => ({
  id,
  external: ext,
  moduleSideEffects: true,
  syntheticNamedExports: false,
  meta: {},
  resolvedBy,
});

/**
 * Normalize a hook result into a full ResolvedId.
 */
const normalizeHookResult = (result: ResolvedId | string): ResolvedId => {
  if (typeof result === "string") {
    return buildResolvedId(normalizePath(result), false, "plugin");
  }
  return {
    id: result.id,
    external: result.external,
    moduleSideEffects: result.moduleSideEffects,
    syntheticNamedExports: result.syntheticNamedExports,
    meta: result.meta,
    resolvedBy: result.resolvedBy ?? "plugin",
  };
};

/**
 * Full module resolution pipeline.
 *
 * Resolution order:
 * 1. Plugin hooks (first non-null result wins)
 * 2. Default path resolution (relative/absolute)
 * 3. External detection
 *
 * @param source - The import specifier to resolve
 * @param importer - The module that contains the import
 * @param options - Resolution options (external config, etc.)
 * @param pluginHooks - Ordered array of plugin resolveId hooks
 * @param isEntry - Whether this is an entry point resolution
 * @param attributes - Import attributes (e.g., type assertions)
 * @returns The resolved module ID or null if unresolvable
 */
export const resolveId = async (
  source: string,
  importer: string | undefined,
  options: ResolveOptions,
  pluginHooks: ReadonlyArray<ResolveIdHook>,
  isEntry: boolean,
  attributes: Readonly<Record<string, string>>,
): Promise<ResolvedId | null> => {
  // 1. Try plugin hooks (first non-null wins)
  for (const hook of pluginHooks) {
    const result = await hook(source, importer, { isEntry, attributes });
    if (result != null) {
      return normalizeHookResult(result as ResolvedId | string);
    }
  }

  // 2. Default resolution
  const resolved = defaultResolve(source, importer);
  if (!resolved) {
    return null;
  }

  // 3. Check external
  const ext = isExternal(resolved, source, importer, options.external);

  return buildResolvedId(resolved, ext, "default");
};
