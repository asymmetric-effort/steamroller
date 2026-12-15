/**
 * @module tree-shaking/engine
 * @description Multi-pass tree-shaking engine. Iteratively marks reachable bindings
 * starting from entry exports, following references and side effects until convergence.
 * Uses an iterative loop (no recursion) with explicit worklists.
 */

import { resolve as pathResolve, dirname } from "node:path";
import type { Module } from "../module/Module.js";
import type { Scope, Binding, Reference } from "./scope.js";
import type { SideEffectResult } from "./side-effects.js";
import type { SoundnessMap } from "../type-checker/soundness.js";

// ============================================================
// Public types
// ============================================================

/** Result of a tree-shaking pass over the module graph. */
export interface TreeShakeResult {
  readonly passes: number;
  readonly includedStatements: number;
  readonly totalStatements: number;
  readonly removedBindings: ReadonlyArray<string>;
}

/** Configuration options for tree-shaking behavior. */
export interface TreeShakeOptions {
  readonly enabled: boolean;
  readonly moduleSideEffects:
    boolean | "no-external" | ((id: string, external: boolean) => boolean);
  readonly propertyReadSideEffects: boolean | "always";
  readonly tryCatchDeoptimization: boolean;
  readonly unknownGlobalSideEffects: boolean;
  readonly manualPureFunctions: ReadonlyArray<string>;
  readonly soundnessMap?: SoundnessMap;
}

/**
 * Internal representation of a module's bindings and statements for the engine.
 * This decouples the engine from the AST so the engine operates on a simplified model.
 */
export interface ModuleBindingInfo {
  readonly module: Module;
  readonly scope: Scope;
  readonly bindings: ReadonlyArray<Binding>;
  readonly sideEffectStatements: ReadonlyArray<StatementInfo>;
  readonly statements: ReadonlyArray<StatementInfo>;
  readonly code?: string;
}

/** Simplified statement representation for tree-shaking decisions. */
export interface StatementInfo {
  readonly index: number;
  readonly sideEffectResult: SideEffectResult;
  readonly declaredBindings: ReadonlyArray<Binding>;
  isIncluded: boolean;
}

// ============================================================
// Helper functions
// ============================================================

/**
 * Determine whether a module's side effects should be preserved.
 * @param moduleId - The module ID.
 * @param isExternal - Whether the module is external.
 * @param config - The moduleSideEffects option.
 * @returns true if side effects should be preserved.
 */
const shouldPreserveSideEffects = (
  moduleId: string,
  isExternal: boolean,
  config: TreeShakeOptions["moduleSideEffects"],
): boolean => {
  if (config === true) {
    return true;
  }
  if (config === false) {
    return false;
  }
  if (config === "no-external") {
    return !isExternal;
  }
  return config(moduleId, isExternal);
};

/**
 * Convert a byte offset in source code to line and column.
 */
const offsetToLineColumn = (
  code: string,
  offset: number,
): { line: number; column: number } => {
  let line = 1;
  let column = 0;
  for (let i = 0; i < offset && i < code.length; i++) {
    if (code[i] === "\n") {
      line++;
      column = 0;
    } else {
      column++;
    }
  }
  return { line, column };
};

/**
 * Check if a binding's declaration is at an unsound location.
 * If the soundness map marks this location, the binding's type is unreliable
 * and it should not be removed by tree-shaking.
 */
const isBindingUnsound = (
  binding: Binding,
  moduleId: string,
  code: string,
  soundnessMap: SoundnessMap,
): boolean => {
  const { line, column } = offsetToLineColumn(code, binding.node.start);
  return soundnessMap.has(`${moduleId}:${line}:${column}`);
};

/**
 * Mark a binding as included and add its references to the worklist.
 * @param binding - The binding to include.
 * @param worklist - The worklist of bindings to process.
 */
const includeBinding = (
  binding: Binding,
  worklist: Array<Binding>,
): boolean => {
  if (binding.isIncluded) {
    return false;
  }
  binding.isIncluded = true;
  worklist.push(binding);
  return true;
};

/**
 * Mark a statement as included.
 * @param stmt - The statement to include.
 * @returns true if the statement was newly included.
 */
const includeStatement = (stmt: StatementInfo): boolean => {
  if (stmt.isIncluded) {
    return false;
  }
  stmt.isIncluded = true;
  return true;
};

// ============================================================
// Entry export marking
// ============================================================

/**
 * Mark entry module exports as initially included.
 * For each entry module, find the bindings corresponding to exported names
 * and add them to the worklist.
 *
 * @param moduleInfos - Map from Module to its binding info.
 * @param entryExports - Map from Module to its exported names.
 * @param worklist - The initial worklist to populate.
 */
const markEntryExports = (
  moduleInfos: ReadonlyMap<Module, ModuleBindingInfo>,
  entryExports: ReadonlyMap<Module, ReadonlyArray<string>>,
  worklist: Array<Binding>,
): void => {
  for (const [mod, exportNames] of entryExports) {
    const info = moduleInfos.get(mod);
    if (info === undefined) {
      continue;
    }

    const isWildcard = exportNames.includes("*");
    // If entry has no exports (side-effect-only entry), include ALL bindings
    const isNoExportEntry = exportNames.length === 0;

    for (let i = 0; i < info.bindings.length; i++) {
      const binding = info.bindings[i];
      if (isNoExportEntry || isWildcard || exportNames.includes(binding.name)) {
        includeBinding(binding, worklist);
      }
    }

    // For side-effect-only entries, include all statements
    if (isNoExportEntry) {
      for (let i = 0; i < info.statements.length; i++) {
        includeStatement(info.statements[i]);
        for (let j = 0; j < info.statements[i].declaredBindings.length; j++) {
          includeBinding(info.statements[i].declaredBindings[j], worklist);
        }
      }
      mod.isIncluded = true;
    }

    // Trace re-exports to their source modules. When the entry re-exports
    // a binding from another module (export { X } from "./other"), the
    // binding lives in the source module, not the entry. Find it there.
    for (const exp of mod.exports) {
      if (exp.source) {
        // Find the dependency module matching this source
        for (const dep of mod.dependencies) {
          if (!("ast" in dep)) continue; // skip ExternalModule
          const depMod = dep as Module;
          if (
            depMod.id.includes(
              exp.source.replace(/^\.\//, "").replace(/\.\w+$/, ""),
            )
          ) {
            const depInfo = moduleInfos.get(depMod);
            if (depInfo) {
              depMod.isIncluded = true;
              if (exp.type === "all" || exp.type === "allAs") {
                // Star re-export — include all bindings from the dependency
                for (const binding of depInfo.bindings) {
                  includeBinding(binding, worklist);
                }
              } else {
                // Named re-export — include the specific binding
                const targetName = exp.local ?? exp.exported;
                for (const binding of depInfo.bindings) {
                  if (binding.name === targetName) {
                    includeBinding(binding, worklist);
                  }
                }
              }
              // Also include all statements in the dependency
              for (const stmt of depInfo.statements) {
                includeStatement(stmt);
              }
            }
          }
        }
      }
    }
  }
};

// ============================================================
// Reference tracing
// ============================================================

/**
 * Trace references from an included binding.
 * For each reference made by the binding's scope, if the reference
 * resolves to a binding not yet included, include it.
 *
 * @param binding - The binding whose references to trace.
 * @param moduleInfos - Map from Module to its binding info.
 * @param worklist - The worklist to add newly discovered bindings.
 * @returns true if any new bindings were included.
 */
const traceReferences = (
  binding: Binding,
  moduleInfos: ReadonlyMap<Module, ModuleBindingInfo>,
  worklist: Array<Binding>,
): boolean => {
  let changed = false;

  // Follow all references from this binding's references array
  for (let i = 0; i < binding.references.length; i++) {
    const ref: Reference = binding.references[i];
    if (ref.binding !== null && !ref.binding.isIncluded) {
      const included = includeBinding(ref.binding, worklist);
      if (included) {
        changed = true;
      }
    }
  }

  // Cross-module import tracing: if this binding is an import, include
  // the corresponding export in the imported module.
  if (binding.kind === "import") {
    const importNode = binding.node as unknown as {
      type: string;
      imported?: { name: string };
      local?: { name: string };
    };
    // Find the ImportDeclaration parent to get the source module
    const bindingModule = findModuleForBinding(binding, moduleInfos);
    if (bindingModule) {
      const importedName =
        importNode.imported?.name ?? importNode.local?.name ?? binding.name;
      // Find the target module by looking at import declarations
      const targetModule = findImportTarget(
        bindingModule,
        binding.name,
        importedName,
        moduleInfos,
      );
      if (targetModule) {
        const targetInfo = moduleInfos.get(targetModule);
        if (targetInfo) {
          // Include the exported binding in the target module
          for (let j = 0; j < targetInfo.bindings.length; j++) {
            const tb = targetInfo.bindings[j];
            if (tb.name === importedName && !tb.isIncluded) {
              if (includeBinding(tb, worklist)) {
                changed = true;
              }
            }
          }
          // Also mark the target module as included
          if (!targetModule.isIncluded) {
            targetModule.isIncluded = true;
            changed = true;
          }
        }
      }
    }
  }

  return changed;
};

/** Find the Module that contains a given binding. */
const findModuleForBinding = (
  binding: Binding,
  moduleInfos: ReadonlyMap<Module, ModuleBindingInfo>,
): Module | null => {
  for (const [mod, info] of moduleInfos) {
    for (let i = 0; i < info.bindings.length; i++) {
      if (info.bindings[i] === binding) return mod;
    }
  }
  return null;
};

/** Find the target Module for an import binding. */
const findImportTarget = (
  sourceModule: Module,
  localName: string,
  importedName: string,
  moduleInfos: ReadonlyMap<Module, ModuleBindingInfo>,
): Module | null => {
  // Look through the source module's import declarations in its AST
  // to find which module the import comes from, then match it to a
  // Module in the graph by ID.
  if (!sourceModule.ast) return null;
  const body = (
    sourceModule.ast as unknown as {
      body: ReadonlyArray<{
        type: string;
        source?: { value: string };
        specifiers?: ReadonlyArray<{ local: { name: string } }>;
      }>;
    }
  ).body;
  for (let i = 0; i < body.length; i++) {
    const stmt = body[i];
    if (stmt.type !== "ImportDeclaration" || !stmt.source) continue;
    const specifiers = stmt.specifiers ?? [];
    for (let j = 0; j < specifiers.length; j++) {
      if (specifiers[j].local.name === localName) {
        // Found the import — resolve the source relative to the module
        const importSource = stmt.source.value;
        const sourceDir = dirname(sourceModule.id);
        // For relative imports, resolve against the source module's directory
        if (importSource.startsWith(".")) {
          const resolved = pathResolve(sourceDir, importSource);
          for (const [mod] of moduleInfos) {
            // Match with or without extension
            if (
              mod.id === resolved ||
              mod.id === resolved + ".ts" ||
              mod.id === resolved + ".tsx" ||
              mod.id === resolved + ".js" ||
              mod.id.startsWith(resolved + "/index")
            ) {
              return mod;
            }
          }
        } else {
          // Bare specifier — match by package path
          for (const [mod] of moduleInfos) {
            if (mod.id.includes(importSource.replace(/^@/, ""))) {
              return mod;
            }
          }
        }
      }
    }
  }
  return null;
};

// ============================================================
// Side effect inclusion
// ============================================================

/**
 * Include all statements with side effects for modules whose side effects
 * should be preserved. Also includes bindings declared in those statements.
 *
 * @param moduleInfos - Map from Module to its binding info.
 * @param options - Tree-shake options.
 * @param worklist - The worklist to add newly discovered bindings.
 * @returns true if any new statements or bindings were included.
 */
const includeSideEffects = (
  moduleInfos: ReadonlyMap<Module, ModuleBindingInfo>,
  options: TreeShakeOptions,
  worklist: Array<Binding>,
): boolean => {
  let changed = false;

  for (const [, info] of moduleInfos) {
    const preserve = shouldPreserveSideEffects(
      info.module.id,
      false,
      options.moduleSideEffects,
    );

    if (!preserve) {
      continue;
    }

    for (let i = 0; i < info.sideEffectStatements.length; i++) {
      const stmt = info.sideEffectStatements[i];
      if (includeStatement(stmt)) {
        changed = true;
        // Include bindings declared in this statement
        for (let j = 0; j < stmt.declaredBindings.length; j++) {
          const b = stmt.declaredBindings[j];
          if (includeBinding(b, worklist)) {
            changed = true;
          }
        }
        // Include ALL bindings in this module when a side-effect statement
        // is included. Side effects can reference any binding in the module
        // (e.g. `obj.prop = performWorkUntilDeadline;`), and we can't
        // statically determine which references are needed without full
        // data-flow analysis. This is conservative but correct.
        for (let k = 0; k < info.bindings.length; k++) {
          const b = info.bindings[k];
          if (includeBinding(b, worklist)) {
            changed = true;
          }
        }
      }
    }
  }

  return changed;
};

// ============================================================
// Main tree-shaking entry point
// ============================================================

/**
 * Perform multi-pass tree-shaking over a set of modules.
 *
 * Algorithm:
 * 1. Mark entry exports as included.
 * 2. Include side-effectful statements in modules with side effects.
 * 3. Iteratively trace references from included bindings until no new
 *    bindings are discovered (convergence).
 *
 * @param modules - All modules in the graph.
 * @param entryExports - Map from entry modules to their exported binding names.
 * @param options - Tree-shaking configuration.
 * @param moduleInfos - Pre-computed binding info for each module.
 * @returns The tree-shake result summary.
 */
export const treeShake = (
  modules: ReadonlyArray<Module>,
  entryExports: ReadonlyMap<Module, ReadonlyArray<string>>,
  options: TreeShakeOptions,
  moduleInfos: ReadonlyMap<Module, ModuleBindingInfo>,
): TreeShakeResult => {
  if (!options.enabled) {
    // Mark everything as included
    for (const mod of modules) {
      mod.isIncluded = true;
    }
    let total = 0;
    for (const [, info] of moduleInfos) {
      for (let i = 0; i < info.statements.length; i++) {
        info.statements[i].isIncluded = true;
        total++;
      }
      for (let i = 0; i < info.bindings.length; i++) {
        info.bindings[i].isIncluded = true;
      }
    }
    return {
      passes: 0,
      includedStatements: total,
      totalStatements: total,
      removedBindings: [],
    };
  }

  const worklist: Array<Binding> = [];
  let passes = 0;
  const MAX_PASSES = 1000;

  // Pass 1: Seed with entry exports
  markEntryExports(moduleInfos, entryExports, worklist);

  // Pass 1b: Force-include bindings at unsound locations.
  // The soundness map marks locations where type information is unreliable
  // (any, casts, non-null assertions). Bindings at these locations cannot be
  // safely eliminated because the tree-shaker can't trust inferred dead-code
  // status when the types are unsound.
  if (options.soundnessMap && options.soundnessMap.size > 0) {
    for (const [, info] of moduleInfos) {
      const code = info.code ?? info.module.code;
      if (!code) continue;
      for (let i = 0; i < info.bindings.length; i++) {
        const binding = info.bindings[i];
        if (
          !binding.isIncluded &&
          isBindingUnsound(binding, info.module.id, code, options.soundnessMap)
        ) {
          includeBinding(binding, worklist);
        }
      }
    }
  }

  // Pass 2: Include side-effectful statements
  includeSideEffects(moduleInfos, options, worklist);

  // Multi-pass convergence loop
  let changed = true;
  while (changed && passes < MAX_PASSES) {
    changed = false;
    passes++;

    // Process the worklist: trace references from each binding
    // We snapshot the current worklist length so newly added items
    // are picked up in the same pass.
    let processedCount = 0;
    while (processedCount < worklist.length) {
      const binding = worklist[processedCount];
      processedCount++;
      if (traceReferences(binding, moduleInfos, worklist)) {
        changed = true;
      }
    }

    // After tracing, check if any newly included binding's statements
    // need to be included (for statements that declare included bindings)
    for (const [mod, info] of moduleInfos) {
      for (let i = 0; i < info.statements.length; i++) {
        const stmt = info.statements[i];
        if (stmt.isIncluded) {
          continue;
        }
        // Include statement if any of its declared bindings are included
        for (let j = 0; j < stmt.declaredBindings.length; j++) {
          if (stmt.declaredBindings[j].isIncluded) {
            if (includeStatement(stmt)) {
              changed = true;
            }
            break;
          }
        }
      }

      // When a module is newly included, queue ALL its import bindings
      // for cross-module tracing. This ensures transitive imports are followed.
      if (mod.isIncluded) {
        for (let i = 0; i < info.bindings.length; i++) {
          const b = info.bindings[i];
          if (b.kind === "import" && !b.isIncluded) {
            // Check if this import is actually used in the module
            if (b.references.length > 0) {
              if (includeBinding(b, worklist)) {
                changed = true;
              }
            }
          }
        }
      }
    }
  }

  // Mark modules as included if they have any included binding or statement
  for (const mod of modules) {
    const info = moduleInfos.get(mod);
    if (info === undefined) {
      continue;
    }
    let hasIncluded = false;
    for (let i = 0; i < info.bindings.length; i++) {
      if (info.bindings[i].isIncluded) {
        hasIncluded = true;
        break;
      }
    }
    if (!hasIncluded) {
      for (let i = 0; i < info.statements.length; i++) {
        if (info.statements[i].isIncluded) {
          hasIncluded = true;
          break;
        }
      }
    }
    mod.isIncluded = hasIncluded;
  }

  // Collect results
  let includedStatements = 0;
  let totalStatements = 0;
  const removedBindings: Array<string> = [];

  for (const [, info] of moduleInfos) {
    for (let i = 0; i < info.statements.length; i++) {
      totalStatements++;
      if (info.statements[i].isIncluded) {
        includedStatements++;
      }
    }
    for (let i = 0; i < info.bindings.length; i++) {
      if (!info.bindings[i].isIncluded) {
        removedBindings.push(info.bindings[i].name);
      }
    }
  }

  return { passes, includedStatements, totalStatements, removedBindings };
};
