/**
 * @module codegen/jsx-transform
 * @description Transforms JSX AST nodes into function call expressions
 * during code generation. Supports classic React.createElement, automatic
 * react-jsx runtime, and preserve mode.
 */

import type { RollupAstNode } from "../types.js";

/** JSX transform mode. */
export type JsxMode = "react" | "react-jsx" | "preserve";

/** Options for the JSX transform. */
export interface JsxTransformOptions {
  /** Which JSX runtime to target. */
  readonly mode: JsxMode;
  /** Factory function for classic mode (default: "React.createElement"). */
  readonly factory?: string;
  /** Fragment identifier (default: "React.Fragment"). */
  readonly fragment?: string;
  /** Import source for react-jsx mode (default: "react/jsx-runtime"). */
  readonly importSource?: string;
}

/** A JSX attribute node. */
export interface JsxAttribute {
  readonly type: "JSXAttribute";
  readonly name: { readonly name: string };
  readonly value: { readonly raw?: string; readonly value?: unknown } | null;
  readonly [key: string]: unknown;
}

/** A JSX spread attribute node. */
export interface JsxSpreadAttribute {
  readonly type: "JSXSpreadAttribute";
  readonly argument: { readonly name?: string; readonly raw?: string };
  readonly [key: string]: unknown;
}

/** A JSX element node. */
export interface JsxElementNode extends RollupAstNode {
  readonly type: "JSXElement";
  readonly openingElement: {
    readonly name: { readonly name?: string; readonly value?: string };
    readonly attributes: ReadonlyArray<JsxAttribute | JsxSpreadAttribute>;
    readonly selfClosing: boolean;
  };
  readonly children: ReadonlyArray<RollupAstNode>;
}

/** A JSX fragment node. */
export interface JsxFragmentNode extends RollupAstNode {
  readonly type: "JSXFragment";
  readonly children: ReadonlyArray<RollupAstNode>;
}

const DEFAULT_FACTORY = "React.createElement";
const DEFAULT_FRAGMENT = "React.Fragment";
const DEFAULT_IMPORT_SOURCE = "specifyjs/jsx-runtime";

/**
 * Serialize a JSX attribute value to a string expression.
 */
const serializeAttributeValue = (
  value: { readonly raw?: string; readonly value?: unknown } | null,
): string => {
  if (value === null) {
    return "true";
  }
  if (typeof value.value === "string") {
    return JSON.stringify(value.value);
  }
  if (value.raw !== undefined) {
    return String(value.raw);
  }
  return "true";
};

/**
 * Build props object string from JSX attributes.
 */
const buildProps = (
  attributes: ReadonlyArray<JsxAttribute | JsxSpreadAttribute>,
): string => {
  if (attributes.length === 0) {
    return "null";
  }

  const hasSpread = attributes.some((a) => a.type === "JSXSpreadAttribute");
  if (hasSpread) {
    const parts: Array<string> = [];
    for (const attr of attributes) {
      if (attr.type === "JSXSpreadAttribute") {
        const spread = attr as JsxSpreadAttribute;
        parts.push(spread.argument.name ?? spread.argument.raw ?? "{}");
      } else {
        const regular = attr as JsxAttribute;
        const key = regular.name.name;
        const val = serializeAttributeValue(regular.value);
        parts.push(`{${JSON.stringify(key)}: ${val}}`);
      }
    }
    return `Object.assign(${parts.join(", ")})`;
  }

  const entries: Array<string> = [];
  for (const attr of attributes) {
    const regular = attr as JsxAttribute;
    const key = regular.name.name;
    const val = serializeAttributeValue(regular.value);
    entries.push(`${JSON.stringify(key)}: ${val}`);
  }
  return `{${entries.join(", ")}}`;
};

/**
 * Serialize JSX children to argument strings.
 */
const serializeChildren = (
  children: ReadonlyArray<RollupAstNode>,
): ReadonlyArray<string> => {
  const result: Array<string> = [];
  for (const child of children) {
    if (child.type === "JSXText") {
      const text = String((child as { readonly value?: string }).value ?? "");
      const trimmed = text.replace(/^\s+|\s+$/g, " ").trim();
      if (trimmed.length > 0) {
        result.push(JSON.stringify(trimmed));
      }
    } else if (child.type === "JSXExpressionContainer") {
      const expr = (
        child as {
          readonly expression?: {
            readonly name?: string;
            readonly raw?: string;
          };
        }
      ).expression;
      result.push(expr?.name ?? expr?.raw ?? "undefined");
    } else if (child.type === "JSXElement" || child.type === "JSXFragment") {
      result.push(`/* nested JSX */null`);
    } else {
      result.push("null");
    }
  }
  return result;
};

/**
 * Transform a JSX element node to a function call string.
 *
 * @param node - The JSX element AST node
 * @param options - Transform configuration
 * @returns The generated function call code
 */
export const transformJsxElement = (
  node: JsxElementNode,
  options: JsxTransformOptions,
): string => {
  const mode = options.mode;

  if (mode === "preserve") {
    const tag =
      node.openingElement.name.name ?? node.openingElement.name.value ?? "div";
    return `<${tag} />`;
  }

  const tag =
    node.openingElement.name.name ?? node.openingElement.name.value ?? "div";
  const isComponent = tag[0] === tag[0].toUpperCase();
  const tagStr = isComponent ? tag : JSON.stringify(tag);
  const props = buildProps(node.openingElement.attributes);
  const children = serializeChildren(node.children);

  if (mode === "react-jsx") {
    const fn = children.length > 1 ? "jsxs" : "jsx";
    const allProps =
      children.length > 0
        ? props === "null"
          ? `{children: ${children.length === 1 ? children[0] : `[${children.join(", ")}]`}}`
          : `Object.assign(${props}, {children: ${children.length === 1 ? children[0] : `[${children.join(", ")}]`}})`
        : props;
    return `${fn}(${tagStr}, ${allProps})`;
  }

  // Classic react mode
  const factory = options.factory ?? DEFAULT_FACTORY;
  const args = [tagStr, props, ...children];
  return `${factory}(${args.join(", ")})`;
};

/**
 * Transform a JSX fragment node to a function call string.
 *
 * @param node - The JSX fragment AST node
 * @param options - Transform configuration
 * @returns The generated function call code
 */
export const transformJsxFragment = (
  node: JsxFragmentNode,
  options: JsxTransformOptions,
): string => {
  const mode = options.mode;

  if (mode === "preserve") {
    return "<></>";
  }

  const children = serializeChildren(node.children);
  const fragment = options.fragment ?? DEFAULT_FRAGMENT;

  if (mode === "react-jsx") {
    const fn = children.length > 1 ? "jsxs" : "jsx";
    const props =
      children.length > 0
        ? `{children: ${children.length === 1 ? children[0] : `[${children.join(", ")}]`}}`
        : "{}";
    return `${fn}(${fragment}, ${props})`;
  }

  // Classic react mode
  const factory = options.factory ?? DEFAULT_FACTORY;
  const args = [fragment, "null", ...children];
  return `${factory}(${args.join(", ")})`;
};

/** Get the default import source for react-jsx mode. */
export const getJsxImportSource = (options: JsxTransformOptions): string => {
  return options.importSource ?? DEFAULT_IMPORT_SOURCE;
};

/**
 * Check if a JSX element is fully static (no dynamic props, no expression children).
 * Static elements can be hoisted out of render functions.
 */
const isStaticJsxElement = (node: Record<string, unknown>): boolean => {
  if (node.type === "JSXFragment") return false;
  if (node.type !== "JSXElement") return false;

  const opening = node.openingElement as Record<string, unknown> | undefined;
  if (!opening) return false;

  const attrs = opening.attributes as ReadonlyArray<Record<string, unknown>>;
  if (attrs) {
    for (const attr of attrs) {
      if (attr.type === "JSXSpreadAttribute") return false;
      const value = (attr as { value?: Record<string, unknown> }).value;
      // Expression container values are dynamic
      if (
        value &&
        typeof value === "object" &&
        (value as Record<string, unknown>).type === "JSXExpressionContainer"
      )
        return false;
    }
  }

  const children = node.children as
    ReadonlyArray<Record<string, unknown>> | undefined;
  if (children) {
    for (const child of children) {
      if (child.type === "JSXExpressionContainer") return false;
      if (child.type === "JSXElement" && !isStaticJsxElement(child))
        return false;
    }
  }

  return true;
};

/** Counter for generating unique hoisted variable names. */
let hoistCounter = 0;

/**
 * Hoist static JSX elements to module-level constants.
 * Static elements (no dynamic props, no expression children) are extracted
 * into top-level const declarations to avoid re-creation on every render.
 *
 * @param source - The source code after JSX transformation.
 * @param ast - The original AST with JSX nodes (before transform).
 * @param options - JSX transform options.
 * @returns The source with static elements hoisted.
 */
export const hoistStaticJsx = (
  source: string,
  ast: Record<string, unknown>,
  options?: Partial<JsxTransformOptions>,
): string => {
  const opts: JsxTransformOptions = {
    mode: options?.mode ?? "react-jsx",
    factory: options?.factory,
    fragment: options?.fragment,
    importSource: options?.importSource,
  };

  const jsxNodes: Array<{
    start: number;
    end: number;
    type: string;
    node: Record<string, unknown>;
  }> = [];
  collectJsxNodes(ast, jsxNodes);

  const staticNodes = jsxNodes.filter((n) => isStaticJsxElement(n.node));
  if (staticNodes.length === 0) return source;

  // Sort descending by start position for safe replacement
  staticNodes.sort((a, b) => b.start - a.start);

  const hoisted: Array<{ name: string; value: string }> = [];
  let result = source;

  for (const entry of staticNodes) {
    let transformed: string;
    if (entry.type === "JSXElement") {
      transformed = transformJsxElement(
        entry.node as unknown as JsxElementNode,
        opts,
      );
    } else {
      continue; // Fragments are not hoisted
    }

    const varName = `__sr_static_jsx_${hoistCounter++}`;
    hoisted.push({ name: varName, value: transformed });
    result = result.slice(0, entry.start) + varName + result.slice(entry.end);
  }

  if (hoisted.length === 0) return result;

  // Prepend hoisted declarations at the top of the module
  const declarations = hoisted
    .map((h) => `const ${h.name} = ${h.value};`)
    .join("\n");
  return declarations + "\n" + result;
};

/**
 * Walk an AST to find all JSXElement and JSXFragment nodes.
 * Returns them in reverse source order so replacements don't shift positions.
 */
const collectJsxNodes = (
  node: Record<string, unknown>,
  results: Array<{
    start: number;
    end: number;
    type: string;
    node: Record<string, unknown>;
  }>,
): void => {
  if (!node || typeof node !== "object") return;

  if (node.type === "JSXElement" || node.type === "JSXFragment") {
    results.push({
      start: node.start as number,
      end: node.end as number,
      type: node.type as string,
      node,
    });
    // Don't recurse into children — nested JSX is handled by transformJsxElement
    return;
  }

  for (const key of Object.keys(node)) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item &&
          typeof item === "object" &&
          (item as Record<string, unknown>).type
        ) {
          collectJsxNodes(item as Record<string, unknown>, results);
        }
      }
    } else if (
      value &&
      typeof value === "object" &&
      (value as Record<string, unknown>).type
    ) {
      collectJsxNodes(value as Record<string, unknown>, results);
    }
  }
};

/**
 * Transform all JSX in a source string using the provided AST.
 * Replaces JSXElement/JSXFragment nodes with function calls.
 *
 * @param source - The original source code.
 * @param ast - The parsed AST with JSX nodes.
 * @param options - JSX transform options (defaults to classic React mode).
 * @returns The transformed source code.
 */
export const transformJsxSource = (
  source: string,
  ast: Record<string, unknown>,
  options?: Partial<JsxTransformOptions>,
): string => {
  const opts: JsxTransformOptions = {
    mode: options?.mode ?? "react-jsx",
    factory: options?.factory,
    fragment: options?.fragment,
    importSource: options?.importSource,
  };

  const jsxNodes: Array<{
    start: number;
    end: number;
    type: string;
    node: Record<string, unknown>;
  }> = [];
  collectJsxNodes(ast, jsxNodes);

  if (jsxNodes.length === 0) return source;

  // Sort by start position descending so replacements don't shift earlier positions
  jsxNodes.sort((a, b) => b.start - a.start);

  let result = source;
  for (const entry of jsxNodes) {
    let replacement: string;
    if (entry.type === "JSXElement") {
      replacement = transformJsxElement(
        entry.node as unknown as JsxElementNode,
        opts,
      );
    } else {
      replacement = transformJsxFragment(
        entry.node as unknown as JsxFragmentNode,
        opts,
      );
    }
    result =
      result.slice(0, entry.start) + replacement + result.slice(entry.end);
  }

  return result;
};
