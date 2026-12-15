/**
 * @module codegen/concatenate
 * @description Module concatenation for chunk generation. Takes an ordered array
 * of rendered module code strings and concatenates them into a single chunk,
 * handling separators, namespace wrappers, and source position tracking.
 */

import { decodeMappings, encodeMappings } from "../sourcemap/vlq.js";

/**
 * Represents a rendered module ready for concatenation.
 */
export interface RenderedModule {
  readonly id: string;
  readonly code: string;
  readonly magicString?: { toString(): string } | undefined;
  readonly map?: {
    readonly version: 3;
    readonly sources: ReadonlyArray<string>;
    readonly sourcesContent: ReadonlyArray<string | null>;
    readonly names: ReadonlyArray<string>;
    readonly mappings: string;
  } | null;
}

/**
 * Options for module concatenation.
 */
export interface ConcatenateOptions {
  readonly separator?: string;
  readonly namespace?: ReadonlyMap<string, string>;
  readonly banner?: string;
  readonly footer?: string;
}

/**
 * Tracks the source position of a module within the concatenated output.
 */
export interface SourcePosition {
  readonly moduleId: string;
  readonly startLine: number;
  readonly startColumn: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly startOffset: number;
  readonly endOffset: number;
}

/**
 * Result of module concatenation.
 */
export interface ConcatenateResult {
  readonly code: string;
  readonly map?: ReadonlyArray<SourcePosition>;
  readonly sourceMap?: {
    readonly version: 3;
    readonly sources: ReadonlyArray<string>;
    readonly sourcesContent: ReadonlyArray<string | null>;
    readonly names: ReadonlyArray<string>;
    readonly mappings: string;
  } | null;
}

/**
 * Count the number of newline characters in a string.
 *
 * @param str - The string to count newlines in
 * @returns The number of newlines found
 */
const countNewlines = (str: string): number => {
  let count = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === "\n") {
      count++;
    }
  }
  return count;
};

/**
 * Get the column offset after the last newline in a string.
 * If no newline exists, returns the full string length added to the given base column.
 *
 * @param str - The string to examine
 * @param baseColumn - The starting column if no newline is found
 * @returns The column position after the last newline
 */
const getLastLineColumn = (str: string, baseColumn: number): number => {
  const lastNewline = str.lastIndexOf("\n");
  if (lastNewline === -1) {
    return baseColumn + str.length;
  }
  return str.length - lastNewline - 1;
};

/**
 * Wrap module code in a namespace IIFE.
 *
 * @param code - The module code to wrap
 * @param namespaceName - The namespace variable name
 * @returns The wrapped code
 */
const wrapNamespace = (code: string, namespaceName: string): string => {
  return `var ${namespaceName} = (function() {\n${code}\n})();`;
};

/**
 * Concatenate an ordered array of rendered modules into a single chunk.
 * Handles separators between modules, applies namespace wrappers where needed,
 * and tracks source positions for source map offset calculation.
 *
 * @param modules - Ordered array of rendered modules
 * @param options - Concatenation options (separator, namespace map, banner, footer)
 * @returns The concatenated code and source position map
 */
/**
 * Deconflict top-level declarations across concatenated modules.
 * When two modules declare the same name at the top level, the second
 * occurrence is renamed to avoid "Identifier has already been declared".
 */
const deconflictModules = (
  modules: ReadonlyArray<RenderedModule>,
): ReadonlyArray<RenderedModule> => {
  // Pattern matches top-level var/let/const/function/class declarations
  const declPattern =
    /^(?:var|let|const|function|class)\s+([a-zA-Z_$][\w$]*)/gm;

  const seen = new Map<string, number>(); // name → first module index
  const result: RenderedModule[] = [];

  for (let i = 0; i < modules.length; i++) {
    let code = modules[i].code;
    const renames = new Map<string, string>();

    // Find all top-level declarations in this module
    let match: RegExpExecArray | null;
    const localDecls: string[] = [];
    const regex = new RegExp(declPattern.source, "gm");
    while ((match = regex.exec(code)) !== null) {
      localDecls.push(match[1]);
    }

    // Check for conflicts with previously seen names
    for (const name of localDecls) {
      if (seen.has(name) && seen.get(name) !== i) {
        // Conflict — rename in this module
        const newName = `${name}$${i}`;
        renames.set(name, newName);
      } else {
        seen.set(name, i);
      }
    }

    // Apply renames — only at declaration and reference sites, NOT property keys.
    // A property key like { component: Home } should NOT rename "component".
    if (renames.size > 0) {
      for (const [oldName, newName] of renames) {
        // Rename declaration: (var|let|const|function|class) NAME
        code = code.replace(
          new RegExp(
            `((?:var|let|const|function|class)\\s+)${oldName}\\b`,
            "g",
          ),
          `$1${newName}`,
        );
        // Rename references: NAME that is NOT a property key (not followed by :)
        // and NOT a member access (not preceded by .)
        code = code.replace(
          new RegExp(`(?<!\\.)\\b${oldName}\\b(?!\\s*[:])`, "g"),
          newName,
        );
      }
    }

    result.push({
      id: modules[i].id,
      code,
      magicString: modules[i].magicString,
    });
  }

  return result;
};

export const concatenateModules = (
  modules: ReadonlyArray<RenderedModule>,
  options?: ConcatenateOptions,
): ConcatenateResult => {
  const separator = options?.separator ?? "\n\n";
  const namespaceMap = options?.namespace;
  const banner = options?.banner ?? "";
  const footer = options?.footer ?? "";

  if (modules.length === 0) {
    const code = banner + footer;
    return { code, map: [] };
  }

  // Find all duplicate top-level declarations across all modules.
  // Convert duplicate declarations to var assignments to avoid
  // "Identifier has already been declared" errors in strict mode.
  const declRegex = /^(?:function|const|let|var|class)\s+([a-zA-Z_$][\w$]*)/gm;
  const nameCount = new Map<string, number>();
  for (const mod of modules) {
    const regex = new RegExp(declRegex.source, "gm");
    let match: RegExpExecArray | null;
    while ((match = regex.exec(mod.code)) !== null) {
      nameCount.set(match[1], (nameCount.get(match[1]) ?? 0) + 1);
    }
  }
  const duplicateNames = new Set<string>();
  for (const [name, count] of nameCount) {
    if (count > 1) duplicateNames.add(name);
  }

  // Convert ALL occurrences of duplicate declarations to var in ALL modules.
  // const/let → var (can be redeclared), function → var = function, class → var = class
  const deconflicted: RenderedModule[] = [];
  for (const mod of modules) {
    let code = mod.code;
    for (const name of duplicateNames) {
      code = code.replace(
        new RegExp(`^function\\s+${name}\\b`, "gm"),
        `var ${name} = function`,
      );
      code = code.replace(
        new RegExp(`^const\\s+${name}\\b`, "gm"),
        `var ${name}`,
      );
      code = code.replace(
        new RegExp(`^let\\s+${name}\\b`, "gm"),
        `var ${name}`,
      );
      code = code.replace(
        new RegExp(`^class\\s+${name}\\b`, "gm"),
        `var ${name} = class ${name}`,
      );
    }
    deconflicted.push({ id: mod.id, code, magicString: mod.magicString });
  }

  const parts: Array<string> = [];
  const positions: Array<SourcePosition> = [];

  let currentLine = 0;
  let currentColumn = 0;
  let currentOffset = 0;

  // Add banner if present
  if (banner.length > 0) {
    parts.push(banner);
    currentLine += countNewlines(banner);
    currentColumn = getLastLineColumn(banner, currentColumn);
    currentOffset += banner.length;
  }

  for (let i = 0; i < deconflicted.length; i++) {
    const mod = deconflicted[i];

    // Add separator between modules (not before first if no banner)
    if (i > 0 || banner.length > 0) {
      parts.push(separator);
      currentLine += countNewlines(separator);
      currentColumn = getLastLineColumn(separator, currentColumn);
      currentOffset += separator.length;
    }

    // Resolve module code - prefer magicString.toString() if available
    const rawCode =
      mod.magicString !== undefined && mod.magicString !== null
        ? mod.magicString.toString()
        : mod.code;

    // Apply namespace wrapper if needed
    const moduleCode =
      namespaceMap !== undefined && namespaceMap.has(mod.id)
        ? wrapNamespace(rawCode, namespaceMap.get(mod.id)!)
        : rawCode;

    // Track start position
    const startLine = currentLine;
    const startColumn = currentColumn;
    const startOffset = currentOffset;

    // Add module code
    parts.push(moduleCode);

    // Calculate end position
    currentLine += countNewlines(moduleCode);
    currentColumn = getLastLineColumn(moduleCode, currentColumn);
    currentOffset += moduleCode.length;

    positions.push({
      moduleId: mod.id,
      startLine,
      startColumn,
      endLine: currentLine,
      endColumn: currentColumn,
      startOffset,
      endOffset: currentOffset,
    });
  }

  // Add footer if present
  if (footer.length > 0) {
    parts.push(separator);
    currentOffset += separator.length;
    currentLine += countNewlines(separator);
    currentColumn = getLastLineColumn(separator, currentColumn);
    parts.push(footer);
  }

  const code = parts.join("");

  // Build combined source map from per-module maps
  let sourceMap: ConcatenateResult["sourceMap"] = null;
  const hasAnyMap = deconflicted.some((m, idx) => modules[idx]?.map != null);

  if (hasAnyMap) {
    const allSources: Array<string> = [];
    const allSourcesContent: Array<string | null> = [];
    const allNames: Array<string> = [];
    // Build combined decoded mappings array (one entry per output line)
    const totalLines = currentLine + 1;
    const combinedDecoded: Array<Array<Array<number>>> = [];
    for (let l = 0; l < totalLines; l++) {
      combinedDecoded.push([]);
    }

    for (let i = 0; i < deconflicted.length; i++) {
      const originalMod = modules[i];
      const modMap = originalMod?.map;
      if (!modMap || !modMap.mappings) continue;

      const pos = positions[i];
      const sourceIndexOffset = allSources.length;

      // Add this module's sources to the global arrays
      for (let s = 0; s < modMap.sources.length; s++) {
        allSources.push(modMap.sources[s]);
        allSourcesContent.push(modMap.sourcesContent?.[s] ?? null);
      }

      // Add names
      const nameOffset = allNames.length;
      for (const name of modMap.names) {
        allNames.push(name);
      }

      // Decode this module's mappings and offset them
      const decoded = decodeMappings(modMap.mappings);
      for (let lineIdx = 0; lineIdx < decoded.length; lineIdx++) {
        const outputLineIdx = pos.startLine + lineIdx;
        if (outputLineIdx >= totalLines) break;
        const segments = decoded[lineIdx];
        for (const seg of segments) {
          if (seg.length >= 4) {
            // [genCol, sourceIdx, sourceLine, sourceCol, nameIdx?]
            const remapped: Array<number> = [
              seg[0], // genCol stays relative
              (seg[1] as number) + sourceIndexOffset,
              seg[2] as number,
              seg[3] as number,
            ];
            if (seg.length >= 5) {
              remapped.push((seg[4] as number) + nameOffset);
            }
            combinedDecoded[outputLineIdx].push(remapped);
          } else if (seg.length === 1) {
            combinedDecoded[outputLineIdx].push([seg[0]]);
          }
        }
      }
    }

    sourceMap = {
      version: 3,
      sources: allSources,
      sourcesContent: allSourcesContent,
      names: allNames,
      mappings: encodeMappings(combinedDecoded),
    };
  }

  return { code, map: positions, sourceMap };
};
