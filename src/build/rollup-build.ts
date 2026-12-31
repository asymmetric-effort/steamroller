/**
 * @module build/rollup-build
 * @description Creates RollupBuild objects that represent a completed build.
 * Provides generate(), write(), and close() methods along with
 * cache, watchFiles, and getTimings accessors.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { zstdEncode } from "./zstd-encoder.js";
import { dirname, join, extname, posix, resolve } from "node:path";
import type {
  RollupBuild,
  RollupOutput,
  OutputOptions,
  RollupCache as RollupCacheType,
  OutputChunk,
  OutputAsset,
  SerializedTimings,
  ModuleFormat,
  RenderedModule as OutputRenderedModule,
  NormalizedInputOptions,
  NormalizedOutputOptions,
  RenderedChunk,
  OutputBundle,
  ExistingRawSourceMap,
} from "../types.js";
import { normalizeOutputOptions } from "../config/normalize-output.js";
import { Module } from "../module/Module.js";
import { ExternalModule } from "../module/ExternalModule.js";
import { MagicString } from "../sourcemap/magic-string.js";
import type { SourceMapData } from "../sourcemap/magic-string.js";
import { generateSourcemapOutput } from "../sourcemap/output.js";
import type { SourcemapOutputOptions } from "../sourcemap/output.js";
import { concatenateModules } from "../codegen/concatenate.js";
import type { RenderedModule as ConcatModule } from "../codegen/concatenate.js";
import { resolveAllAddons, applyAddons } from "../codegen/addons.js";
import { orderStream } from "./stream-order.js";
import type { StreamChunk } from "./stream-order.js";
import { downlevelSyntax } from "../codegen/syntax-downlevel.js";
import { defaultResolve as resolveModule } from "../module/resolve.js";
import type { AddonValue } from "../codegen/addons.js";
import { getFormatWrapper } from "../formats/index.js";
import type {
  FormatOptions,
  ImportBinding,
  ExportBinding,
} from "../formats/shared.js";
import { getExportMode } from "../formats/shared.js";
import { OutputHookExecutor } from "../plugins/output-hooks.js";
import type { TreeShakeResult } from "../tree-shaking/engine.js";
import {
  detectSplitPoints,
  assignChunks,
  resolveChunkFileName,
} from "../splitting/index.js";
import type { SplittableModule } from "../splitting/index.js";
import type { FileEmitter } from "../plugins/plugin-context-emit.js";
import { ALREADY_CLOSED } from "../utils/error-codes.js";
import { validateBundle } from "../validation/bundle-validator.js";
import { verifyBuild } from "../validation/verify-imports.js";
import { minify } from "../minify/minifier.js";
import { analyzeBuild } from "../analyze/analyzer.js";
import { formatText, formatJson, formatHtml } from "../analyze/reporter.js";
import {
  generateImportMap,
  serializeImportMap,
} from "../importmap/generate-importmap.js";
import type { ImportMapOptions } from "../importmap/types.js";
import { writeBuildManifest } from "./manifest.js";
import { VERSION } from "../version.js";

/**
 * Immutable state describing the result of a build phase.
 * Passed to createRollupBuild to construct the public RollupBuild interface.
 */
export interface BuildState {
  /** Modules resolved during the build. */
  readonly modules: ReadonlyArray<unknown>;
  /** Cache data for incremental rebuilds. */
  readonly cache: RollupCacheType | undefined;
  /** Files that triggered this build (watched inputs). */
  readonly watchFiles: ReadonlyArray<string>;
  /** Optional timing function when perf mode is enabled. */
  readonly getTimings?: () => SerializedTimings;
  /** Optional executor for firing output-phase plugin hooks (e.g. closeBundle). */
  readonly outputHookExecutor?: OutputHookExecutor;
  /** Normalized input options, needed for output hooks like renderStart. */
  readonly inputOptions?: NormalizedInputOptions;
  /** Tree-shaking result summary, undefined if tree-shaking was disabled. */
  readonly treeShakeResult?: TreeShakeResult;
  /** Map from module ID to the set of included statement indices. */
  readonly includedStatementsByModule?: ReadonlyMap<
    string,
    ReadonlySet<number>
  >;
  /** File emitter for collecting assets/chunks emitted by plugins. */
  readonly fileEmitter?: FileEmitter;
  /** Winning optimization seed from the fixed-point loop. */
  readonly optimizationSeed?: number;
  /** Path for the build manifest (false to disable). */
  readonly manifestPath?: string | false;
}

/**
 * Determines whether a given import source is internal (bundled) given the module set.
 *
 * @param source - The import source string
 * @param moduleIds - Set of all internal module IDs
 * @param importerModule - The module containing the import
 * @returns true if the import is internal
 */

/**
 * Topological sort of modules: dependencies come before their dependents.
 * Uses iterative DFS with post-order collection.
 */
const topologicalSort = (
  modules: ReadonlyArray<Module>,
): ReadonlyArray<Module> => {
  const moduleSet = new Set(modules.map((m) => m.id));
  const visited = new Set<string>();
  const result: Module[] = [];

  const visit = (mod: Module): void => {
    if (visited.has(mod.id)) return;
    visited.add(mod.id);

    // Visit dependencies first
    for (const dep of mod.dependencies) {
      if (dep instanceof Module && moduleSet.has(dep.id)) {
        visit(dep);
      }
    }

    result.push(mod);
  };

  for (const mod of modules) {
    visit(mod);
  }

  return result;
};
/**
 * Merge duplicate import statements from the same source into one.
 * e.g. `import { A } from "./x"; import { B, A } from "./x";`
 * becomes `import { A, B } from "./x";`
 */
/**
 * Deduplicate ESM import statements in bundled output.
 *
 * Handles all import forms:
 *   import X from 'mod'           — default import
 *   import { A, B } from 'mod'    — named imports
 *   import X, { A } from 'mod'    — default + named
 *   import * as X from 'mod'      — namespace import
 *   import 'mod'                  — side-effect import
 *
 * For the same source module:
 * - Named imports are merged: `import { A }` + `import { B }` → `import { A, B }`
 * - Default imports are kept once (first occurrence wins)
 * - Namespace imports are kept once (first occurrence wins)
 * - Side-effect imports are kept once
 * - Cross-source binding conflicts: if `createContext` is imported from two
 *   different sources, keep only the first occurrence to avoid redeclaration.
 *
 * ESM imports are hoisted by spec, so collecting them at the top does not
 * change runtime semantics.
 */
const deduplicateImports = (code: string): string => {
  const lines = code.split("\n");

  // Per-source tracking
  interface SourceInfo {
    defaultLocal: string | null; // `import X from ...` → "X"
    namespaceLocal: string | null; // `import * as X from ...` → "X"
    namedBindings: Set<string>; // `import { A, B as C }` → Set("A", "B as C")
    sideEffect: boolean; // `import 'mod'`
  }

  const sources = new Map<string, SourceInfo>();
  const globalBindings = new Set<string>(); // all declared local names
  const importLineIndices = new Set<number>();

  // Regexes for different import forms
  const namedRe = /^import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']\s*;?\s*$/;
  const defaultRe =
    /^import\s+([a-zA-Z_$][\w$]*)\s+from\s*["']([^"']+)["']\s*;?\s*$/;
  const defaultAndNamedRe =
    /^import\s+([a-zA-Z_$][\w$]*)\s*,\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']\s*;?\s*$/;
  const namespaceRe =
    /^import\s*\*\s+as\s+([a-zA-Z_$][\w$]*)\s+from\s*["']([^"']+)["']\s*;?\s*$/;
  const sideEffectRe = /^import\s*["']([^"']+)["']\s*;?\s*$/;

  const getOrCreate = (source: string): SourceInfo => {
    let info = sources.get(source);
    if (!info) {
      info = {
        defaultLocal: null,
        namespaceLocal: null,
        namedBindings: new Set(),
        sideEffect: false,
      };
      sources.set(source, info);
    }
    return info;
  };

  const tryAddBinding = (
    localName: string,
    binding: string,
    info: SourceInfo,
  ): void => {
    if (!globalBindings.has(localName)) {
      info.namedBindings.add(binding);
      globalBindings.add(localName);
    }
  };

  // First pass: collect all import info
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // default + named: import X, { A, B } from 'mod'
    let m = defaultAndNamedRe.exec(line);
    if (m) {
      importLineIndices.add(i);
      const local = m[1];
      const bindings = m[2]
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const source = m[3];
      const info = getOrCreate(source);
      if (!info.defaultLocal && !globalBindings.has(local)) {
        info.defaultLocal = local;
        globalBindings.add(local);
      }
      for (const b of bindings) {
        const localName = b.includes(" as ") ? b.split(" as ")[1].trim() : b;
        tryAddBinding(localName, b, info);
      }
      continue;
    }

    // named: import { A, B } from 'mod'
    m = namedRe.exec(line);
    if (m) {
      importLineIndices.add(i);
      const bindings = m[1]
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const source = m[2];
      const info = getOrCreate(source);
      for (const b of bindings) {
        const localName = b.includes(" as ") ? b.split(" as ")[1].trim() : b;
        tryAddBinding(localName, b, info);
      }
      continue;
    }

    // namespace: import * as X from 'mod'
    m = namespaceRe.exec(line);
    if (m) {
      importLineIndices.add(i);
      const local = m[1];
      const source = m[2];
      const info = getOrCreate(source);
      if (!info.namespaceLocal && !globalBindings.has(local)) {
        info.namespaceLocal = local;
        globalBindings.add(local);
      }
      continue;
    }

    // default: import X from 'mod'
    m = defaultRe.exec(line);
    if (m) {
      importLineIndices.add(i);
      const local = m[1];
      const source = m[2];
      const info = getOrCreate(source);
      if (!info.defaultLocal && !globalBindings.has(local)) {
        info.defaultLocal = local;
        globalBindings.add(local);
      }
      continue;
    }

    // side-effect: import 'mod'
    m = sideEffectRe.exec(line);
    if (m) {
      importLineIndices.add(i);
      const source = m[1];
      const info = getOrCreate(source);
      info.sideEffect = true;
      continue;
    }
  }

  // Build deduplicated import statements per source
  const emittedStatements = new Map<string, string>();
  for (const [source, info] of sources) {
    const parts: string[] = [];

    if (info.namespaceLocal) {
      parts.push(`import * as ${info.namespaceLocal} from "${source}";`);
      // Also emit named/default bindings that other modules use directly.
      // `import * as fs` provides `fs.readFile` but NOT bare `readFile`.
      if (info.defaultLocal) {
        parts.push(`import ${info.defaultLocal} from "${source}";`);
      }
      if (info.namedBindings.size > 0) {
        parts.push(
          `import { ${[...info.namedBindings].join(", ")} } from "${source}";`,
        );
      }
    } else if (info.defaultLocal && info.namedBindings.size > 0) {
      // Combined: import X, { A, B } from 'mod'
      parts.push(
        `import ${info.defaultLocal}, { ${[...info.namedBindings].join(", ")} } from "${source}";`,
      );
    } else if (info.defaultLocal) {
      parts.push(`import ${info.defaultLocal} from "${source}";`);
    } else if (info.namedBindings.size > 0) {
      parts.push(
        `import { ${[...info.namedBindings].join(", ")} } from "${source}";`,
      );
    } else if (info.sideEffect) {
      parts.push(`import "${source}";`);
    }

    if (parts.length > 0) {
      emittedStatements.set(source, parts.join("\n"));
    }
  }

  // Second pass: rebuild output, replacing first import occurrence per source
  // with the merged statement and removing subsequent duplicates.
  const result: string[] = [];
  const emittedSources = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    if (!importLineIndices.has(i)) {
      result.push(lines[i]);
      continue;
    }

    // Find which source this import line belongs to
    let matchedSource: string | null = null;
    for (const [source] of sources) {
      // Check if this line references this source
      if (
        lines[i].includes(`'${source}'`) ||
        lines[i].includes(`"${source}"`)
      ) {
        matchedSource = source;
        break;
      }
    }

    if (matchedSource === null) {
      // Not a recognized import — keep it
      result.push(lines[i]);
      continue;
    }

    if (emittedSources.has(matchedSource)) {
      // Already emitted merged import for this source — skip duplicate
      continue;
    }

    emittedSources.add(matchedSource);
    const stmt = emittedStatements.get(matchedSource);
    if (stmt) {
      result.push(stmt);
    }
  }

  return result.join("\n");
};

const isInternalImport = (source: string, importerModule: Module): boolean => {
  // First check the resolvedImports map — this captures alias-resolved IDs
  // that defaultResolve wouldn't know about.
  const aliasResolved = importerModule.resolvedImports.get(source);
  if (aliasResolved) {
    for (const dep of importerModule.dependencies) {
      if (dep instanceof Module && dep.id === aliasResolved) {
        return true;
      }
    }
  }

  // Fall back to filesystem resolution
  const resolved = resolveModule(source, importerModule.id);

  for (const dep of importerModule.dependencies) {
    if (dep instanceof Module) {
      if (dep.id === resolved) {
        return true;
      }
      if (
        dep.id.endsWith(source) ||
        dep.id.includes(source.replace(/^\.\//, ""))
      ) {
        return true;
      }
    }
  }
  return false;
};

/**
 * Collect emitted files from a FileEmitter and convert them to OutputAsset entries.
 *
 * @param fileEmitter - The file emitter containing emitted files
 * @returns Array of OutputAsset entries
 */
const collectEmittedAssets = (
  fileEmitter: FileEmitter | undefined,
): ReadonlyArray<OutputAsset> => {
  if (fileEmitter === undefined) {
    return [];
  }
  const emittedFiles = fileEmitter.getEmittedFiles();
  const assets: Array<OutputAsset> = [];
  for (let i = 0; i < emittedFiles.length; i++) {
    const entry = emittedFiles[i];
    if (entry.type === "asset" && entry.source !== undefined) {
      const fileName =
        entry.fileName ?? `assets/${entry.name ?? entry.referenceId}`;
      assets.push({
        type: "asset",
        fileName,
        name: entry.name,
        names: entry.name ? [entry.name] : [],
        needsCodeReference: false,
        originalFileName: null,
        originalFileNames: [],
        source: entry.source,
      });
    } else if (entry.type === "prebuilt-chunk" && entry.code !== undefined) {
      const fileName = entry.fileName ?? `assets/${entry.referenceId}`;
      assets.push({
        type: "asset",
        fileName,
        name: entry.name,
        names: entry.name ? [entry.name] : [],
        needsCodeReference: false,
        originalFileName: null,
        originalFileNames: [],
        source: entry.code,
      });
    }
  }
  return assets;
};

/**
 * Get external imports for a module by checking its dependencies.
 *
 * @param mod - The module to inspect
 * @returns Array of import bindings for external dependencies
 */
const getExternalImportBindings = (
  mod: Module,
): ReadonlyArray<ImportBinding> => {
  const bindings: Array<ImportBinding> = [];
  for (let i = 0; i < mod.imports.length; i++) {
    const imp = mod.imports[i];
    let isExternal = false;
    for (const dep of mod.dependencies) {
      if (dep instanceof ExternalModule) {
        if (dep.id === imp.source) {
          isExternal = true;
          break;
        }
      }
    }
    if (isExternal) {
      for (let j = 0; j < imp.specifiers.length; j++) {
        const spec = imp.specifiers[j];
        bindings.push({
          source: imp.source,
          imported: spec.imported,
          local: spec.local,
        });
      }
    }
  }
  return bindings;
};

/**
 * Get export bindings from the entry module.
 *
 * @param mod - The entry module
 * @returns Array of export bindings
 */
const getExportBindings = (mod: Module): ReadonlyArray<ExportBinding> => {
  const bindings: Array<ExportBinding> = [];
  for (let i = 0; i < mod.exports.length; i++) {
    const exp = mod.exports[i];
    if (exp.type === "default") {
      bindings.push({ exported: "default", local: exp.local ?? "default" });
    } else if (exp.type === "named") {
      bindings.push({
        exported: exp.exported ?? exp.local ?? "",
        local: exp.local ?? exp.exported ?? "",
      });
    }
  }
  return bindings;
};

/**
 * Render a single module by removing internal import declarations and
 * stripping export keywords from declarations. When tree-shaking results
 * are available, excluded statements are removed from the output.
 *
 * @param mod - The module to render
 * @param isEntry - Whether this module is the entry point
 * @param format - The output format
 * @param includedStatements - Optional set of statement indices that tree-shaking included
 * @param generateMap - Whether to generate a source map
 * @returns The rendered code and optional source map
 */
const renderSingleModule = (
  mod: Module,
  isEntry: boolean,
  format: ModuleFormat,
  includedStatements?: ReadonlySet<number>,
  generateMap: boolean = false,
  chunkModuleIds?: ReadonlySet<string>,
): { code: string; map: SourceMapData | null } => {
  // Use text-based import/export stripping for node_modules.
  // Pre-compiled JS has AST boundary issues that cause stray artifacts.
  // App code uses AST-based processing to support tree-shaking.
  if (!isEntry && mod.id.includes("/node_modules/")) {
    let code = mod.code;
    // Remove import declarations line by line to avoid polynomial regex.
    // Split on lines, filter out import lines, rejoin.
    const lines = code.split("\n");
    const filtered: string[] = [];
    let inImportBlock = false;
    for (const line of lines) {
      const trimmed = line.trim();
      // Detect start of multi-line import: "import {"
      if (
        !inImportBlock &&
        /^import\s*\{/.test(trimmed) &&
        !trimmed.includes("}")
      ) {
        inImportBlock = true;
        continue;
      }
      // Inside multi-line import block — skip until closing "} from"
      if (inImportBlock) {
        if (trimmed.includes("}")) {
          inImportBlock = false;
        }
        continue;
      }
      // Single-line imports: import { ... } from "...", import X from "...", import "..."
      if (/^import\s/.test(trimmed) && /from\s+["']/.test(trimmed)) {
        continue;
      }
      if (/^import\s+["']/.test(trimmed)) {
        continue;
      }
      filtered.push(line);
    }
    code = filtered.join("\n");
    // Strip export keywords from declarations
    code = code.replace(/^export\s+(const|let|var|function|class)\b/gm, "$1");
    code = code.replace(/^export\s+default\s+/gm, "");
    // Remove export { ... } and export * statements
    code = code.replace(
      /^export\s+\{[^}]*\}\s*(from\s+["'][^"']+["'])?\s*;?\s*$/gm,
      "",
    );
    code = code.replace(
      /^export\s+\*\s*(as\s+\w+\s+)?from\s+["'][^"']+["']\s*;?\s*$/gm,
      "",
    );
    return { code, map: null };
  }

  const ms = new MagicString(mod.code);

  if (mod.ast === null) {
    if (!isEntry) {
      // Strip export keywords for non-entry modules without AST (e.g., JSON loader output)
      let code = mod.code;
      code = code.replace(/^export\s+default\s+/gm, "var __default = ");
      code = code.replace(/^export\s+/gm, "");
      return { code, map: null };
    }
    return { code: mod.code, map: null };
  }

  const body = mod.ast.body;
  for (let i = 0; i < body.length; i++) {
    const node = body[i];

    // If tree-shaking is active and this statement is not included, remove it.
    // Skip statement-level removal for node_modules (pre-compiled code has AST
    // boundary issues that cause incomplete removal and syntax errors).
    const isNodeModule = mod.id.includes("/node_modules/");
    // Always keep imports, and keep re-export statements for entry modules
    // (they define the module's public API even though the tree-shaker may
    // not mark them as "included" since the bindings live in other modules).
    const isReExport =
      isEntry &&
      ((node.type === "ExportNamedDeclaration" &&
        (node as { source: unknown }).source !== null) ||
        node.type === "ExportAllDeclaration");
    if (
      includedStatements !== undefined &&
      !includedStatements.has(i) &&
      node.type !== "ImportDeclaration" &&
      !isReExport &&
      !isNodeModule
    ) {
      ms.remove(node.start, node.end);
      continue;
    }

    if (node.type === "ImportDeclaration") {
      // Check if this is an internal import (should be removed)
      const source = (node as { source: { value: unknown } }).source?.value as
        string | undefined;
      if (!source) continue;
      if (isInternalImport(source, mod)) {
        // In split output: keep imports for modules in OTHER chunks
        // (they'll be rewritten to chunk filenames later)
        if (chunkModuleIds) {
          const resolvedDep =
            mod.resolvedImports.get(source) ?? resolveModule(source, mod.id);
          const depInThisChunk = resolvedDep
            ? chunkModuleIds.has(resolvedDep)
            : false;
          if (!depInThisChunk) {
            // Cross-chunk import — keep it (don't remove)
            continue;
          }
        }
        // For JSON imports: inline the data as a const declaration
        if (source.endsWith(".json")) {
          const importDecl = node as {
            specifiers: ReadonlyArray<{
              local: { name: string };
              type: string;
            }>;
          };
          const defaultSpec = importDecl.specifiers.find(
            (s) => s.type === "ImportDefaultSpecifier",
          );
          if (defaultSpec) {
            const resolved = resolveModule(source, mod.id);
            if (resolved) {
              try {
                const jsonData = readFileSync(resolved, "utf-8");
                ms.overwrite(
                  node.start,
                  node.end,
                  `const ${defaultSpec.local.name} = ${jsonData.trim()};`,
                );
              } catch {
                ms.remove(node.start, node.end);
              }
            } else {
              ms.remove(node.start, node.end);
            }
          } else {
            ms.remove(node.start, node.end);
          }
        } else {
          ms.remove(node.start, node.end);
        }
      }
      // For ES format, external imports are kept as-is
    } else if (node.type === "ExportNamedDeclaration") {
      const exportNode = node as {
        start: number;
        end: number;
        declaration: { start: number; end: number; type: string } | null;
        specifiers: ReadonlyArray<unknown>;
        source: { value: unknown } | null;
      };

      if (exportNode.source !== null) {
        // Re-export from another module
        const reSource = exportNode.source.value as string;
        if (isInternalImport(reSource, mod)) {
          // In split output: if the source module is in another chunk,
          // keep the re-export as-is (it'll reference the chunk file)
          if (chunkModuleIds) {
            const resolvedDep =
              mod.resolvedImports.get(reSource) ??
              resolveModule(reSource, mod.id);
            if (resolvedDep && !chunkModuleIds.has(resolvedDep)) {
              // Cross-chunk re-export — keep it
              continue;
            }
          }
          if (isEntry) {
            // Entry module: keep the export specifiers but remove the source
            // (the module is inlined, so we re-export from local scope)
            const specNames = (
              exportNode.specifiers as ReadonlyArray<{
                local: { name: string };
                exported: { name: string };
              }>
            ).map((s) => {
              const local = s.local.name;
              const exported = s.exported.name;
              return local === exported ? local : `${local} as ${exported}`;
            });
            if (specNames.length > 0) {
              ms.overwrite(
                node.start,
                node.end,
                `export { ${specNames.join(", ")} };`,
              );
            } else {
              ms.remove(node.start, node.end);
            }
          } else {
            ms.remove(node.start, node.end);
          }
        }
      } else if (exportNode.declaration !== null) {
        // export const x = ... -> const x = ...
        // Remove the 'export ' keyword prefix
        if (!isEntry) {
          ms.overwrite(node.start, exportNode.declaration.start, "");
        }
      } else if (exportNode.specifiers.length > 0) {
        // export { x, y } — remove if not entry
        if (!isEntry) {
          ms.remove(node.start, node.end);
        }
      }
    } else if (node.type === "ExportDefaultDeclaration") {
      const exportDefault = node as {
        start: number;
        end: number;
        declaration: { start: number; end: number; type: string };
      };
      if (!isEntry) {
        // Remove 'export default ' for non-entry modules
        if (
          exportDefault.declaration.type === "FunctionDeclaration" ||
          exportDefault.declaration.type === "ClassDeclaration"
        ) {
          ms.overwrite(node.start, exportDefault.declaration.start, "");
        }
      }
    } else if (node.type === "ExportAllDeclaration") {
      const exportAll = node as {
        source: { value: unknown };
        start: number;
        end: number;
      };
      const reSource = exportAll.source.value as string;
      if (isInternalImport(reSource, mod)) {
        if (isEntry) {
          // Entry module: rewrite export * to explicit named exports
          // from the dependency's export list
          const depExportNames: string[] = [];
          for (const dep of mod.dependencies) {
            if (
              dep instanceof Module &&
              dep.id.includes(
                reSource.replace(/^\.\//, "").replace(/\.\w+$/, ""),
              )
            ) {
              for (const exp of dep.exports) {
                if (exp.exported && exp.exported !== "default") {
                  depExportNames.push(exp.exported);
                }
              }
            }
          }
          if (depExportNames.length > 0) {
            ms.overwrite(
              node.start,
              node.end,
              `export { ${depExportNames.join(", ")} };`,
            );
          } else {
            ms.remove(node.start, node.end);
          }
        } else {
          ms.remove(node.start, node.end);
        }
      }
    }
  }

  const code = ms.toString().trim();
  const map = generateMap
    ? ms.generateMap({ source: mod.id, includeContent: true })
    : null;
  return { code, map };
};

/**
 * Converts Module instances to SplittableModule for split-point detection.
 * Resolves dynamic import sources (relative paths) to absolute module IDs.
 */
const toSplittableModules = (
  modules: ReadonlyArray<Module>,
): ReadonlyArray<SplittableModule> => {
  // Build a lookup for resolving relative sources to absolute IDs
  const moduleById = new Map<string, Module>();
  for (let i = 0; i < modules.length; i++) {
    moduleById.set(modules[i].id, modules[i]);
  }

  const result: Array<SplittableModule> = [];
  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    const importedIds: Array<string> = [];
    const importerIds: Array<string> = [];
    for (const dep of mod.dependencies) {
      if (dep instanceof Module) {
        importedIds.push(dep.id);
      }
    }
    for (const imp of mod.importers) {
      importerIds.push(imp.id);
    }

    // Resolve dynamic import sources to absolute module IDs
    const dynamicallyImportedIds: Array<string> = [];
    for (let j = 0; j < mod.dynamicImports.length; j++) {
      const source = mod.dynamicImports[j];
      const resolved = resolveDynamicSource(source, mod, modules);
      if (resolved !== undefined) {
        dynamicallyImportedIds.push(resolved);
      }
    }

    result.push({
      id: mod.id,
      isEntry: mod.isEntry,
      importedIds,
      dynamicallyImportedIds,
      importers: importerIds,
      dynamicImporters: [],
    });
  }
  return result;
};

/**
 * Resolves a dynamic import source string to an absolute module ID.
 */
const resolveDynamicSource = (
  source: string,
  importerMod: Module,
  allModules: ReadonlyArray<Module>,
): string | undefined => {
  const cleanSource = source.replace(/^\.\//, "");
  // Check dependencies of the importer first
  for (const dep of importerMod.dependencies) {
    if (dep instanceof Module) {
      if (dep.id.endsWith(cleanSource)) {
        return dep.id;
      }
    }
  }
  // Fallback: search all modules
  for (let i = 0; i < allModules.length; i++) {
    if (allModules[i].id.endsWith(cleanSource)) {
      return allModules[i].id;
    }
  }
  return undefined;
};

/**
 * Generates split output with multiple chunks when dynamic imports are present.
 * Each dynamic import target becomes its own chunk with a distinct file name.
 * Cross-chunk import() calls are rewritten to reference the generated chunk filename.
 */
const generateSplitOutput = async (
  state: BuildState,
  modules: ReadonlyArray<Module>,
  entryModule: Module,
  format: ModuleFormat,
  defaultFileName: string,
  options: OutputOptions,
  normalizedOutput: NormalizedOutputOptions | undefined,
  hookExecutor: OutputHookExecutor | undefined,
  isWrite: boolean,
): Promise<RollupOutput> => {
  // Collect ALL entry module IDs for splitting, not just the first
  const entryModuleIds = modules
    .filter((mod) => mod.isEntry)
    .map((mod) => mod.id);
  if (entryModuleIds.length === 0) {
    entryModuleIds.push(entryModule.id);
  }

  const splittableModules = toSplittableModules(modules);
  const splitPoints = detectSplitPoints(splittableModules, entryModuleIds);
  const chunkAssignment = assignChunks(
    splittableModules,
    entryModuleIds,
    splitPoints,
  );

  // Build a module lookup
  const moduleById = new Map<string, Module>();
  for (let i = 0; i < modules.length; i++) {
    moduleById.set(modules[i].id, modules[i]);
  }

  // Determine which dynamic import sources map to which resolved module IDs
  const dynamicSourceToResolved = new Map<string, string>();
  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    for (let j = 0; j < mod.dynamicImports.length; j++) {
      const source = mod.dynamicImports[j];
      if (!dynamicSourceToResolved.has(source)) {
        const resolved = resolveDynamicSource(source, mod, modules);
        if (resolved !== undefined) {
          dynamicSourceToResolved.set(source, resolved);
        }
      }
    }
  }

  // For each chunk, determine its root module (entry or dynamic entry)
  // and which split point it corresponds to
  const splitPointByModuleId = new Map<string, (typeof splitPoints)[number]>();
  for (let i = 0; i < splitPoints.length; i++) {
    splitPointByModuleId.set(splitPoints[i].moduleId, splitPoints[i]);
  }

  // Generate each chunk
  const outputChunks: Array<OutputChunk> = [];
  const chunkFileNameByModuleId = new Map<string, string>();

  // First pass: render all chunks and compute file names
  const chunkEntries = Array.from(chunkAssignment.entries());
  const renderedChunks: Array<{
    name: string;
    moduleIds: Array<string>;
    code: string;
    isEntry: boolean;
    isDynamicEntry: boolean;
    facadeModuleId: string;
    exports: ReadonlyArray<string>;
    externalImports: ReadonlyArray<ImportBinding>;
    externalImportSources: Array<string>;
    importedBindingsRecord: Record<string, Array<string>>;
    sourceMap?: ExistingRawSourceMap | null;
  }> = [];

  for (let ci = 0; ci < chunkEntries.length; ci++) {
    const [chunkName, chunkModuleIds] = chunkEntries[ci];

    // Determine the facade module for this chunk
    let facadeModule: Module | undefined;
    // Check if this chunk contains ANY entry module (not just the first one)
    let isEntryChunk = false;
    for (let m = 0; m < chunkModuleIds.length; m++) {
      const mod = moduleById.get(chunkModuleIds[m]);
      if (mod && mod.isEntry) {
        facadeModule = mod;
        isEntryChunk = true;
        break;
      }
    }

    if (!isEntryChunk) {
      // Find the split point module that acts as the facade
      for (let m = 0; m < chunkModuleIds.length; m++) {
        if (splitPointByModuleId.has(chunkModuleIds[m])) {
          facadeModule = moduleById.get(chunkModuleIds[m]);
          break;
        }
      }
      if (facadeModule === undefined && chunkModuleIds.length > 0) {
        facadeModule = moduleById.get(chunkModuleIds[0]);
      }
    }

    if (facadeModule === undefined) {
      continue;
    }

    const isDynamicEntry =
      !isEntryChunk && splitPointByModuleId.has(facadeModule.id);

    // Render modules belonging to this chunk.
    // Dependencies must come before the modules that import them.
    // Use topological sort to ensure correct ordering.
    const chunkModules: Module[] = [];
    for (const id of chunkModuleIds) {
      const m = moduleById.get(id);
      if (m) chunkModules.push(m);
    }
    const sortedChunkModules = topologicalSort(chunkModules);
    const orderedModuleIds = sortedChunkModules.map((m) => m.id);
    const chunkRenderedModules: Array<ConcatModule> = [];
    for (let m = 0; m < orderedModuleIds.length; m++) {
      const mod = moduleById.get(orderedModuleIds[m]);
      if (mod === undefined) {
        continue;
      }

      // Skip tree-shaken modules unless they are the facade or entry.
      // But never skip modules that are the ONLY module in this chunk
      // (they're here because the splitter assigned them).
      if (
        state.includedStatementsByModule !== undefined &&
        !mod.isIncluded &&
        mod !== facadeModule &&
        chunkModuleIds.length > 1
      ) {
        continue;
      }

      const isModEntry = mod === facadeModule;
      // For shared chunk facades (non-entry split points), don't apply
      // tree-shaking statement removal — their code is needed by other chunks.
      const isSharedChunkFacade = isModEntry && !mod.isEntry;
      const modStatements = isSharedChunkFacade
        ? undefined
        : state.includedStatementsByModule?.get(mod.id);
      const shouldMap =
        options.sourcemap !== false && options.sourcemap !== undefined;
      const chunkModIdSet = new Set(chunkModuleIds);
      const rendered = renderSingleModule(
        mod,
        isModEntry,
        format,
        modStatements,
        shouldMap,
        chunkModIdSet,
      );
      if (rendered.code.length > 0) {
        chunkRenderedModules.push({
          id: mod.id,
          code: rendered.code,
          map: rendered.map,
        });
      }
    }

    const concatenated = concatenateModules(chunkRenderedModules);

    // Collect external imports for this chunk's facade
    const externalImports = getExternalImportBindings(facadeModule);
    const exportBindings = getExportBindings(facadeModule);
    const exportNames: Array<string> = [];
    for (let i = 0; i < exportBindings.length; i++) {
      exportNames.push(exportBindings[i].exported);
    }

    const externalImportSources: Array<string> = [];
    const importedBindingsRecord: Record<string, Array<string>> = {};
    for (let i = 0; i < externalImports.length; i++) {
      const imp = externalImports[i];
      if (!externalImportSources.includes(imp.source)) {
        externalImportSources.push(imp.source);
      }
      if (importedBindingsRecord[imp.source] === undefined) {
        importedBindingsRecord[imp.source] = [];
      }
      importedBindingsRecord[imp.source].push(imp.imported);
    }

    // Apply format wrapper
    const formatWrapper = getFormatWrapper(format);
    const exportsMode = getExportMode(exportNames, format);
    const formatOptions: FormatOptions = {
      exports: exportsMode,
      strict: true,
      externalImports,
      exportBindings,
    };

    const wrappedCode =
      formatWrapper !== undefined
        ? formatWrapper.wrapChunk(concatenated.code, formatOptions)
        : concatenated.code;

    renderedChunks.push({
      name: chunkName,
      moduleIds: chunkModuleIds,
      code: wrappedCode,
      isEntry: isEntryChunk,
      isDynamicEntry,
      facadeModuleId: facadeModule.id,
      exports: exportNames,
      externalImports,
      externalImportSources,
      importedBindingsRecord,
      sourceMap:
        (concatenated.sourceMap as ExistingRawSourceMap | null) ?? null,
    });
  }

  // Compute file names for all chunks
  for (let i = 0; i < renderedChunks.length; i++) {
    const rc = renderedChunks[i];
    let chunkFileName: string;

    if (rc.isEntry) {
      // Entry chunk uses entryFileNames pattern, or derives from chunk name
      const entryPattern =
        typeof options.entryFileNames === "string"
          ? options.entryFileNames
          : undefined;
      if (entryPattern !== undefined) {
        chunkFileName = resolveChunkFileName(
          { name: rc.name, content: rc.code, format, isEntry: true },
          entryPattern,
        );
      } else {
        // Use the chunk name (derived from entry path) + .js extension
        chunkFileName = rc.name + ".js";
      }
    } else {
      // Dynamic chunk uses chunkFileNames pattern
      const chunkPattern =
        typeof options.chunkFileNames === "string"
          ? options.chunkFileNames
          : undefined;
      chunkFileName = resolveChunkFileName(
        { name: rc.name, content: rc.code, format, isEntry: false },
        chunkPattern,
      );
    }

    chunkFileNameByModuleId.set(rc.facadeModuleId, chunkFileName);
  }

  // Resolve addons once
  const resolvedAddons = await resolveAllAddons({
    banner: options.banner as AddonValue,
    footer: options.footer as AddonValue,
    intro: options.intro as AddonValue,
    outro: options.outro as AddonValue,
  });

  // Second pass: rewrite import() calls in entry chunks and build final OutputChunks
  for (let i = 0; i < renderedChunks.length; i++) {
    const rc = renderedChunks[i];
    let code = rc.code;

    // Rewrite dynamic import() calls to reference chunk file names
    if (rc.isEntry || rc.isDynamicEntry) {
      for (const [source, resolvedId] of dynamicSourceToResolved) {
        const targetFileName = chunkFileNameByModuleId.get(resolvedId);
        if (targetFileName !== undefined) {
          // Replace import("./source") or import('./source') with import("./chunkFile")
          const escapedSource = source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const importPattern = new RegExp(
            `import\\(\\s*(['"])${escapedSource}\\1\\s*\\)`,
            "g",
          );
          const base =
            ((options as Record<string, unknown>).base as string | undefined) ??
            "/";
          const prefix = base === "/" ? "./" : base;
          code = code.replace(
            importPattern,
            `import("${prefix}${targetFileName}")`,
          );
        }
      }
    }

    // Rewrite static import/export sources to chunk filenames
    // e.g. import { X } from "../core/scheduler" → import { X } from "./chunks/scheduler-hash.js"
    for (const [moduleId, chunkFile] of chunkFileNameByModuleId) {
      if (moduleId === rc.facadeModuleId) continue; // Don't rewrite self-references
      // Find all import/export-from statements referencing this module
      // by any of its possible source paths
      const mod = moduleById.get(moduleId);
      if (!mod) continue;
      // Build all possible source strings that could reference this module
      const sourcePatterns: Array<string> = [];
      // Check dependencies of all modules in this chunk for references to moduleId
      for (const chunkModId of rc.moduleIds) {
        const chunkMod = moduleById.get(chunkModId);
        if (!chunkMod) continue;
        for (const imp of chunkMod.imports) {
          const resolved =
            chunkMod.resolvedImports.get(imp.source) ??
            resolveModule(imp.source, chunkMod.id);
          if (resolved === moduleId) {
            sourcePatterns.push(imp.source);
          }
        }
        // Also check re-export sources
        for (const exp of chunkMod.exports) {
          if (exp.source) {
            const resolved =
              chunkMod.resolvedImports.get(exp.source) ??
              resolveModule(exp.source, chunkMod.id);
            if (resolved === moduleId) {
              sourcePatterns.push(exp.source);
            }
          }
        }
      }
      // Compute relative path from importing chunk to target chunk.
      // Uses posix-style path.relative() logic.
      const importerFile = chunkFileNameByModuleId.get(rc.facadeModuleId) ?? "";
      const importerDir = importerFile.includes("/")
        ? importerFile.slice(0, importerFile.lastIndexOf("/"))
        : "";
      const targetDir = chunkFile.includes("/")
        ? chunkFile.slice(0, chunkFile.lastIndexOf("/"))
        : "";
      const targetBase = chunkFile.includes("/")
        ? chunkFile.slice(chunkFile.lastIndexOf("/") + 1)
        : chunkFile;

      let relativePath: string;
      if (importerDir === targetDir) {
        relativePath = "./" + targetBase;
      } else {
        // Compute relative path between directories
        const fromParts = importerDir ? importerDir.split("/") : [];
        const toParts = targetDir ? targetDir.split("/") : [];
        // Find common prefix length
        let common = 0;
        while (
          common < fromParts.length &&
          common < toParts.length &&
          fromParts[common] === toParts[common]
        ) {
          common++;
        }
        const ups = fromParts.length - common;
        const downs = toParts.slice(common);
        const rel = ups > 0 ? "../".repeat(ups) : "./";
        relativePath =
          rel + (downs.length > 0 ? downs.join("/") + "/" : "") + targetBase;
      }

      for (const src of new Set(sourcePatterns)) {
        const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const fromPattern = new RegExp(`from\\s*(['"])${escaped}\\1`, "g");
        code = code.replace(fromPattern, `from "${relativePath}"`);
      }
    }

    // Deduplicate import statements: merge multiple imports from the
    // same source into a single import with all bindings combined.
    code = deduplicateImports(code);

    // Apply intro/outro before minification, banner/footer after
    const preMinifyAddonsSplit = {
      ...resolvedAddons,
      banner: "",
      footer: "",
    };
    code = applyAddons(code, preMinifyAddonsSplit);

    // Apply syntax downleveling when target is set (skip CJS — Node.js supports modern syntax)
    if (format !== "cjs" && options.target && options.target !== "esnext") {
      code = downlevelSyntax(code, options.target);
    }

    // Apply minification when compact or minify option is enabled
    const shouldMinifySplit =
      options.compact === true || options.minify === true;
    if (shouldMinifySplit) {
      code = minify(code);
    }

    // Apply banner/footer AFTER minification
    if (resolvedAddons.banner) {
      code = resolvedAddons.banner + "\n" + code;
    }
    if (resolvedAddons.footer) {
      code = code + (code.endsWith("\n") ? "" : "\n") + resolvedAddons.footer;
    }

    const chunkFileName = chunkFileNameByModuleId.get(rc.facadeModuleId)!;

    // Collect dynamicImports array for the entry chunk
    const dynamicImportFileNames: Array<string> = [];
    if (rc.isEntry) {
      for (const [, resolvedId] of dynamicSourceToResolved) {
        const fn = chunkFileNameByModuleId.get(resolvedId);
        if (fn !== undefined && !dynamicImportFileNames.includes(fn)) {
          dynamicImportFileNames.push(fn);
        }
      }
    }

    // Build modules record
    const modulesRecord: Record<string, OutputRenderedModule> = {};
    const removedBindingNames: ReadonlyArray<string> =
      state.treeShakeResult?.removedBindings ?? [];
    for (let m = 0; m < rc.moduleIds.length; m++) {
      const mod = moduleById.get(rc.moduleIds[m]);
      if (mod === undefined) {
        continue;
      }
      const renderedExports: Array<string> = [];
      const removedExports: Array<string> = [];
      for (let j = 0; j < mod.exports.length; j++) {
        const name = mod.exports[j].exported ?? mod.exports[j].local ?? "";
        if (removedBindingNames.includes(name) && !mod.isEntry) {
          removedExports.push(name);
        } else {
          renderedExports.push(name);
        }
      }
      modulesRecord[mod.id] = {
        code: mod.isIncluded ? mod.code : "",
        originalLength: mod.code.length,
        removedExports,
        renderedExports,
        renderedLength: mod.isIncluded ? mod.code.length : 0,
      };
    }

    const renderedChunkInfo: RenderedChunk = {
      type: "chunk",
      dynamicImports: dynamicImportFileNames,
      exports: [...rc.exports],
      facadeModuleId: rc.facadeModuleId,
      fileName: chunkFileName,
      implicitlyLoadedBefore: [],
      importedBindings: rc.importedBindingsRecord,
      imports: rc.externalImportSources,
      isDynamicEntry: rc.isDynamicEntry,
      isEntry: rc.isEntry,
      isImplicitEntry: false,
      moduleIds: rc.moduleIds,
      modules: modulesRecord,
      name: rc.name,
      referencedFiles: [],
    };

    // Fire renderChunk hook
    let chunkCode = code;
    if (hookExecutor !== undefined && normalizedOutput !== undefined) {
      const renderChunkResult = await hookExecutor.renderChunk(
        chunkCode,
        renderedChunkInfo,
        normalizedOutput,
      );
      chunkCode = renderChunkResult.code;
    }

    // Apply source map output mode (inline/hidden/normal)
    let finalChunkCode = chunkCode;
    let chunkMap: ExistingRawSourceMap | null = null;
    let chunkMapFileName: string | null = null;
    if (rc.sourceMap && options.sourcemap) {
      const smOptions: SourcemapOutputOptions = {
        mode: options.sourcemap as boolean | "inline" | "hidden",
        file: chunkFileName,
      };
      const smResult = generateSourcemapOutput(
        rc.sourceMap,
        chunkCode,
        smOptions,
      );
      finalChunkCode = smResult.code;
      chunkMap = smResult.map;
      chunkMapFileName = smResult.mapFileName;
    }

    const chunk: OutputChunk = {
      ...renderedChunkInfo,
      code: finalChunkCode,
      preliminaryFileName: chunkFileName,
      sourcemapFileName: chunkMapFileName,
      map: chunkMap,
    };

    outputChunks.push(chunk);
  }

  // Check chunk sizes against chunkSizeWarningLimit
  const chunkSizeLimit =
    ((options as Record<string, unknown>).chunkSizeWarningLimit as
      number | undefined) ?? 500;
  for (const oc of outputChunks) {
    const sizeKB = oc.code.length / 1024;
    if (sizeKB > chunkSizeLimit) {
      process.stderr.write(
        `(!) "${oc.fileName}" is ${sizeKB.toFixed(1)} kB, which exceeds the ${chunkSizeLimit} kB chunkSizeWarningLimit.\n`,
      );
    }
  }

  // Reorder chunks for progressive loading (§9.4)
  if (outputChunks.length > 1) {
    const streamChunks: Array<StreamChunk> = outputChunks.map((oc) => ({
      id: oc.fileName,
      content: oc.code,
      dependencies: Object.keys(oc.importedBindings || {}),
      isShared: !oc.isEntry && !oc.isDynamicEntry,
      isHotPath: oc.isEntry,
      isEntry: oc.isEntry,
    }));
    const ordered = orderStream(streamChunks);
    // Reorder outputChunks to match stream order
    const chunkByFileName = new Map(
      outputChunks.map((oc) => [oc.fileName, oc]),
    );
    const reordered: Array<OutputChunk> = [];
    for (const sc of ordered.chunks) {
      const oc = chunkByFileName.get(sc.id);
      if (oc) reordered.push(oc);
    }
    // Add any chunks not in the ordered set (shouldn't happen, but safe)
    for (const oc of outputChunks) {
      if (!reordered.includes(oc)) reordered.push(oc);
    }
    outputChunks.length = 0;
    outputChunks.push(...reordered);
  }

  // Fire generateBundle hook and collect assets added by plugins
  const hookBundle: OutputBundle = {};
  if (hookExecutor !== undefined && normalizedOutput !== undefined) {
    for (let i = 0; i < outputChunks.length; i++) {
      (hookBundle as Record<string, OutputChunk>)[outputChunks[i].fileName] =
        outputChunks[i];
    }
    await hookExecutor.generateBundle(normalizedOutput, hookBundle, isWrite);
  }

  // Collect assets added by generateBundle hooks (e.g., index.html)
  const hookAssets: Array<OutputAsset> = [];
  const chunkNames = new Set(outputChunks.map((c) => c.fileName));
  for (const [name, item] of Object.entries(hookBundle)) {
    if (!chunkNames.has(name) && (item as { type: string }).type === "asset") {
      hookAssets.push(item as unknown as OutputAsset);
    }
  }

  // Collect emitted assets from plugins
  const emittedAssets = collectEmittedAssets(state.fileEmitter);
  const outputItems: Array<OutputChunk | OutputAsset> = [
    ...outputChunks,
    ...emittedAssets,
    ...hookAssets,
  ];

  return {
    output: outputItems as unknown as readonly [
      OutputChunk,
      ...(OutputChunk | OutputAsset)[],
    ],
  };
};

/**
 * Compute the output file path for a module in preserveModules mode.
 * Strips the preserveModulesRoot prefix (if any) and replaces the extension with .js.
 *
 * @param moduleId - The absolute or relative module ID
 * @param preserveModulesRoot - Optional root directory to strip from paths
 * @returns The output file path relative to the output directory
 */
const getPreserveModulesOutputPath = (
  moduleId: string,
  preserveModulesRoot: string | undefined,
): string => {
  let relativePath = moduleId;

  if (preserveModulesRoot !== undefined) {
    // Strip the root prefix if the module path starts with it
    const root = preserveModulesRoot.endsWith("/")
      ? preserveModulesRoot
      : preserveModulesRoot + "/";
    if (relativePath.startsWith(root)) {
      relativePath = relativePath.slice(root.length);
    } else if (relativePath.startsWith(preserveModulesRoot)) {
      relativePath = relativePath.slice(preserveModulesRoot.length);
      if (relativePath.startsWith("/")) {
        relativePath = relativePath.slice(1);
      }
    }
  }

  // Strip leading ./ or /
  if (relativePath.startsWith("./")) {
    relativePath = relativePath.slice(2);
  } else if (relativePath.startsWith("/")) {
    relativePath = relativePath.slice(1);
  }

  // Replace extension with .js
  const ext = extname(relativePath);
  if (ext) {
    relativePath = relativePath.slice(0, -ext.length) + ".js";
  } else {
    relativePath = relativePath + ".js";
  }

  return relativePath;
};

/**
 * Render a module for preserveModules mode - keeps all import/export statements
 * intact (unlike renderSingleModule which strips internal imports).
 * Only rewrites import sources to point to the correct output file paths.
 *
 * @param mod - The module to render
 * @param format - The output format
 * @param moduleOutputPaths - Map from module ID to output file path
 * @param thisOutputPath - The output file path for this module
 * @param includedStatements - Optional set of statement indices from tree-shaking
 * @returns The rendered code string
 */
const renderPreserveModule = (
  mod: Module,
  format: ModuleFormat,
  moduleOutputPaths: ReadonlyMap<string, string>,
  thisOutputPath: string,
  includedStatements?: ReadonlySet<number>,
  generateMap: boolean = false,
): { code: string; map: SourceMapData | null } => {
  const ms = new MagicString(mod.code);

  if (mod.ast === null) {
    return { code: mod.code, map: null };
  }

  const body = mod.ast.body;
  for (let i = 0; i < body.length; i++) {
    const node = body[i];

    // If tree-shaking is active and this statement is not included, remove it
    if (
      includedStatements !== undefined &&
      !includedStatements.has(i) &&
      node.type !== "ImportDeclaration"
    ) {
      const nextStart =
        i + 1 < body.length ? body[i + 1].start : mod.code.length;
      ms.remove(node.start, nextStart);
      continue;
    }

    if (node.type === "ImportDeclaration") {
      const importNode = node as {
        start: number;
        end: number;
        source: { start: number; end: number; value: unknown; raw: string };
      };
      const source = importNode.source.value as string;

      // Find which dependency this import resolves to
      const resolvedId = resolveImportToModuleId(source, mod);
      if (resolvedId !== undefined && moduleOutputPaths.has(resolvedId)) {
        // Rewrite the source to point to the output path
        const targetPath = moduleOutputPaths.get(resolvedId)!;
        const newSource = computeRelativeImportPath(thisOutputPath, targetPath);
        ms.overwrite(
          importNode.source.start,
          importNode.source.end,
          JSON.stringify(newSource),
        );
      }
      // External imports are kept as-is
    } else if (node.type === "ExportNamedDeclaration") {
      const exportNode = node as {
        start: number;
        end: number;
        source: { start: number; end: number; value: unknown } | null;
      };
      if (exportNode.source !== null) {
        const source = exportNode.source.value as string;
        const resolvedId = resolveImportToModuleId(source, mod);
        if (resolvedId !== undefined && moduleOutputPaths.has(resolvedId)) {
          const targetPath = moduleOutputPaths.get(resolvedId)!;
          const newSource = computeRelativeImportPath(
            thisOutputPath,
            targetPath,
          );
          ms.overwrite(
            exportNode.source.start,
            exportNode.source.end,
            JSON.stringify(newSource),
          );
        }
      }
    } else if (node.type === "ExportAllDeclaration") {
      const exportAll = node as {
        start: number;
        end: number;
        source: { start: number; end: number; value: unknown };
      };
      const source = exportAll.source.value as string;
      const resolvedId = resolveImportToModuleId(source, mod);
      if (resolvedId !== undefined && moduleOutputPaths.has(resolvedId)) {
        const targetPath = moduleOutputPaths.get(resolvedId)!;
        const newSource = computeRelativeImportPath(thisOutputPath, targetPath);
        ms.overwrite(
          exportAll.source.start,
          exportAll.source.end,
          JSON.stringify(newSource),
        );
      }
    }
  }

  const code = ms.toString().trim();
  const map = generateMap
    ? ms.generateMap({ source: mod.id, includeContent: true })
    : null;
  return { code, map };
};

/**
 * Resolve an import source string to a module ID by checking module dependencies.
 */
const resolveImportToModuleId = (
  source: string,
  mod: Module,
): string | undefined => {
  for (const dep of mod.dependencies) {
    if (dep instanceof Module) {
      if (
        dep.id === source ||
        dep.id.endsWith(source) ||
        dep.id.includes(source.replace(/^\.\//, ""))
      ) {
        return dep.id;
      }
    }
  }
  return undefined;
};

/**
 * Compute the relative import path from one output file to another.
 */
const computeRelativeImportPath = (from: string, to: string): string => {
  const fromDir = from.includes("/")
    ? from.slice(0, from.lastIndexOf("/"))
    : ".";
  const rel = posix.relative(fromDir, to);
  if (!rel.startsWith(".")) {
    return "./" + rel;
  }
  return rel;
};

/**
 * Generates output in preserveModules mode - each module becomes its own chunk.
 * No bundling/concatenation occurs. The output directory structure mirrors
 * the module graph structure relative to preserveModulesRoot.
 */
const generatePreserveModulesOutput = async (
  state: BuildState,
  modules: ReadonlyArray<Module>,
  entryModule: Module,
  format: ModuleFormat,
  options: OutputOptions,
  normalizedOutput: NormalizedOutputOptions | undefined,
  hookExecutor: OutputHookExecutor | undefined,
  isWrite: boolean,
): Promise<RollupOutput> => {
  const preserveModulesRoot = options.preserveModulesRoot;

  // Build output path map for all modules
  const moduleOutputPaths = new Map<string, string>();
  for (let i = 0; i < modules.length; i++) {
    const outputPath = getPreserveModulesOutputPath(
      modules[i].id,
      preserveModulesRoot,
    );
    moduleOutputPaths.set(modules[i].id, outputPath);
  }

  // Build a module lookup
  const moduleById = new Map<string, Module>();
  for (let i = 0; i < modules.length; i++) {
    moduleById.set(modules[i].id, modules[i]);
  }

  // Resolve addons once
  const resolvedAddons = await resolveAllAddons({
    banner: options.banner as AddonValue,
    footer: options.footer as AddonValue,
    intro: options.intro as AddonValue,
    outro: options.outro as AddonValue,
  });

  const outputChunks: Array<OutputChunk> = [];

  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    const outputPath = moduleOutputPaths.get(mod.id)!;
    const isEntry = mod === entryModule;

    // Skip tree-shaken modules (unless entry)
    if (
      state.includedStatementsByModule !== undefined &&
      !mod.isIncluded &&
      !isEntry
    ) {
      continue;
    }

    // Render the module preserving import/export statements
    const modStatements = state.includedStatementsByModule?.get(mod.id);
    const shouldMapPM =
      options.sourcemap !== false && options.sourcemap !== undefined;
    const renderResult = renderPreserveModule(
      mod,
      format,
      moduleOutputPaths,
      outputPath,
      modStatements,
      shouldMapPM,
    );
    const renderedCode = renderResult.code;
    const renderedMap = renderResult.map;

    // Collect external imports
    const externalImports = getExternalImportBindings(mod);
    const exportBindings = getExportBindings(mod);
    const exportNames: Array<string> = [];
    for (let j = 0; j < exportBindings.length; j++) {
      exportNames.push(exportBindings[j].exported);
    }

    const externalImportSources: Array<string> = [];
    const importedBindingsRecord: Record<string, Array<string>> = {};
    for (let j = 0; j < externalImports.length; j++) {
      const imp = externalImports[j];
      if (!externalImportSources.includes(imp.source)) {
        externalImportSources.push(imp.source);
      }
      if (importedBindingsRecord[imp.source] === undefined) {
        importedBindingsRecord[imp.source] = [];
      }
      importedBindingsRecord[imp.source].push(imp.imported);
    }

    // Apply format wrapper
    const formatWrapper = getFormatWrapper(format);
    const exportsMode = getExportMode(exportNames, format);
    const formatOptions: FormatOptions = {
      exports: exportsMode,
      strict: true,
      externalImports,
      exportBindings,
    };

    const wrappedCode =
      formatWrapper !== undefined
        ? formatWrapper.wrapChunk(renderedCode, formatOptions)
        : renderedCode;

    // Apply intro/outro before minification, banner/footer after
    const preMinifyAddonsPM = { ...resolvedAddons, banner: "", footer: "" };
    const addonCodePM = applyAddons(wrappedCode, preMinifyAddonsPM);

    // Apply syntax downleveling when target is set (skip CJS)
    const downleveledPM =
      format !== "cjs" && options.target && options.target !== "esnext"
        ? downlevelSyntax(addonCodePM, options.target)
        : addonCodePM;

    // Apply minification when compact or minify option is enabled
    const shouldMinifyPM = options.compact === true || options.minify === true;
    let finalCode = shouldMinifyPM ? minify(downleveledPM) : downleveledPM;

    // Apply banner/footer AFTER minification
    if (resolvedAddons.banner) {
      finalCode = resolvedAddons.banner + "\n" + finalCode;
    }
    if (resolvedAddons.footer) {
      finalCode =
        finalCode +
        (finalCode.endsWith("\n") ? "" : "\n") +
        resolvedAddons.footer;
    }

    // Collect import sources (internal modules this module imports)
    const internalImportSources: Array<string> = [];
    for (const dep of mod.dependencies) {
      if (dep instanceof Module && moduleOutputPaths.has(dep.id)) {
        const depPath = moduleOutputPaths.get(dep.id)!;
        if (!internalImportSources.includes(depPath)) {
          internalImportSources.push(depPath);
        }
      }
    }

    // Build modules record for this chunk (just this one module)
    const modulesRecord: Record<string, OutputRenderedModule> = {};
    const removedBindingNames: ReadonlyArray<string> =
      state.treeShakeResult?.removedBindings ?? [];
    const renderedExports: Array<string> = [];
    const removedExports: Array<string> = [];
    for (let j = 0; j < mod.exports.length; j++) {
      const name = mod.exports[j].exported ?? mod.exports[j].local ?? "";
      if (removedBindingNames.includes(name) && !mod.isEntry) {
        removedExports.push(name);
      } else {
        renderedExports.push(name);
      }
    }
    modulesRecord[mod.id] = {
      code: mod.isIncluded ? mod.code : "",
      originalLength: mod.code.length,
      removedExports,
      renderedExports,
      renderedLength: mod.isIncluded ? mod.code.length : 0,
    };

    // Compute the chunk name from the output path (without extension)
    const chunkName = outputPath.replace(/\.js$/, "").replace(/\//g, "_");

    const renderedChunkInfo: RenderedChunk = {
      type: "chunk",
      dynamicImports: [...mod.dynamicImports],
      exports: exportNames,
      facadeModuleId: mod.id,
      fileName: outputPath,
      implicitlyLoadedBefore: [],
      importedBindings: importedBindingsRecord,
      imports: [...externalImportSources, ...internalImportSources],
      isDynamicEntry: false,
      isEntry,
      isImplicitEntry: false,
      moduleIds: [mod.id],
      modules: modulesRecord,
      name: chunkName,
      referencedFiles: [],
    };

    // Fire renderChunk hook
    let chunkCode = finalCode;
    if (hookExecutor !== undefined && normalizedOutput !== undefined) {
      const renderChunkResult = await hookExecutor.renderChunk(
        chunkCode,
        renderedChunkInfo,
        normalizedOutput,
      );
      chunkCode = renderChunkResult.code;
    }

    // Apply source map output mode
    let finalChunkCodePM = chunkCode;
    let chunkMapPM: ExistingRawSourceMap | null = null;
    let chunkMapFileNamePM: string | null = null;
    if (renderedMap && options.sourcemap) {
      const smOptions: SourcemapOutputOptions = {
        mode: options.sourcemap as boolean | "inline" | "hidden",
        file: outputPath,
      };
      const smResult = generateSourcemapOutput(
        renderedMap as ExistingRawSourceMap,
        chunkCode,
        smOptions,
      );
      finalChunkCodePM = smResult.code;
      chunkMapPM = smResult.map;
      chunkMapFileNamePM = smResult.mapFileName;
    }

    const chunk: OutputChunk = {
      ...renderedChunkInfo,
      code: finalChunkCodePM,
      preliminaryFileName: outputPath,
      sourcemapFileName: chunkMapFileNamePM,
      map: chunkMapPM,
    };

    outputChunks.push(chunk);
  }

  // Check chunk sizes against chunkSizeWarningLimit
  const chunkSizeLimit =
    ((options as Record<string, unknown>).chunkSizeWarningLimit as
      number | undefined) ?? 500;
  for (const oc of outputChunks) {
    const sizeKB = oc.code.length / 1024;
    if (sizeKB > chunkSizeLimit) {
      process.stderr.write(
        `(!) "${oc.fileName}" is ${sizeKB.toFixed(1)} kB, which exceeds the ${chunkSizeLimit} kB chunkSizeWarningLimit.\n`,
      );
    }
  }

  // Fire generateBundle hook
  if (hookExecutor !== undefined && normalizedOutput !== undefined) {
    const bundle: OutputBundle = {};
    for (let i = 0; i < outputChunks.length; i++) {
      (bundle as Record<string, OutputChunk>)[outputChunks[i].fileName] =
        outputChunks[i];
    }
    await hookExecutor.generateBundle(normalizedOutput, bundle, isWrite);
  }

  // Collect emitted assets from plugins
  const emittedAssets = collectEmittedAssets(state.fileEmitter);
  const outputItems: Array<OutputChunk | OutputAsset> = [
    ...outputChunks,
    ...emittedAssets,
  ];

  return {
    output: outputItems as unknown as readonly [
      OutputChunk,
      ...(OutputChunk | OutputAsset)[],
    ],
  };
};

/**
 * Generates output from build state and output options.
 * Renders modules via MagicString, concatenates in topological order,
 * and applies format wrappers.
 *
 * @param state - The build state containing modules and cache
 * @param options - Output options controlling format, file names, etc.
 * @returns A RollupOutput containing at least one entry chunk
 */
const generateOutput = async (
  state: BuildState,
  options: OutputOptions,
  isWrite: boolean = false,
): Promise<RollupOutput> => {
  const fileName = options.file ?? "bundle.js";
  const format: ModuleFormat = (options.format ?? "es") as ModuleFormat;
  const hookExecutor = state.outputHookExecutor;

  // Normalize output options for hooks that need NormalizedOutputOptions
  const normalizedOutput: NormalizedOutputOptions | undefined =
    state.inputOptions !== undefined
      ? normalizeOutputOptions(options, state.inputOptions)
      : undefined;

  // Fire renderStart hook
  if (
    hookExecutor !== undefined &&
    normalizedOutput !== undefined &&
    state.inputOptions !== undefined
  ) {
    try {
      await hookExecutor.renderStart(normalizedOutput, state.inputOptions);
    } catch (renderStartError: unknown) {
      await hookExecutor.renderError(
        renderStartError instanceof Error
          ? renderStartError
          : new Error(String(renderStartError)),
      );
      throw renderStartError;
    }
  }

  const modules = state.modules as ReadonlyArray<Module>;

  // If no modules, return empty chunk
  if (modules.length === 0) {
    const chunk: OutputChunk = {
      type: "chunk",
      code: "",
      fileName,
      preliminaryFileName: fileName,
      sourcemapFileName: null,
      map: null,
      exports: [],
      facadeModuleId: null,
      isDynamicEntry: false,
      isEntry: true,
      isImplicitEntry: false,
      moduleIds: [],
      name: "bundle",
      dynamicImports: [],
      implicitlyLoadedBefore: [],
      importedBindings: {},
      imports: [],
      modules: {},
      referencedFiles: [],
    };

    // Fire generateBundle even for empty output
    if (hookExecutor !== undefined && normalizedOutput !== undefined) {
      const bundle: OutputBundle = { [fileName]: chunk };
      await hookExecutor.generateBundle(normalizedOutput, bundle, isWrite);
    }

    // Collect emitted assets from plugins
    const emittedAssets = collectEmittedAssets(state.fileEmitter);
    const outputItems: Array<OutputChunk | OutputAsset> = [
      chunk,
      ...emittedAssets,
    ];

    return {
      output: outputItems as unknown as readonly [
        OutputChunk,
        ...(OutputChunk | OutputAsset)[],
      ],
    };
  }

  // Find the entry module (last module in topological order is typically the entry)
  let entryModule: Module | undefined;
  for (let i = 0; i < modules.length; i++) {
    if (modules[i].isEntry) {
      entryModule = modules[i];
      break;
    }
  }
  if (entryModule === undefined) {
    entryModule = modules[modules.length - 1];
  }

  // Detect dynamic imports and multiple entry points in the module graph
  const hasDynamicImports = modules.some(
    (mod) => mod.dynamicImports.length > 0,
  );
  const entryCount = modules.filter((mod) => mod.isEntry).length;
  const shouldSplit =
    (hasDynamicImports || entryCount > 1) &&
    options.inlineDynamicImports !== true;

  try {
    // preserveModules mode: each module becomes its own chunk
    if (options.preserveModules === true) {
      return await generatePreserveModulesOutput(
        state,
        modules,
        entryModule,
        format,
        options,
        normalizedOutput,
        hookExecutor,
        isWrite,
      );
    }

    if (shouldSplit) {
      return await generateSplitOutput(
        state,
        modules,
        entryModule,
        format,
        fileName,
        options,
        normalizedOutput,
        hookExecutor,
        isWrite,
      );
    }

    // Single-chunk path (no dynamic imports or inlineDynamicImports=true)
    // Topological sort: each module comes after all its dependencies.
    // This ensures imported bindings are defined before they're used.
    const topoOrder = topologicalSort(modules);
    const renderedModules: Array<ConcatModule> = [];
    for (let i = 0; i < topoOrder.length; i++) {
      const mod = topoOrder[i];

      // If tree-shaking ran and the module is not included, skip it entirely
      // (unless it is the entry module — always render entries)
      if (
        state.includedStatementsByModule !== undefined &&
        !mod.isIncluded &&
        mod !== entryModule
      ) {
        continue;
      }

      const isEntry = mod === entryModule;
      const modStatements = state.includedStatementsByModule?.get(mod.id);
      const shouldMap =
        options.sourcemap !== false && options.sourcemap !== undefined;
      const rendered = renderSingleModule(
        mod,
        isEntry,
        format,
        modStatements,
        shouldMap,
      );
      if (rendered.code.length > 0) {
        renderedModules.push({
          id: mod.id,
          code: rendered.code,
          map: rendered.map,
        });
      }
    }

    // Concatenate modules
    const concatenated = concatenateModules(renderedModules);

    // Collect external imports and export bindings from entry
    const externalImports = getExternalImportBindings(entryModule);
    const exportBindings = getExportBindings(entryModule);
    const exportNames: Array<string> = [];
    for (let i = 0; i < exportBindings.length; i++) {
      exportNames.push(exportBindings[i].exported);
    }

    // Get external module IDs for imports array
    const externalImportSources: Array<string> = [];
    const importedBindingsRecord: Record<string, Array<string>> = {};
    for (let i = 0; i < externalImports.length; i++) {
      const imp = externalImports[i];
      if (!externalImportSources.includes(imp.source)) {
        externalImportSources.push(imp.source);
      }
      if (importedBindingsRecord[imp.source] === undefined) {
        importedBindingsRecord[imp.source] = [];
      }
      importedBindingsRecord[imp.source].push(imp.imported);
    }

    // Apply format wrapper
    const formatWrapper = getFormatWrapper(format);
    const exports = getExportMode(exportNames, format);
    const formatOptions: FormatOptions = {
      exports,
      strict: true,
      externalImports,
      exportBindings,
    };

    const wrappedCode =
      formatWrapper !== undefined
        ? formatWrapper.wrapChunk(concatenated.code, formatOptions)
        : concatenated.code;

    // Deduplicate import statements that appear multiple times when
    // multiple bundled modules import the same external dependency.
    const deduplicatedCode = deduplicateImports(wrappedCode);

    // Apply addons (banner/footer/intro/outro)
    const resolvedAddons = await resolveAllAddons({
      banner: options.banner as AddonValue,
      footer: options.footer as AddonValue,
      intro: options.intro as AddonValue,
      outro: options.outro as AddonValue,
    });
    // Apply intro/outro (code that should be minified) before minification,
    // but save banner/footer for after (user-provided text that must survive)
    const savedBanner = resolvedAddons.banner;
    const savedFooter = resolvedAddons.footer;
    const preMinifyAddons = {
      ...resolvedAddons,
      banner: "",
      footer: "",
    };
    const addonCode = applyAddons(deduplicatedCode, preMinifyAddons);

    // Apply syntax downleveling when target is set.
    // Skip for CJS — CJS targets Node.js which supports modern syntax natively.
    // The downlevel pass operates on the post-format code which contains CJS
    // require()/module.exports that our parser can't handle.
    const isCjs = format === "cjs";
    const downleveled =
      !isCjs && options.target && options.target !== "esnext"
        ? downlevelSyntax(addonCode, options.target)
        : addonCode;

    // Apply minification when compact or minify option is enabled
    const shouldMinify = options.compact === true || options.minify === true;
    let finalCode = shouldMinify ? minify(downleveled) : downleveled;

    // Apply banner/footer AFTER minification so they're preserved
    if (savedBanner) {
      finalCode = savedBanner + "\n" + finalCode;
    }
    if (savedFooter) {
      finalCode =
        finalCode + (finalCode.endsWith("\n") ? "" : "\n") + savedFooter;
    }

    // Build module info record
    const modulesRecord: Record<string, OutputRenderedModule> = {};
    const removedBindingNames: ReadonlyArray<string> =
      state.treeShakeResult?.removedBindings ?? [];
    for (let i = 0; i < modules.length; i++) {
      const mod = modules[i];
      const renderedExports: Array<string> = [];
      const removedExports: Array<string> = [];
      for (let j = 0; j < mod.exports.length; j++) {
        const name = mod.exports[j].exported ?? mod.exports[j].local ?? "";
        if (removedBindingNames.includes(name) && !mod.isEntry) {
          removedExports.push(name);
        } else {
          renderedExports.push(name);
        }
      }
      modulesRecord[mod.id] = {
        code: mod.isIncluded ? mod.code : "",
        originalLength: mod.code.length,
        removedExports,
        renderedExports,
        renderedLength: mod.isIncluded ? mod.code.length : 0,
      };
    }

    // Collect moduleIds
    const moduleIds: Array<string> = [];
    for (let i = 0; i < modules.length; i++) {
      moduleIds.push(modules[i].id);
    }

    // Build the rendered chunk info for hook arguments
    const renderedChunkInfo: RenderedChunk = {
      type: "chunk",
      dynamicImports: [...entryModule.dynamicImports],
      exports: exportNames,
      facadeModuleId: entryModule.id,
      fileName,
      implicitlyLoadedBefore: [],
      importedBindings: importedBindingsRecord,
      imports: externalImportSources,
      isDynamicEntry: false,
      isEntry: true,
      isImplicitEntry: false,
      moduleIds,
      modules: modulesRecord,
      name: "bundle",
      referencedFiles: [],
    };

    // Fire renderChunk hook for each chunk
    let chunkCode = finalCode;
    if (hookExecutor !== undefined && normalizedOutput !== undefined) {
      const renderChunkResult = await hookExecutor.renderChunk(
        chunkCode,
        renderedChunkInfo,
        normalizedOutput,
      );
      chunkCode = renderChunkResult.code;
    }

    // Apply source map output mode
    let finalChunkCode = chunkCode;
    let chunkMapSingle: ExistingRawSourceMap | null = null;
    let chunkMapFileNameSingle: string | null = null;
    if (concatenated.sourceMap && options.sourcemap) {
      const smOptions: SourcemapOutputOptions = {
        mode: options.sourcemap as boolean | "inline" | "hidden",
        file: fileName,
      };
      const smResult = generateSourcemapOutput(
        concatenated.sourceMap as ExistingRawSourceMap,
        chunkCode,
        smOptions,
      );
      finalChunkCode = smResult.code;
      chunkMapSingle = smResult.map;
      chunkMapFileNameSingle = smResult.mapFileName;
    }

    const chunk: OutputChunk = {
      ...renderedChunkInfo,
      code: finalChunkCode,
      preliminaryFileName: fileName,
      sourcemapFileName: chunkMapFileNameSingle,
      map: chunkMapSingle,
    };

    // Fire generateBundle hook and collect assets added by plugins
    const hookBundle: OutputBundle = { [fileName]: chunk };
    if (hookExecutor !== undefined && normalizedOutput !== undefined) {
      await hookExecutor.generateBundle(normalizedOutput, hookBundle, isWrite);
    }

    // Collect assets added by generateBundle hooks (e.g., index.html)
    const hookAssets: Array<OutputAsset> = [];
    for (const [name, item] of Object.entries(hookBundle)) {
      if (name !== fileName && (item as { type: string }).type === "asset") {
        hookAssets.push(item as unknown as OutputAsset);
      }
    }

    // Collect emitted assets from plugins
    const emittedAssets = collectEmittedAssets(state.fileEmitter);
    const outputItems: Array<OutputChunk | OutputAsset> = [
      chunk,
      ...emittedAssets,
      ...hookAssets,
    ];

    return {
      output: outputItems as unknown as readonly [
        OutputChunk,
        ...(OutputChunk | OutputAsset)[],
      ],
    };
  } catch (renderError: unknown) {
    // Fire renderError hook on failure
    if (hookExecutor !== undefined) {
      await hookExecutor.renderError(
        renderError instanceof Error
          ? renderError
          : new Error(String(renderError)),
      );
    }
    throw renderError;
  }
};

/**
 * Writes generated output to disk.
 * Creates output directories as needed and writes chunks and assets.
 *
 * @param output - The generated output to write
 * @param options - Output options specifying directory/file targets
 */
const writeOutput = async (
  output: RollupOutput,
  options: OutputOptions,
  state: BuildState,
): Promise<void> => {
  const dir = options.dir ?? (options.file ? dirname(options.file) : "dist");

  // Ensure output directory exists
  await mkdir(dir, { recursive: true });

  for (let i = 0; i < output.output.length; i++) {
    const item = output.output[i];
    if (item.type === "chunk") {
      const filePath = options.file ?? join(dir, item.fileName);
      await writeFile(filePath, item.code, "utf-8");

      // Compress with zstd for production delivery (§9.1)
      const encoded = new TextEncoder().encode(item.code);
      const compressed = zstdEncode(encoded);
      await writeFile(`${filePath}.zst`, compressed);

      // Write source map if present (hidden by default — §8.6)
      if (item.map) {
        await writeFile(`${filePath}.map`, JSON.stringify(item.map), "utf-8");
      }
    } else if (item.type === "asset") {
      const filePath = join(dir, item.fileName);
      await mkdir(dirname(filePath), { recursive: true });
      if (typeof item.source === "string") {
        await writeFile(filePath, item.source, "utf-8");
      } else {
        await writeFile(filePath, item.source);
      }
    }
  }

  // Fire writeBundle hook after writing to disk
  if (
    state.outputHookExecutor !== undefined &&
    state.inputOptions !== undefined
  ) {
    const normalizedOutput = normalizeOutputOptions(
      options,
      state.inputOptions,
    );
    const bundleRecord: Record<string, OutputChunk> = {};
    for (let i = 0; i < output.output.length; i++) {
      const item = output.output[i];
      if (item.type === "chunk") {
        bundleRecord[item.fileName] = item;
      }
    }
    const bundle: OutputBundle = bundleRecord;
    await state.outputHookExecutor.writeBundle(normalizedOutput, bundle);
  }
};

/**
 * Runs post-bundle validation on the output and emits warnings via the
 * input options onLog handler. Collects external IDs from the build state
 * modules to pass to the validator.
 *
 * @param result - The generated RollupOutput
 * @param state - The build state containing modules and input options
 */
const runBundleValidation = (result: RollupOutput, state: BuildState): void => {
  const modules = state.modules as ReadonlyArray<Module>;
  const externalIds = new Set<string>();
  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    for (const dep of mod.dependencies) {
      if (dep instanceof ExternalModule) {
        externalIds.add(dep.id);
      }
    }
  }

  const validationResult = validateBundle(
    result.output as ReadonlyArray<OutputChunk | OutputAsset>,
    externalIds,
  );

  if (!validationResult.valid) {
    const onLog = state.inputOptions?.onLog;
    for (let i = 0; i < validationResult.results.length; i++) {
      const chunkResult = validationResult.results[i];
      for (let j = 0; j < chunkResult.warnings.length; j++) {
        const warning = chunkResult.warnings[j];
        if (onLog !== undefined) {
          onLog("warn", warning);
        } else {
          console.warn(`[steamroller] ${warning.message}`);
        }
      }
    }
  }

  // Run import specifier verification
  const importVerification = verifyBuild(
    result.output as ReadonlyArray<OutputChunk | OutputAsset>,
    externalIds,
  );

  if (!importVerification.valid) {
    const onLog = state.inputOptions?.onLog;
    for (let i = 0; i < importVerification.warnings.length; i++) {
      const warning = importVerification.warnings[i];
      if (onLog !== undefined) {
        onLog("warn", warning);
      } else {
        console.warn(`[steamroller] ${warning.message}`);
      }
    }
  }
};

/**
 * Emits an importmap.json asset into the output when the importMap option is
 * enabled. Mutates the output array by appending an OutputAsset.
 *
 * @param result - The generated RollupOutput (mutated in place)
 * @param options - Output options that may contain importMap config
 */
const emitImportMapAsset = (
  result: RollupOutput,
  options: OutputOptions,
): void => {
  if (options.importMap === undefined || options.importMap === false) {
    return;
  }

  const importMapOptions: ImportMapOptions =
    options.importMap === true ? {} : (options.importMap as ImportMapOptions);

  const importMap = generateImportMap(result, importMapOptions);
  const source = serializeImportMap(importMap);

  const asset: OutputAsset = {
    type: "asset",
    fileName: "importmap.json",
    name: "importmap.json",
    names: ["importmap.json"],
    needsCodeReference: false,
    originalFileName: null,
    originalFileNames: [],
    source,
  };

  // Append the asset to the output
  (result.output as unknown as Array<OutputChunk | OutputAsset>).push(asset);
};

/**
 * Runs bundle analysis on the output and prints the report to stdout.
 *
 * @param result - The generated RollupOutput
 * @param mode - The analysis output mode
 */
const runAnalysis = (
  result: RollupOutput,
  mode: boolean | "json" | "html" | "text",
): void => {
  const analysis = analyzeBuild(
    result.output as ReadonlyArray<OutputChunk | OutputAsset>,
  );
  if (mode === "json") {
    process.stdout.write(formatJson(analysis) + "\n");
  } else if (mode === "html") {
    process.stdout.write(formatHtml(analysis) + "\n");
  } else {
    // true or "text"
    process.stdout.write(formatText(analysis) + "\n");
  }
};

/**
 * Creates a RollupBuild object from build state.
 * The returned object exposes the Rollup-compatible build API:
 * - generate() to produce output bundles in memory
 * - write() to produce and write output bundles to disk
 * - close() to release resources and mark the build as done
 * - cache, watchFiles, getTimings accessors for build metadata
 *
 * @param state - The build state to wrap in a RollupBuild
 * @returns A RollupBuild conforming to the Rollup API
 * @throws Error if generate() or write() is called after close()
 */
export const createRollupBuild = (state: BuildState): RollupBuild => {
  const internal: { closed: boolean } = { closed: false };

  const build: RollupBuild = {
    get cache(): RollupCacheType | undefined {
      return state.cache;
    },

    get closed(): boolean {
      return internal.closed;
    },

    get watchFiles(): ReadonlyArray<string> {
      return state.watchFiles;
    },

    get getTimings(): (() => SerializedTimings) | undefined {
      return state.getTimings;
    },

    get optimizationSeed(): number | undefined {
      return state.optimizationSeed;
    },

    async generate(outputOptions: OutputOptions): Promise<RollupOutput> {
      if (internal.closed) {
        throw Object.assign(
          new Error(
            "Bundle is already closed, no more calls to 'generate' are allowed.",
          ),
          { code: ALREADY_CLOSED },
        );
      }
      const result = await generateOutput(state, outputOptions, false);
      emitImportMapAsset(result, outputOptions);
      if (outputOptions.validate === true) {
        runBundleValidation(result, state);
      }
      if (
        outputOptions.analyze !== undefined &&
        outputOptions.analyze !== false
      ) {
        runAnalysis(result, outputOptions.analyze);
      }
      return result;
    },

    async write(outputOptions: OutputOptions): Promise<RollupOutput> {
      if (internal.closed) {
        throw Object.assign(
          new Error(
            "Bundle is already closed, no more calls to 'write' are allowed.",
          ),
          { code: ALREADY_CLOSED },
        );
      }
      const output = await generateOutput(state, outputOptions, true);
      emitImportMapAsset(output, outputOptions);
      if (outputOptions.validate === true) {
        runBundleValidation(output, state);
      }
      if (
        outputOptions.analyze !== undefined &&
        outputOptions.analyze !== false
      ) {
        runAnalysis(output, outputOptions.analyze);
      }
      await writeOutput(output, outputOptions, state);

      // Write build manifest if enabled
      if (state.manifestPath !== false && state.manifestPath) {
        const outputDir =
          outputOptions.dir ??
          (outputOptions.file ? dirname(outputOptions.file) : ".");
        const manifestFullPath = resolve(outputDir, state.manifestPath);
        const outputs = output.output
          .filter((o): o is OutputChunk => o.type === "chunk")
          .map((chunk) => ({
            path: resolve(outputDir, chunk.fileName),
            content: chunk.code,
          }));
        writeBuildManifest(
          manifestFullPath,
          state.optimizationSeed ?? 0,
          VERSION,
          outputs,
          outputDir,
        );
      }

      return output;
    },

    async close(): Promise<void> {
      if (state.outputHookExecutor) {
        await state.outputHookExecutor.closeBundle();
      }
      internal.closed = true;
    },
  };

  return build;
};
