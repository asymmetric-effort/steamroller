/**
 * @module minify/code-fold
 * @description Code folding pass. Identifies repeated statement sequences
 * or expression patterns in the AST and extracts them into shared helper
 * functions to reduce output size.
 *
 * The pass only extracts when the resulting output (helper + call sites)
 * is smaller than the original repeated code after compression. Extracted
 * helpers receive mangled names and are placed at module scope.
 *
 * Parameters that vary between occurrences (different literal values in
 * structurally identical code) are passed as arguments to the helper.
 *
 * This pass is idempotent: running it twice produces the same output.
 */

import type {
  Program,
  Statement,
  Expression,
  BlockStatement,
  FunctionDeclaration,
  ModuleDeclaration,
  BaseNode,
  Identifier,
  Literal,
} from "../ast/types.js";

// ============================================================
// AST fingerprinting
// ============================================================

/**
 * Fingerprint an AST node by its structure, ignoring literal values
 * and identifier names (which may vary between occurrences).
 */
const fingerprint = (node: unknown): string => {
  if (node === null || node === undefined) return "null";
  if (typeof node !== "object") return String(typeof node);

  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return "?";

  if (n.type === "Literal") {
    return `Literal(${typeof n.value})`;
  }

  if (n.type === "Identifier") {
    return "Ident";
  }

  const parts: string[] = [n.type as string];
  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    if (key === "type") continue;
    const value = n[key];
    if (Array.isArray(value)) {
      parts.push(`${key}:[${value.map(fingerprint).join(",")}]`);
    } else if (value && typeof value === "object") {
      parts.push(`${key}:${fingerprint(value)}`);
    } else if (typeof value === "boolean" || typeof value === "string") {
      parts.push(`${key}=${String(value)}`);
    }
  }
  return parts.join("|");
};

const fingerprintBody = (body: ReadonlyArray<Statement>): string => {
  return body.map(fingerprint).join(";\n");
};

// ============================================================
// Literal value collection (for parameterization)
// ============================================================

/**
 * Collect all literal values from a node tree in depth-first order.
 * Returns an array of {value, raw} pairs representing each literal
 * encountered during traversal.
 */
const collectLiterals = (
  body: ReadonlyArray<Statement>,
): Array<{ value: unknown; raw: string | undefined }> => {
  const literals: Array<{ value: unknown; raw: string | undefined }> = [];
  for (const stmt of body) {
    collectLiteralsFromNode(stmt, literals);
  }
  return literals;
};

const collectLiteralsFromNode = (
  node: unknown,
  out: Array<{ value: unknown; raw: string | undefined }>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (n.type === "Literal") {
    out.push({ value: n.value, raw: n.raw as string | undefined });
    return;
  }

  for (const key of Object.keys(n)) {
    if (
      key === "start" ||
      key === "end" ||
      key === "loc" ||
      key === "raw" ||
      key === "type"
    )
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        collectLiteralsFromNode(item, out);
      }
    } else if (value && typeof value === "object") {
      collectLiteralsFromNode(value, out);
    }
  }
};

/**
 * Find which literal positions differ between occurrences.
 * Returns an array of indices where values differ.
 */
const findVaryingPositions = (
  allLiterals: ReadonlyArray<
    ReadonlyArray<{ value: unknown; raw: string | undefined }>
  >,
): ReadonlyArray<number> => {
  if (allLiterals.length < 2) return [];
  const reference = allLiterals[0];
  const varying: number[] = [];

  for (let i = 0; i < reference.length; i++) {
    let differs = false;
    for (let j = 1; j < allLiterals.length; j++) {
      if (
        i >= allLiterals[j].length ||
        allLiterals[j][i].value !== reference[i].value
      ) {
        differs = true;
        break;
      }
    }
    if (differs) varying.push(i);
  }

  return varying;
};

/**
 * Replace literals at specific positions in a body with parameter references.
 * Returns a new body with Identifier nodes replacing the varying literals.
 */
const replaceVaryingLiterals = (
  body: ReadonlyArray<Statement>,
  varyingPositions: ReadonlyArray<number>,
  paramNames: ReadonlyArray<string>,
): ReadonlyArray<Statement> => {
  const positionSet = new Set(varyingPositions);
  let literalIndex = 0;

  const replaceInNode = (node: unknown): unknown => {
    if (node === null || node === undefined || typeof node !== "object")
      return node;
    const n = node as Record<string, unknown>;
    if (typeof n.type !== "string") return node;

    if (n.type === "Literal") {
      const currentIndex = literalIndex++;
      if (positionSet.has(currentIndex)) {
        const paramIdx = varyingPositions.indexOf(currentIndex);
        return Object.freeze({
          type: "Identifier" as const,
          name: paramNames[paramIdx],
          start: 0,
          end: 0,
        });
      }
      return node;
    }

    let changed = false;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(n)) {
      if (
        key === "start" ||
        key === "end" ||
        key === "loc" ||
        key === "raw" ||
        key === "type"
      ) {
        result[key] = n[key];
        continue;
      }
      const value = n[key];
      if (Array.isArray(value)) {
        const newArr = value.map((item) => {
          if (
            item &&
            typeof item === "object" &&
            typeof (item as Record<string, unknown>).type === "string"
          ) {
            const replaced = replaceInNode(item);
            if (replaced !== item) changed = true;
            return replaced;
          }
          return item;
        });
        result[key] = newArr;
      } else if (
        value &&
        typeof value === "object" &&
        typeof (value as Record<string, unknown>).type === "string"
      ) {
        const replaced = replaceInNode(value);
        if (replaced !== value) changed = true;
        result[key] = replaced;
      } else {
        result[key] = value;
      }
    }

    return changed ? Object.freeze(result) : node;
  };

  return body.map((stmt) => replaceInNode(stmt) as Statement);
};

// ============================================================
// Size estimation
// ============================================================

const estimateSize = (node: BaseNode): number =>
  Math.max(0, node.end - node.start);

const estimateBodySize = (body: ReadonlyArray<Statement>): number => {
  let size = 0;
  for (const stmt of body) size += estimateSize(stmt);
  return size;
};

const MIN_BODY_SIZE = 40;
const MIN_OCCURRENCES = 2;

const wouldReduceSize = (
  bodySize: number,
  occurrences: number,
  paramCount: number,
): boolean => {
  const helperOverhead = 20 + bodySize + paramCount * 3; // function def + params
  const callSiteSize = 10 + paramCount * 5; // fn(args)
  const extractedTotal = helperOverhead + callSiteSize * occurrences;
  const repeatedTotal = bodySize * occurrences;
  return extractedTotal < repeatedTotal;
};

// ============================================================
// Function body collection
// ============================================================

interface FunctionBodyInfo {
  readonly body: ReadonlyArray<Statement>;
  readonly fingerprint: string;
  readonly size: number;
  readonly parentNode: unknown;
  readonly bodyKey: string;
}

const collectFunctionBodies = (program: Program): Array<FunctionBodyInfo> => {
  const bodies: Array<FunctionBodyInfo> = [];
  walkForBodies(program, bodies);
  return bodies;
};

const walkForBodies = (
  node: unknown,
  bodies: Array<FunctionBodyInfo>,
): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return;

  if (
    n.type === "FunctionDeclaration" ||
    n.type === "FunctionExpression" ||
    n.type === "ArrowFunctionExpression"
  ) {
    const bodyNode = n.body as Record<string, unknown> | undefined;
    if (bodyNode && bodyNode.type === "BlockStatement") {
      const stmts = bodyNode.body as ReadonlyArray<Statement>;
      if (stmts.length > 0) {
        bodies.push({
          body: stmts,
          fingerprint: fingerprintBody(stmts),
          size: estimateBodySize(stmts),
          parentNode: n,
          bodyKey: "body",
        });
      }
    }
  }

  for (const key of Object.keys(n)) {
    if (key === "start" || key === "end" || key === "loc" || key === "raw")
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).type === "string"
        ) {
          walkForBodies(item, bodies);
        }
      }
    } else if (
      value &&
      typeof value === "object" &&
      typeof (value as Record<string, unknown>).type === "string"
    ) {
      walkForBodies(value, bodies);
    }
  }
};

// ============================================================
// Helper function generation
// ============================================================

let helperCounter = 0;

const resetHelperCounter = (): void => {
  helperCounter = 0;
};

const nextHelperName = (): string => `__cf${helperCounter++}`;

const hasUnsafeReferences = (node: unknown): boolean => {
  if (node === null || node === undefined || typeof node !== "object")
    return false;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return false;

  if (n.type === "ThisExpression") return true;
  if (n.type === "Identifier" && n.name === "arguments") return true;
  if (n.type === "Super") return true;
  if (n.type === "Identifier" && n.name === "eval") return true;

  if (
    n.type === "FunctionDeclaration" ||
    n.type === "FunctionExpression" ||
    n.type === "ArrowFunctionExpression"
  ) {
    return false;
  }

  for (const key of Object.keys(n)) {
    if (
      key === "start" ||
      key === "end" ||
      key === "loc" ||
      key === "raw" ||
      key === "type"
    )
      continue;
    const value = n[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (hasUnsafeReferences(item)) return true;
      }
    } else if (value && typeof value === "object") {
      if (hasUnsafeReferences(value)) return true;
    }
  }
  return false;
};

// ============================================================
// Extraction info (with parameterization)
// ============================================================

interface ExtractionGroup {
  readonly fingerprint: string;
  readonly occurrences: Array<FunctionBodyInfo>;
  readonly helperName: string;
  readonly varyingPositions: ReadonlyArray<number>;
  readonly paramNames: ReadonlyArray<string>;
}

// ============================================================
// Main code folding pass
// ============================================================

export const foldCode = (program: Program): Program => {
  resetHelperCounter();

  const allBodies = collectFunctionBodies(program);

  // Group by fingerprint
  const groups = new Map<string, Array<FunctionBodyInfo>>();
  for (const info of allBodies) {
    if (info.size < MIN_BODY_SIZE) continue;
    let unsafe = false;
    for (const stmt of info.body) {
      if (hasUnsafeReferences(stmt)) {
        unsafe = true;
        break;
      }
    }
    if (unsafe) continue;
    const existing = groups.get(info.fingerprint);
    if (existing) existing.push(info);
    else groups.set(info.fingerprint, [info]);
  }

  // Analyze each group for parameterization and size benefit
  const extractable: Array<ExtractionGroup> = [];
  for (const [fp, group] of groups) {
    if (group.length < MIN_OCCURRENCES) continue;

    // Collect literals from each occurrence
    const allLiterals = group.map((occ) => collectLiterals(occ.body));

    // Find positions where literals differ
    const varyingPositions = findVaryingPositions(allLiterals);
    const paramCount = varyingPositions.length;

    const bodySize = group[0].size;
    if (!wouldReduceSize(bodySize, group.length, paramCount)) continue;

    // Generate parameter names
    const paramNames: string[] = [];
    for (let i = 0; i < paramCount; i++) {
      paramNames.push(`_p${i}`);
    }

    extractable.push({
      fingerprint: fp,
      occurrences: group,
      helperName: nextHelperName(),
      varyingPositions,
      paramNames,
    });
  }

  if (extractable.length === 0) return program;

  // Build replacement map: body reference → { helperName, occurrence index in group }
  const bodyReplacements = new Map<
    ReadonlyArray<Statement>,
    { helperName: string; group: ExtractionGroup; occIndex: number }
  >();
  for (const group of extractable) {
    for (let i = 0; i < group.occurrences.length; i++) {
      bodyReplacements.set(group.occurrences[i].body, {
        helperName: group.helperName,
        group,
        occIndex: i,
      });
    }
  }

  // Generate helper functions
  const helpers: Array<Statement> = [];
  for (const group of extractable) {
    const representative = group.occurrences[0];

    // Build parameter list
    const params: Identifier[] = group.paramNames.map((name) =>
      Object.freeze({ type: "Identifier" as const, name, start: 0, end: 0 }),
    );

    // Replace varying literals in the body with parameter references
    let helperBody: ReadonlyArray<Statement>;
    if (group.varyingPositions.length > 0) {
      helperBody = replaceVaryingLiterals(
        representative.body,
        group.varyingPositions,
        group.paramNames,
      );
    } else {
      helperBody = representative.body;
    }

    const helperFn: FunctionDeclaration = Object.freeze({
      type: "FunctionDeclaration" as const,
      id: Object.freeze({
        type: "Identifier" as const,
        name: group.helperName,
        start: 0,
        end: 0,
      }),
      params: Object.freeze(params),
      body: Object.freeze({
        type: "BlockStatement" as const,
        body: Object.freeze(helperBody),
        start: 0,
        end: 0,
      }),
      generator: false,
      async: false,
      start: 0,
      end: 0,
    });
    helpers.push(helperFn);
  }

  // Rewrite the AST
  const rewritten = rewriteAST(program, bodyReplacements, extractable);

  const newBody: Array<Statement | ModuleDeclaration> = [
    ...helpers,
    ...rewritten.body,
  ];
  return Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });
};

// ============================================================
// AST rewriting
// ============================================================

const rewriteAST = (
  program: Program,
  replacements: ReadonlyMap<
    ReadonlyArray<Statement>,
    { helperName: string; group: ExtractionGroup; occIndex: number }
  >,
  extractable: ReadonlyArray<ExtractionGroup>,
): Program => {
  const newBody = program.body.map((stmt) =>
    rewriteNode(stmt, replacements, extractable),
  ) as Array<Statement | ModuleDeclaration>;
  return Object.freeze({
    type: "Program" as const,
    body: Object.freeze(newBody),
    sourceType: program.sourceType,
    start: program.start,
    end: program.end,
  });
};

const rewriteNode = (
  node: unknown,
  replacements: ReadonlyMap<
    ReadonlyArray<Statement>,
    { helperName: string; group: ExtractionGroup; occIndex: number }
  >,
  extractable: ReadonlyArray<ExtractionGroup>,
): unknown => {
  if (node === null || node === undefined || typeof node !== "object")
    return node;
  const n = node as Record<string, unknown>;
  if (typeof n.type !== "string") return node;

  if (
    n.type === "FunctionDeclaration" ||
    n.type === "FunctionExpression" ||
    n.type === "ArrowFunctionExpression"
  ) {
    const bodyNode = n.body as Record<string, unknown> | undefined;
    if (bodyNode && bodyNode.type === "BlockStatement") {
      const stmts = bodyNode.body as ReadonlyArray<Statement>;
      const replacement = replacements.get(stmts);
      if (replacement) {
        // Build arguments: for varying positions, use this occurrence's literal values
        const args: Expression[] = [];
        if (replacement.group.varyingPositions.length > 0) {
          const literals = collectLiterals(stmts);
          for (const pos of replacement.group.varyingPositions) {
            if (pos < literals.length) {
              const lit = literals[pos];
              args.push(
                Object.freeze({
                  type: "Literal" as const,
                  value: lit.value as string | number | boolean | null,
                  raw: lit.raw ?? String(lit.value),
                  start: 0,
                  end: 0,
                }) as unknown as Expression,
              );
            }
          }
        }

        const callExpr: Expression = Object.freeze({
          type: "CallExpression" as const,
          callee: Object.freeze({
            type: "Identifier" as const,
            name: replacement.helperName,
            start: 0,
            end: 0,
          }),
          arguments: Object.freeze(args),
          optional: false,
          start: 0,
          end: 0,
        }) as unknown as Expression;

        const returnStmt: Statement = Object.freeze({
          type: "ReturnStatement" as const,
          argument: callExpr,
          start: 0,
          end: 0,
        });

        const newBody: BlockStatement = Object.freeze({
          type: "BlockStatement" as const,
          body: Object.freeze([returnStmt]),
          start: 0,
          end: 0,
        });

        return Object.freeze({ ...n, body: newBody });
      }
    }
  }

  // Recurse into children
  let changed = false;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(n)) {
    const value = n[key];
    if (Array.isArray(value)) {
      const newArr = value.map((item) => {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).type === "string"
        ) {
          const rewritten = rewriteNode(item, replacements, extractable);
          if (rewritten !== item) changed = true;
          return rewritten;
        }
        return item;
      });
      result[key] = changed ? Object.freeze(newArr) : value;
    } else if (
      value &&
      typeof value === "object" &&
      typeof (value as Record<string, unknown>).type === "string"
    ) {
      const rewritten = rewriteNode(value, replacements, extractable);
      if (rewritten !== value) changed = true;
      result[key] = rewritten;
    } else {
      result[key] = value;
    }
  }
  return changed ? Object.freeze(result) : node;
};
