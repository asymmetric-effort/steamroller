/**
 * @module type-checker
 * @description Type checker for the whole-program AST. Walks all modules
 * to detect type errors before any optimization pass runs.
 *
 * This is Steamroller's built-in type checker — it runs on the parsed AST
 * to verify type correctness without depending on tsc. It uses AST-based
 * analysis where the parser preserves type information, and falls back to
 * source-text analysis for constructs not yet represented in the AST:
 *
 * - AST-based: Detection of explicit `any` type annotations via TSKeywordType nodes
 * - Source-text: Detection of type assertions (`as T`) — parser doesn't yet produce TSAsExpression
 * - Source-text: Detection of non-null assertions (`!`) — parser doesn't yet produce TSNonNullExpression
 * - Source-text: Detection of `@ts-ignore` / `@ts-expect-error` comments
 */

import { getConditionSeverity } from "./condition-table.js";
import type { ConditionSeverity } from "./condition-table.js";
import { generateCodeFrame } from "../utils/errors.js";

/** Source location for a diagnostic. */
export interface TypeCheckLoc {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

/** A single type-check diagnostic (error or warning). */
export interface TypeCheckDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly loc: TypeCheckLoc;
  readonly severity: ConditionSeverity;
  readonly frame: string;
}

/** Minimal AST node interface for type checking. */
interface ASTNode {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
}

/** A module's AST with file path. */
export interface ModuleAST {
  readonly file: string;
  readonly ast: ASTNode;
  readonly code: string;
}

/**
 * Create a diagnostic with auto-generated code frame.
 */
const makeDiagnostic = (
  code: string,
  message: string,
  loc: TypeCheckLoc,
  severity: ConditionSeverity,
  sourceCode: string,
): TypeCheckDiagnostic => ({
  code,
  message,
  loc,
  severity,
  frame: generateCodeFrame(sourceCode, loc.line, loc.column),
});

/**
 * Calculate line and column from a byte offset in source code.
 */
const offsetToLoc = (
  code: string,
  offset: number,
  file: string,
): TypeCheckLoc => {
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
  return { file, line, column };
};

/**
 * Walk an AST node tree, calling the visitor for each node.
 */
const walkAST = (node: ASTNode, visitor: (node: ASTNode) => void): void => {
  visitor(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as Record<string, unknown>;
      if (typeof child.type === "string" && typeof child.start === "number") {
        walkAST(child as ASTNode, visitor);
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
          walkAST(item as ASTNode, visitor);
        }
      }
    }
  }
};

// ============================================================
// AST-based detection
// ============================================================

/**
 * Detect explicit `any` type annotations by walking the AST.
 *
 * Finds TSKeywordType nodes with keyword "any" — these appear inside
 * TSTypeAnnotation nodes on variable declarations, function parameters,
 * return types, and class members.
 */
const findAnyAnnotationsAST = (
  ast: ASTNode,
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];

  walkAST(ast, (node: ASTNode) => {
    if (node.type === "TSKeywordType" && node.keyword === "any") {
      const loc = offsetToLoc(code, node.start, file);
      diagnostics.push(
        makeDiagnostic(
          "STRICT_ANY",
          "Explicit `any` type annotation makes the value's type unreliable for optimization.",
          loc,
          getConditionSeverity("STRICT_ANY", strict),
          code,
        ),
      );
    }
  });

  return diagnostics;
};

// ============================================================
// Source-text detection (for constructs not yet in the AST)
// ============================================================

/**
 * Detect `@ts-ignore` and `@ts-expect-error` comments in source code.
 * Comments are not represented as AST nodes, so source-text analysis is required.
 */
const findTsIgnoreComments = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  const pattern = /@ts-ignore|@ts-expect-error/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push(
      makeDiagnostic(
        "STRICT_TS_IGNORE",
        `${match[0]} suppresses a diagnostic that may indicate a real problem.`,
        loc,
        getConditionSeverity("STRICT_TS_IGNORE", strict),
        code,
      ),
    );
  }

  return diagnostics;
};

/**
 * Detect `as any` expressions in source code.
 * The parser does not yet produce TSAsExpression nodes, so this catches
 * `as any` casts that the AST-based any detection would miss.
 */
const findAsAnyCasts = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  const pattern = /\bas\s+any\b/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push(
      makeDiagnostic(
        "STRICT_ANY",
        "Explicit `any` type annotation makes the value's type unreliable for optimization.",
        loc,
        getConditionSeverity("STRICT_ANY", strict),
        code,
      ),
    );
  }

  return diagnostics;
};

/**
 * Detect type assertions (`as Type`) in source code.
 * The parser does not yet produce TSAsExpression nodes, so source-text
 * analysis is required. Does not flag `as any` (covered separately)
 * or `as const`.
 */
const findTypeAssertions = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  const pattern = /\bas\s+(?!any\b|const\b)([A-Z]\w*)\b/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push(
      makeDiagnostic(
        "STRICT_CAST",
        "Type assertion (`as T`) bypasses the type system and may be unsound.",
        loc,
        getConditionSeverity("STRICT_CAST", strict),
        code,
      ),
    );
  }

  return diagnostics;
};

/**
 * Detect non-null assertion operator (`!`) in source code.
 * The parser does not yet produce TSNonNullExpression nodes, so source-text
 * analysis is required. Matches `expr!.prop` and `expr!` at statement
 * boundaries. Does not flag `!expr` (logical NOT) or `!==`.
 */
const findNonNullAssertions = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  const pattern = /(?:\w|\))\!(?=\.|;|\)|\,|\s)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index + 1, file); // +1 to point at the !
    diagnostics.push(
      makeDiagnostic(
        "STRICT_NON_NULL_ASSERTION",
        "Non-null assertion (`!`) bypasses null/undefined checks without proof.",
        loc,
        getConditionSeverity("STRICT_NON_NULL_ASSERTION", strict),
        code,
      ),
    );
  }

  return diagnostics;
};

/**
 * Basic heuristic to check if an offset is inside a string literal
 * or comment. Used by source-text detection functions.
 */
const isInsideStringOrComment = (code: string, offset: number): boolean => {
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < offset && i < code.length; i++) {
    const ch = code[i];
    const next = i + 1 < code.length ? code[i + 1] : "";

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingleQuote) {
      if (ch === "'" && code[i - 1] !== "\\") inSingleQuote = false;
      continue;
    }
    if (inDoubleQuote) {
      if (ch === '"' && code[i - 1] !== "\\") inDoubleQuote = false;
      continue;
    }
    if (inTemplate) {
      if (ch === "`" && code[i - 1] !== "\\") inTemplate = false;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
    } else if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
    } else if (ch === "'") {
      inSingleQuote = true;
    } else if (ch === '"') {
      inDoubleQuote = true;
    } else if (ch === "`") {
      inTemplate = true;
    }
  }

  return (
    inSingleQuote ||
    inDoubleQuote ||
    inTemplate ||
    inLineComment ||
    inBlockComment
  );
};

/**
 * Check whether the AST contains TypeScript type annotation nodes,
 * indicating it was parsed with typescript: true and preserves types.
 */
const hasTypeAnnotations = (ast: ASTNode): boolean => {
  let found = false;
  walkAST(ast, (node: ASTNode) => {
    if (found) return;
    if (
      node.type === "TSTypeAnnotation" ||
      node.type === "TSKeywordType" ||
      node.type === "TSTypeParameterDeclaration"
    ) {
      found = true;
    }
  });
  return found;
};

/**
 * Run the type checker over a set of module ASTs.
 *
 * Uses AST-based analysis for `any` detection when the AST contains
 * preserved type annotations. Falls back to source-text analysis for
 * type assertions and non-null assertions (which the parser doesn't
 * yet produce as AST nodes), and for ts-ignore comments.
 *
 * @param modules - The modules to check.
 * @param strict - Whether strict types mode is enabled.
 * @returns Array of diagnostics (warnings or errors depending on mode).
 */
/**
 * Collect exported binding names that have type issues in a module.
 * Walks the AST looking for ExportNamedDeclaration nodes whose declarations
 * contain unsound type annotations (any, casts).
 */
const collectUnsoundExports = (
  ast: ASTNode,
  code: string,
): ReadonlySet<string> => {
  const unsound = new Set<string>();

  // Check if a subtree contains any `any` annotations
  const hasAny = (node: ASTNode): boolean => {
    let found = false;
    walkAST(node, (n: ASTNode) => {
      if (found) return;
      if (n.type === "TSKeywordType" && n.keyword === "any") {
        found = true;
      }
    });
    return found;
  };

  // Also check source text for `as any` in a range
  const hasAsAnyInRange = (start: number, end: number): boolean => {
    const slice = code.slice(start, end);
    return /\bas\s+any\b/.test(slice);
  };

  walkAST(ast, (node: ASTNode) => {
    if (node.type === "ExportNamedDeclaration") {
      const decl = node.declaration as ASTNode | null;
      if (decl && decl.type === "VariableDeclaration") {
        const declarations = decl.declarations as ReadonlyArray<ASTNode>;
        for (const d of declarations) {
          if (
            (d.typeAnnotation && hasAny(d.typeAnnotation as ASTNode)) ||
            hasAsAnyInRange(d.start, d.end)
          ) {
            const id = d.id as ASTNode | null;
            if (id && id.type === "Identifier") {
              unsound.add(id.name as string);
            }
          }
        }
      }
      if (decl && decl.type === "FunctionDeclaration") {
        if (
          (decl.returnType && hasAny(decl.returnType as ASTNode)) ||
          hasAsAnyInRange(decl.start, decl.end)
        ) {
          const id = decl.id as ASTNode | null;
          if (id && id.type === "Identifier") {
            unsound.add(id.name as string);
          }
        }
      }
    }
  });

  return unsound;
};

/**
 * Extract the source module specifier from an ImportDeclaration node.
 */
const getImportSource = (node: ASTNode): string | null => {
  const source = node.source as ASTNode | null;
  if (source && source.type === "Literal" && typeof source.value === "string") {
    return source.value;
  }
  return null;
};

/**
 * Resolve a relative import specifier to a module file path.
 * Simple heuristic: match by suffix of the file path.
 */
const resolveModulePath = (
  specifier: string,
  moduleFiles: ReadonlyArray<string>,
): string | null => {
  // Strip leading ./ or ../
  const normalized = specifier.replace(/^\.\.?\//, "");
  for (const file of moduleFiles) {
    if (
      file.endsWith(normalized) ||
      file.endsWith(normalized + ".ts") ||
      file.endsWith(normalized + ".tsx")
    ) {
      return file;
    }
  }
  return null;
};

/**
 * Check imports across modules for references to unsound exports.
 * Emits STRICT_UNCHECKED diagnostics when an import brings in
 * a binding whose type is unreliable in the source module.
 */
const checkCrossModuleTypes = (
  modules: ReadonlyArray<ModuleAST>,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];

  // Build map of module file → unsound export names
  const unsoundExportsByFile = new Map<string, ReadonlySet<string>>();
  const moduleFiles: string[] = [];
  for (const mod of modules) {
    moduleFiles.push(mod.file);
    const unsoundExports = collectUnsoundExports(mod.ast, mod.code);
    if (unsoundExports.size > 0) {
      unsoundExportsByFile.set(mod.file, unsoundExports);
    }
  }

  // Check each module's imports
  for (const mod of modules) {
    walkAST(mod.ast, (node: ASTNode) => {
      if (node.type !== "ImportDeclaration") return;

      const source = getImportSource(node);
      if (!source) return;

      const resolvedFile = resolveModulePath(source, moduleFiles);
      if (!resolvedFile) return;

      const unsoundNames = unsoundExportsByFile.get(resolvedFile);
      if (!unsoundNames) return;

      const specifiers = node.specifiers as ReadonlyArray<ASTNode> | undefined;
      if (!specifiers) return;

      for (const spec of specifiers) {
        const imported =
          spec.type === "ImportSpecifier"
            ? ((spec.imported as ASTNode)?.name as string)
            : spec.type === "ImportDefaultSpecifier"
              ? "default"
              : null;

        if (imported && unsoundNames.has(imported)) {
          const local = spec.local as ASTNode | null;
          const loc = offsetToLoc(mod.code, spec.start, mod.file);
          diagnostics.push(
            makeDiagnostic(
              "STRICT_UNCHECKED",
              `Import '${imported}' from '${source}' has an unsound type in the source module.`,
              loc,
              getConditionSeverity("STRICT_UNCHECKED", strict),
              mod.code,
            ),
          );
        }
      }
    });
  }

  return diagnostics;
};

export const typeCheck = (
  modules: ReadonlyArray<ModuleAST>,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];

  for (const mod of modules) {
    // Source-text: @ts-ignore / @ts-expect-error (always source-text)
    diagnostics.push(...findTsIgnoreComments(mod.code, mod.file, strict));

    // AST-based: `any` annotations via TSKeywordType nodes
    const astHasTypes = hasTypeAnnotations(mod.ast);
    if (astHasTypes) {
      diagnostics.push(
        ...findAnyAnnotationsAST(mod.ast, mod.code, mod.file, strict),
      );
      // Also catch `as any` which the parser strips (not in the AST)
      diagnostics.push(...findAsAnyCasts(mod.code, mod.file, strict));
    } else {
      // Fallback: source-text analysis for `any` when AST lacks type nodes
      diagnostics.push(
        ...findAnyAnnotationsSourceText(mod.code, mod.file, strict),
      );
    }

    // Source-text: type assertions (parser doesn't produce TSAsExpression)
    diagnostics.push(...findTypeAssertions(mod.code, mod.file, strict));

    // Source-text: non-null assertions (parser doesn't produce TSNonNullExpression)
    diagnostics.push(...findNonNullAssertions(mod.code, mod.file, strict));
  }

  // Cross-module: check imports referencing unsound exports
  if (modules.length > 1) {
    diagnostics.push(...checkCrossModuleTypes(modules, strict));
  }

  return diagnostics;
};

/**
 * Fallback: detect explicit `any` type annotations via source-text regex.
 * Used when the AST doesn't contain type annotation nodes (e.g., when
 * parsed without typescript: true).
 */
const findAnyAnnotationsSourceText = (
  code: string,
  file: string,
  strict: boolean,
): ReadonlyArray<TypeCheckDiagnostic> => {
  const diagnostics: Array<TypeCheckDiagnostic> = [];
  const pattern = /(?::\s*any\b|as\s+any\b|<any>)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(code)) !== null) {
    if (isInsideStringOrComment(code, match.index)) continue;
    const loc = offsetToLoc(code, match.index, file);
    diagnostics.push(
      makeDiagnostic(
        "STRICT_ANY",
        "Explicit `any` type annotation makes the value's type unreliable for optimization.",
        loc,
        getConditionSeverity("STRICT_ANY", strict),
        code,
      ),
    );
  }

  return diagnostics;
};

/**
 * Check if any diagnostics are errors (severity === "error").
 */
export const hasTypeErrors = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): boolean => diagnostics.some((d) => d.severity === "error");

/**
 * Filter diagnostics to only errors.
 */
export const getTypeErrors = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): ReadonlyArray<TypeCheckDiagnostic> =>
  diagnostics.filter((d) => d.severity === "error");

/**
 * Filter diagnostics to only warnings.
 */
export const getTypeWarnings = (
  diagnostics: ReadonlyArray<TypeCheckDiagnostic>,
): ReadonlyArray<TypeCheckDiagnostic> =>
  diagnostics.filter((d) => d.severity === "warning");
