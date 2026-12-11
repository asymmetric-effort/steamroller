/**
 * @module type-checker/soundness
 * @description Soundness tracking pass. After the type checker identifies
 * locations with `any`, casts, or unchecked types, this pass marks those
 * locations and their transitive dependents as unsound.
 *
 * The optimizer reads the unsound marks to avoid making assumptions
 * about values that may not match their declared types.
 */

import type { TypeCheckDiagnostic } from "./index.js";

/** Map of file:line:column → unsound status. */
export type SoundnessMap = ReadonlyMap<string, UnsoundEntry>;

/** An entry in the soundness map. */
export interface UnsoundEntry {
  /** The file path. */
  readonly file: string;
  /** 1-based line number. */
  readonly line: number;
  /** 0-based column number. */
  readonly column: number;
  /** The condition that caused unsoundness. */
  readonly reason: string;
  /** Whether this was directly unsound or transitively unsound. */
  readonly direct: boolean;
}

/**
 * Build a soundness map from type checker diagnostics.
 *
 * Every diagnostic location that relates to `any`, casts, or unchecked
 * types is marked as unsound. This map is then used by optimization
 * passes to avoid making type-based assumptions at those locations.
 *
 * @param diagnostics - The diagnostics from the type checker.
 * @returns A map of location keys to unsound entries.
 */
/**
 * Build a soundness map from type checker diagnostics.
 *
 * Every diagnostic location that relates to `any`, casts, or unchecked
 * types is marked as directly unsound. Then transitive propagation marks
 * locations that depend on unsound values (via assignment, function calls,
 * or property access) as transitively unsound.
 *
 * @param diagnostics - The diagnostics from the type checker.
 * @param modules - Optional module ASTs for transitive propagation.
 * @returns A map of location keys to unsound entries.
 */
export const buildSoundnessMap = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
  modules?: ReadonlyArray<{
    readonly file: string;
    readonly code: string;
    readonly ast: {
      readonly type: string;
      readonly start: number;
      readonly end: number;
      readonly [key: string]: unknown;
    };
  }>,
): SoundnessMap => {
  const map = new Map<string, UnsoundEntry>();

  const unsoundCodes = new Set([
    "STRICT_ANY",
    "STRICT_CAST",
    "STRICT_UNCHECKED",
    "STRICT_NON_NULL_ASSERTION",
  ]);

  // Phase 1: Mark directly unsound locations
  for (const diag of diagnostics) {
    if (!unsoundCodes.has(diag.code)) continue;

    const key = `${diag.loc.file}:${diag.loc.line}:${diag.loc.column}`;
    if (!map.has(key)) {
      map.set(key, {
        file: diag.loc.file,
        line: diag.loc.line,
        column: diag.loc.column,
        reason: diag.code,
        direct: true,
      });
    }
  }

  // Phase 2: Transitive propagation within modules.
  // Track which binding names are unsound per file, then mark any
  // variable initialized from an unsound binding as transitively unsound.
  if (modules && modules.length > 0) {
    for (const mod of modules) {
      const unsoundNames = collectUnsoundBindingNames(mod, diagnostics);
      if (unsoundNames.size === 0) continue;

      propagateWithinModule(mod, unsoundNames, map);
    }
  }

  return map;
};

/**
 * Collect binding names that are directly unsound in a module.
 */
const collectUnsoundBindingNames = (
  mod: {
    readonly file: string;
    readonly code: string;
    readonly ast: { readonly [key: string]: unknown };
  },
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): Set<string> => {
  const names = new Set<string>();
  const fileDiags = diagnostics.filter((d) => d.loc.file === mod.file);

  // Walk AST to find variable declarators at diagnostic locations
  walkNodes(mod.ast, (node) => {
    if (node.type === "VariableDeclarator") {
      const id = node.id as {
        type: string;
        name?: string;
        start: number;
      } | null;
      if (!id || id.type !== "Identifier") return;

      // Check if this declarator has a type annotation with any
      const typeAnn = node.typeAnnotation as
        { [key: string]: unknown } | null | undefined;
      if (typeAnn) {
        if (hasAnyKeyword(typeAnn)) {
          names.add(id.name as string);
        }
      }

      // Check if any diagnostic points to this declarator's range
      for (const diag of fileDiags) {
        if (
          diag.loc.line >= 1 &&
          node.start !== undefined &&
          node.end !== undefined
        ) {
          const diagOffset = lineColumnToOffset(
            mod.code,
            diag.loc.line,
            diag.loc.column,
          );
          if (
            diagOffset >= (node.start as number) &&
            diagOffset <= (node.end as number)
          ) {
            names.add(id.name as string);
          }
        }
      }
    }
  });

  return names;
};

/**
 * Propagate unsoundness transitively within a module.
 * If `const y = x` and `x` is unsound, mark `y` as transitively unsound.
 */
const propagateWithinModule = (
  mod: {
    readonly file: string;
    readonly code: string;
    readonly ast: { readonly [key: string]: unknown };
  },
  unsoundNames: Set<string>,
  map: Map<string, UnsoundEntry>,
): void => {
  let changed = true;
  let passes = 0;
  const MAX_PASSES = 100;

  while (changed && passes < MAX_PASSES) {
    changed = false;
    passes++;

    walkNodes(mod.ast, (node) => {
      if (node.type !== "VariableDeclarator") return;

      const id = node.id as {
        type: string;
        name?: string;
        start: number;
      } | null;
      if (!id || id.type !== "Identifier") return;

      const name = id.name as string;
      if (unsoundNames.has(name)) return; // already unsound

      // Check if the initializer references any unsound name
      const init = node.init as { [key: string]: unknown } | null;
      if (!init) return;

      if (referencesAnyName(init, unsoundNames)) {
        unsoundNames.add(name);
        changed = true;

        const loc = offsetToLineColumn(mod.code, id.start);
        const key = `${mod.file}:${loc.line}:${loc.column}`;
        if (!map.has(key)) {
          map.set(key, {
            file: mod.file,
            line: loc.line,
            column: loc.column,
            reason: "STRICT_UNCHECKED",
            direct: false,
          });
        }
      }
    });
  }
};

/**
 * Check if a node tree contains any TSKeywordType with keyword "any".
 */
const hasAnyKeyword = (node: { readonly [key: string]: unknown }): boolean => {
  if (node.type === "TSKeywordType" && node.keyword === "any") return true;
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as { readonly [key: string]: unknown };
      if (typeof child.type === "string" && hasAnyKeyword(child)) return true;
    }
  }
  return false;
};

/**
 * Check if an expression tree references any name in the given set.
 */
const referencesAnyName = (
  node: { readonly [key: string]: unknown },
  names: ReadonlySet<string>,
): boolean => {
  if (node.type === "Identifier" && names.has(node.name as string)) return true;
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as { readonly [key: string]: unknown };
      if (typeof child.type === "string" && referencesAnyName(child, names))
        return true;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object" && typeof item.type === "string") {
          if (referencesAnyName(item, names)) return true;
        }
      }
    }
  }
  return false;
};

/**
 * Walk all nodes in an AST tree.
 */
const walkNodes = (
  node: { readonly [key: string]: unknown },
  visitor: (node: { readonly [key: string]: unknown }) => void,
): void => {
  visitor(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as { readonly [key: string]: unknown };
      if (typeof child.type === "string" && typeof child.start === "number") {
        walkNodes(child, visitor);
      }
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item &&
          typeof item === "object" &&
          typeof item.type === "string" &&
          typeof item.start === "number"
        ) {
          walkNodes(item, visitor);
        }
      }
    }
  }
};

/**
 * Convert a byte offset to line:column.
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
 * Convert line:column to byte offset.
 */
const lineColumnToOffset = (
  code: string,
  line: number,
  column: number,
): number => {
  let currentLine = 1;
  let i = 0;
  while (i < code.length && currentLine < line) {
    if (code[i] === "\n") currentLine++;
    i++;
  }
  return i + column;
};

/**
 * Check if a specific source location is marked as unsound.
 *
 * @param map - The soundness map.
 * @param file - The file path.
 * @param line - The 1-based line number.
 * @param column - The 0-based column number.
 * @returns Whether the location is unsound.
 */
export const isUnsound = (
  map: SoundnessMap,
  file: string,
  line: number,
  column: number,
): boolean => map.has(`${file}:${line}:${column}`);

/**
 * Get the unsound entry for a location, if any.
 */
export const getUnsoundEntry = (
  map: SoundnessMap,
  file: string,
  line: number,
  column: number,
): UnsoundEntry | undefined => map.get(`${file}:${line}:${column}`);

/**
 * Get the total count of unsound locations.
 */
export const getUnsoundCount = (map: SoundnessMap): number => map.size;
