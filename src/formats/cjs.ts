/**
 * @module formats/cjs
 * @description CommonJS output format wrapper.
 * Wraps module code with module.exports for CommonJS environments.
 */

import type {
  FormatWrapper,
  FormatOptions,
  ImportBinding,
  ExportBinding,
} from "./shared.js";

/**
 * CommonJS format wrapper.
 * Rewrites ES module exports to module.exports/exports assignments.
 */
export const cjsFormat: FormatWrapper = {
  wrapChunk(code: string, options: FormatOptions): string {
    // Add "use strict" for CommonJS
    const strict = options.strict !== false ? '"use strict";\n\n' : "";

    // Rewrite export statements to CommonJS
    let result = code;

    // export default X → module.exports = X
    result = result.replace(/^export\s+default\s+/gm, "module.exports = ");

    // export { name1, name2 } → exports.name1 = name1; exports.name2 = name2;
    result = result.replace(
      /^export\s+\{([^}]+)\}\s*;?\s*$/gm,
      (_match, names: string) => {
        return names
          .split(",")
          .map((n: string) => {
            const trimmed = n.trim();
            const parts = trimmed.split(/\s+as\s+/);
            const local = parts[0].trim();
            const exported = (parts[1] ?? parts[0]).trim();
            return `exports.${exported} = ${local};`;
          })
          .join("\n");
      },
    );

    // export const/let/var name = ... → const/let/var name = ...; exports.name = name;
    result = result.replace(/^export\s+(const|let|var)\s+(\w+)/gm, "$1 $2");

    // export function name → function name + exports.name = name
    result = result.replace(/^export\s+(function|class)\s+(\w+)/gm, "$1 $2");

    // Rewrite import statements to require()
    // import { a, b } from "mod" → const { a, b } = require("mod")
    result = result.replace(
      /^import\s+\{([^}]+)\}\s+from\s+["']([^"']+)["']\s*;?$/gm,
      (_match, names: string, source: string) => {
        return `const {${names}} = require("${source}");`;
      },
    );

    // import name from "mod" → const name = require("mod")
    result = result.replace(
      /^import\s+(\w+)\s+from\s+["']([^"']+)["']\s*;?$/gm,
      'const $1 = require("$2");',
    );

    // import * as name from "mod" → const name = require("mod")
    result = result.replace(
      /^import\s+\*\s+as\s+(\w+)\s+from\s+["']([^"']+)["']\s*;?$/gm,
      'const $1 = require("$2");',
    );

    return strict + result;
  },

  getExternalImportCode(bindings: ReadonlyArray<ImportBinding>): string {
    if (bindings.length === 0) return "";
    const lines: string[] = [];
    for (const b of bindings) {
      if (b.imported === "default" || b.imported === "*") {
        lines.push(`const ${b.local} = require("${b.source}");`);
      } else {
        lines.push(
          `const { ${b.imported}${b.imported !== b.local ? `: ${b.local}` : ""} } = require("${b.source}");`,
        );
      }
    }
    return lines.join("\n") + "\n";
  },

  getExportCode(bindings: ReadonlyArray<ExportBinding>): string {
    if (bindings.length === 0) return "";
    const lines: string[] = [];
    for (const b of bindings) {
      if (b.exported === "default") {
        lines.push(`module.exports = ${b.local};`);
      } else {
        lines.push(`exports.${b.exported} = ${b.local};`);
      }
    }
    return lines.join("\n") + "\n";
  },
};
