/**
 * @module loaders/xml-loader
 * @description Built-in XML loader. Parses XML files and inlines them as
 * JavaScript string constants at build time.
 *
 * XML is imported as a raw string by default. With ?parsed, a minimal
 * DOM-like object structure is generated.
 */

import type { Plugin, LoadResult } from "../types.js";
import { readFileSync } from "node:fs";

/**
 * Check if a file is an XML file.
 */
export const isXMLFile = (id: string): boolean => {
  const clean = id.split("?")[0];
  return (
    clean.endsWith(".xml") || clean.endsWith(".xsl") || clean.endsWith(".xslt")
  );
};

/**
 * Minimal XML-to-object parser for simple XML documents.
 * Handles elements, attributes, and text content.
 * Does NOT handle namespaces, CDATA, processing instructions, or DTDs.
 */
export const parseSimpleXML = (source: string): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  // Strip XML declaration
  const stripped = source.replace(/<\?xml[^?]*\?>\s*/g, "");
  // Strip comments — loop to handle nested/residual patterns
  let noComments = stripped;
  while (noComments.includes("<!--")) {
    noComments = noComments.replace(/<!--[\s\S]*?-->/g, "");
  }

  const root = parseElement(noComments.trim(), 0);
  if (root) {
    result[root.tag] = root.value;
  }
  return result;
};

interface ParsedElement {
  tag: string;
  value: Record<string, unknown> | string;
  endPos: number;
}

const parseElement = (xml: string, pos: number): ParsedElement | null => {
  // Skip whitespace
  while (pos < xml.length && /\s/.test(xml[pos])) pos++;
  if (pos >= xml.length || xml[pos] !== "<") return null;

  // Read tag name
  pos++; // skip <
  let tag = "";
  while (pos < xml.length && /[a-zA-Z0-9_:\-.]/.test(xml[pos])) {
    tag += xml[pos++];
  }
  if (!tag) return null;

  // Read attributes
  const attrs: Record<string, string> = {};
  while (pos < xml.length && xml[pos] !== ">" && xml[pos] !== "/") {
    while (pos < xml.length && /\s/.test(xml[pos])) pos++;
    if (xml[pos] === ">" || xml[pos] === "/") break;

    let attrName = "";
    while (pos < xml.length && /[a-zA-Z0-9_:\-.]/.test(xml[pos])) {
      attrName += xml[pos++];
    }
    if (!attrName) break;

    if (xml[pos] === "=") {
      pos++; // skip =
      const quote = xml[pos];
      if (quote === '"' || quote === "'") {
        pos++; // skip opening quote
        let attrValue = "";
        while (pos < xml.length && xml[pos] !== quote) {
          attrValue += xml[pos++];
        }
        pos++; // skip closing quote
        attrs[attrName] = attrValue;
      }
    } else {
      attrs[attrName] = "true";
    }
  }

  // Self-closing tag
  if (xml[pos] === "/") {
    pos++; // skip /
    pos++; // skip >
    const value: Record<string, unknown> =
      Object.keys(attrs).length > 0 ? { "@attrs": attrs } : {};
    return { tag, value, endPos: pos };
  }

  pos++; // skip >

  // Parse children
  const children: Array<{ tag: string; value: unknown }> = [];
  let textContent = "";

  while (pos < xml.length) {
    // Skip whitespace between elements
    const wsStart = pos;
    while (pos < xml.length && /\s/.test(xml[pos])) pos++;

    if (pos >= xml.length) break;

    // Closing tag
    if (xml[pos] === "<" && xml[pos + 1] === "/") {
      pos += 2; // skip </
      // Skip tag name
      while (pos < xml.length && xml[pos] !== ">") pos++;
      pos++; // skip >
      break;
    }

    // Child element
    if (xml[pos] === "<") {
      const child = parseElement(xml, pos);
      if (child) {
        children.push({ tag: child.tag, value: child.value });
        pos = child.endPos;
      } else {
        pos++;
      }
    } else {
      // Text content
      pos = wsStart; // restore whitespace
      while (pos < xml.length && xml[pos] !== "<") {
        textContent += xml[pos++];
      }
    }
  }

  // Build result
  if (children.length === 0 && Object.keys(attrs).length === 0) {
    return { tag, value: textContent.trim(), endPos: pos };
  }

  const value: Record<string, unknown> = {};
  if (Object.keys(attrs).length > 0) {
    value["@attrs"] = attrs;
  }
  if (textContent.trim()) {
    value["#text"] = textContent.trim();
  }
  for (const child of children) {
    const existing = value[child.tag];
    if (existing !== undefined) {
      if (Array.isArray(existing)) {
        existing.push(child.value);
      } else {
        value[child.tag] = [existing, child.value];
      }
    } else {
      value[child.tag] = child.value;
    }
  }

  return { tag, value, endPos: pos };
};

/**
 * Serialize parsed XML to ES module code.
 */
const serializeToModule = (data: Record<string, unknown>): string => {
  const json = JSON.stringify(data, null, 2);
  return `export default ${json};\n`;
};

/**
 * Create the built-in XML loader plugin.
 */
export const xmlLoader = (): Plugin => ({
  name: "steamroller:xml",

  load(id: string): LoadResult {
    if (!isXMLFile(id)) return null;

    const cleanId = id.split("?")[0];
    let content: string;
    try {
      content = readFileSync(cleanId, "utf-8");
    } catch {
      return null;
    }

    // ?parsed: return as parsed object
    if (id.includes("?parsed") || id.includes("&parsed")) {
      const data = parseSimpleXML(content);
      return { code: serializeToModule(data), map: { mappings: "" } };
    }

    // Default: return as raw string
    const escaped = content
      .replace(/\\/g, "\\\\")
      .replace(/`/g, "\\`")
      .replace(/\$/g, "\\$");
    return {
      code: `export default \`${escaped}\`;\n`,
      map: { mappings: "" },
    };
  },
});
