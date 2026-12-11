/**
 * @module transforms/inject
 * @description Generated-code injection framework. Splices generated AST
 * modules into a program so they pass through tree-shaking, constant folding,
 * name mangling, and compression identically to application code.
 *
 * Generated modules are always represented as AST nodes, never as raw source
 * text strings. No runtime text concatenation or eval-style code generation
 * is used anywhere in the injection path.
 */

import type {
  Program,
  Statement,
  ModuleDeclaration,
  BaseNode,
} from "../ast/types.js";

/**
 * A generated module to inject into the program.
 * Contains AST statements that will be spliced into the program body.
 */
export interface GeneratedModule {
  /** Unique identifier for this generated module (used in error messages). */
  readonly id: string;
  /** The AST statements to inject. Must be valid ESTree Statement or ModuleDeclaration nodes. */
  readonly body: ReadonlyArray<Statement | ModuleDeclaration>;
}

/**
 * Validate that a node has the minimum required AST structure.
 * Checks for `type` (string) and `start`/`end` (numbers).
 */
const isValidASTNode = (node: unknown): node is BaseNode => {
  if (node === null || node === undefined || typeof node !== "object") {
    return false;
  }
  const n = node as Record<string, unknown>;
  return (
    typeof n.type === "string" &&
    typeof n.start === "number" &&
    typeof n.end === "number"
  );
};

/**
 * Validate that a generated module has valid AST structure.
 * Throws a descriptive error if any node is malformed.
 */
const validateGeneratedModule = (mod: GeneratedModule): void => {
  if (!mod.id || typeof mod.id !== "string") {
    throw new Error(
      "Generated module must have a non-empty string `id` field.",
    );
  }
  if (!Array.isArray(mod.body)) {
    throw new Error(
      `Generated module "${mod.id}": body must be an array of AST statements.`,
    );
  }
  for (let i = 0; i < mod.body.length; i++) {
    const node = mod.body[i];
    if (!isValidASTNode(node)) {
      throw new Error(
        `Generated module "${mod.id}": statement at index ${i} is not a valid AST node. ` +
          `Expected an object with "type" (string), "start" (number), and "end" (number) fields.`,
      );
    }
  }
};

/**
 * Check if two modules have colliding top-level binding names.
 * Returns the first collision found, or null if no collision.
 */
const findNameCollision = (
  existingNames: ReadonlySet<string>,
  mod: GeneratedModule,
): string | null => {
  for (const stmt of mod.body) {
    const name = extractDeclaredName(stmt);
    if (name !== null && existingNames.has(name)) {
      return name;
    }
  }
  return null;
};

/**
 * Extract the declared name from a statement, if it declares a top-level binding.
 */
const extractDeclaredName = (
  stmt: Statement | ModuleDeclaration,
): string | null => {
  if (stmt.type === "VariableDeclaration") {
    const first = stmt.declarations[0];
    if (first && first.id.type === "Identifier") {
      return first.id.name;
    }
  }
  if (stmt.type === "FunctionDeclaration" && stmt.id) {
    return stmt.id.name;
  }
  if (stmt.type === "ClassDeclaration" && stmt.id) {
    return stmt.id.name;
  }
  return null;
};

/**
 * Collect all top-level declared names from a program body.
 */
const collectDeclaredNames = (
  body: ReadonlyArray<Statement | ModuleDeclaration>,
): Set<string> => {
  const names = new Set<string>();
  for (const stmt of body) {
    const name = extractDeclaredName(stmt);
    if (name !== null) {
      names.add(name);
    }
    // Also check exports
    if (stmt.type === "ExportNamedDeclaration" && stmt.declaration) {
      const declName = extractDeclaredName(
        stmt.declaration as unknown as Statement,
      );
      if (declName !== null) {
        names.add(declName);
      }
    }
  }
  return names;
};

/**
 * Inject generated AST modules into a program.
 *
 * Generated modules are spliced into the program body before existing
 * application code (at the top of the module), so their bindings are
 * available to application code that references them.
 *
 * After injection, the program should pass through tree-shaking, constant
 * folding, name mangling, and compression — injected code that is unused
 * will be eliminated by tree-shaking and DCE, and injected code that is
 * used will appear in the final output with mangled names.
 *
 * @param program - The program AST to inject into.
 * @param modules - The generated modules to inject.
 * @returns A new Program AST with the injected modules spliced in.
 * @throws {Error} If a generated module has invalid AST structure or a name collision.
 */
export const injectModules = (
  program: Program,
  modules: ReadonlyArray<GeneratedModule>,
): Program => {
  // No-op for empty modules array
  if (modules.length === 0) {
    return program;
  }

  // Validate all modules
  for (const mod of modules) {
    validateGeneratedModule(mod);
  }

  // Check for name collisions
  const existingNames = collectDeclaredNames(program.body);
  for (const mod of modules) {
    const collision = findNameCollision(existingNames, mod);
    if (collision !== null) {
      throw new Error(
        `Generated module "${mod.id}" declares binding "${collision}" which ` +
          `collides with an existing binding in the program. Use a unique name ` +
          `to avoid conflicts.`,
      );
    }
    // Add this module's names so subsequent modules also check against them
    for (const stmt of mod.body) {
      const name = extractDeclaredName(stmt);
      if (name !== null) {
        existingNames.add(name);
      }
    }
  }

  // Collect all injected statements
  const injectedStatements: Array<Statement | ModuleDeclaration> = [];
  for (const mod of modules) {
    for (const stmt of mod.body) {
      injectedStatements.push(stmt);
    }
  }

  // Splice injected code at the top of the program body, before app code.
  // This ensures injected bindings are available to app code that references them.
  const newBody: ReadonlyArray<Statement | ModuleDeclaration> = Object.freeze([
    ...injectedStatements,
    ...program.body,
  ]);

  return Object.freeze({
    type: "Program" as const,
    body: newBody,
    sourceType: program.sourceType,
    start: program.start,
    end: Math.max(
      program.end,
      injectedStatements.length > 0
        ? (injectedStatements[injectedStatements.length - 1] as BaseNode).end
        : program.end,
    ),
  });
};
