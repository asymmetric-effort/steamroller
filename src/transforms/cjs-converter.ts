/**
 * @module transforms/cjs-converter
 * @description Converts CommonJS require() / module.exports patterns to
 * ES module import/export syntax. Emits a warning for every converted package
 * so the conversion is never silent.
 */

/**
 * Result of CJS-to-ESM conversion.
 */
export interface CjsConversionResult {
  /** The converted ES module source code. */
  readonly code: string;
  /** Warning messages for each converted pattern. */
  readonly warnings: ReadonlyArray<string>;
  /** Whether any conversion was performed. */
  readonly converted: boolean;
}

/** Matches require('...') or require("...") calls. */
const REQUIRE_RE =
  /(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*(['"])([^'"]+)\2\s*\)/g;

/** Matches require('...').default or require("...").default */
const REQUIRE_DEFAULT_RE =
  /(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*(['"])([^'"]+)\2\s*\)\.default/g;

/** Matches destructured require: const { a, b } = require('...') */
const REQUIRE_DESTRUCTURE_RE =
  /(?:const|let|var)\s+\{([^}]+)\}\s*=\s*require\(\s*(['"])([^'"]+)\2\s*\)/g;

/** Matches module.exports = ... */
const MODULE_EXPORTS_RE = /module\.exports\s*=\s*/g;

/** Matches exports.foo = ... */
const EXPORTS_NAMED_RE = /exports\.(\w+)\s*=\s*/g;

/**
 * Check if source code contains CommonJS patterns.
 */
export const hasCjsPatterns = (source: string): boolean => {
  return (
    /\brequire\s*\(/.test(source) ||
    /\bmodule\.exports\b/.test(source) ||
    /\bexports\.\w+\s*=/.test(source)
  );
};

/**
 * Convert CommonJS source code to ES module syntax.
 * Returns the converted code and any warnings generated.
 *
 * @param source - The CommonJS source code.
 * @param id - The module ID (for warning messages).
 * @returns The conversion result.
 */
export const convertCjsToEsm = (
  source: string,
  id: string,
): CjsConversionResult => {
  if (!hasCjsPatterns(source)) {
    return { code: source, warnings: [], converted: false };
  }

  const warnings: string[] = [];
  let result = source;

  // Convert destructured require: const { a, b } = require('mod')
  // → import { a, b } from 'mod';
  result = result.replace(
    REQUIRE_DESTRUCTURE_RE,
    (_match, bindings: string, _q: string, specifier: string) => {
      const names = bindings
        .split(",")
        .map((n: string) => n.trim())
        .filter((n: string) => n.length > 0);
      warnings.push(
        `[CJS conversion] "${id}": converted destructured require("${specifier}") to ES import`,
      );
      return `import { ${names.join(", ")} } from '${specifier}';\nconst __sr_cjs_placeholder =`;
    },
  );

  // Convert require('...').default → import name from '...'
  result = result.replace(
    REQUIRE_DEFAULT_RE,
    (_match, name: string, _q: string, specifier: string) => {
      warnings.push(
        `[CJS conversion] "${id}": converted require("${specifier}").default to ES import`,
      );
      return `import ${name} from '${specifier}';\nconst __sr_cjs_placeholder =`;
    },
  );

  // Convert const x = require('...') → import x from '...'
  result = result.replace(
    REQUIRE_RE,
    (_match, name: string, _q: string, specifier: string) => {
      warnings.push(
        `[CJS conversion] "${id}": converted require("${specifier}") to ES import`,
      );
      return `import ${name} from '${specifier}';\nconst __sr_cjs_placeholder =`;
    },
  );

  // Convert module.exports = X → export default X
  result = result.replace(MODULE_EXPORTS_RE, () => {
    warnings.push(
      `[CJS conversion] "${id}": converted module.exports to export default`,
    );
    return "export default ";
  });

  // Convert exports.foo = X → export const foo = X
  // But only for simple assignments, not compound expressions
  result = result.replace(EXPORTS_NAMED_RE, (_match, name: string) => {
    warnings.push(
      `[CJS conversion] "${id}": converted exports.${name} to named export`,
    );
    return `export const ${name} = `;
  });

  // Clean up placeholder assignments from require conversions
  result = result.replace(/const __sr_cjs_placeholder =\s*[^;\n]*;?\n?/g, "");

  return {
    code: result,
    warnings,
    converted: warnings.length > 0,
  };
};
