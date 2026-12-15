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

    let result = code;

    // First: try regex-based rewriting for any remaining import/export statements
    // (These may already be stripped by renderSingleModule in the concatenation pipeline)
    result = result.replace(/^export\s+default\s+/gm, "module.exports = ");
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
    result = result.replace(/^export\s+(const|let|var)\s+(\w+)/gm, "$1 $2");
    result = result.replace(/^export\s+(function|class)\s+(\w+)/gm, "$1 $2");
    // Convert import statements to require().
    // Use var (not const) to allow duplicate declarations from multiple
    // modules importing the same external package after concatenation.
    result = result.replace(
      /^import\s+\{([^}]+)\}\s+from\s+["']([^"']+)["']\s*;?$/gm,
      (_match, names: string, source: string) => {
        return `var {${names}} = require("${source}");`;
      },
    );
    result = result.replace(
      /^import\s+(\w+)\s+from\s+["']([^"']+)["']\s*;?$/gm,
      'var $1 = require("$2");',
    );
    result = result.replace(
      /^import\s+\*\s+as\s+(\w+)\s+from\s+["']([^"']+)["']\s*;?$/gm,
      'var $1 = require("$2");',
    );

    // Second: use structured bindings from FormatOptions to generate
    // require() and exports.* statements. This is needed because the
    // concatenation pipeline strips import/export statements from the code
    // before the format wrapper runs, so regex-based rewriting finds nothing.
    const importLines: string[] = [];
    if (options.externalImports) {
      for (const imp of options.externalImports) {
        // Skip require() for bindings already declared in the bundled code
        // (the module was inlined, so the import is redundant and would
        // create a duplicate declaration error in strict mode)
        const localName = imp.local;
        const alreadyDeclared =
          result.includes(`function ${localName}(`) ||
          result.includes(`function ${localName} (`) ||
          result.includes(`const ${localName} `) ||
          result.includes(`let ${localName} `) ||
          result.includes(`var ${localName} `) ||
          result.includes(`class ${localName} `) ||
          result.includes(`class ${localName}{`);
        if (alreadyDeclared) continue;

        if (imp.imported === "default" || imp.imported === "*") {
          importLines.push(`const ${imp.local} = require("${imp.source}");`);
        } else {
          importLines.push(
            `const { ${imp.imported}${imp.imported !== imp.local ? `: ${imp.local}` : ""} } = require("${imp.source}");`,
          );
        }
      }
    }

    const exportLines: string[] = [];
    if (options.exportBindings) {
      for (const exp of options.exportBindings) {
        if (exp.exported === "default") {
          // Skip default bindings with local name "default" — the value
          // was already inlined by renderSingleModule or is an anonymous
          // expression that can't be referenced by variable name.
          // Named default exports (e.g. export default function foo) have
          // local !== "default" and are handled normally.
          if (exp.local !== "default") {
            exportLines.push(`module.exports = ${exp.local};`);
          }
        } else {
          exportLines.push(`exports.${exp.exported} = ${exp.local};`);
        }
      }
    }

    const prefix =
      importLines.length > 0 ? importLines.join("\n") + "\n\n" : "";
    const suffix =
      exportLines.length > 0 ? "\n" + exportLines.join("\n") + "\n" : "";

    return strict + prefix + result + suffix;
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
