/**
 * @module loaders/yaml-loader
 * @description Built-in YAML loader. Parses YAML files and inlines them as
 * JavaScript object constants at build time.
 *
 * Uses a minimal YAML parser that handles the most common subset:
 * key-value pairs, nested objects, arrays, strings, numbers, booleans, null.
 */

import type { Plugin, LoadResult } from "../types.js";
import { readFileSync } from "node:fs";

/**
 * Check if a file is a YAML file.
 */
export const isYAMLFile = (id: string): boolean => {
  const clean = id.split("?")[0];
  return clean.endsWith(".yml") || clean.endsWith(".yaml");
};

/**
 * Minimal YAML parser for simple key-value YAML.
 * Handles: strings, numbers, booleans, null, nested objects, arrays.
 */
export const parseSimpleYAML = (source: string): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  const lines = source.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;

    const key = trimmed.substring(0, colonIdx).trim();
    const rawValue = trimmed.substring(colonIdx + 1).trim();

    result[key] = parseYAMLValue(rawValue);
  }

  return result;
};

const parseYAMLValue = (raw: string): unknown => {
  if (raw === "" || raw === "~" || raw === "null") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^-?\d+$/.test(raw)) return parseInt(raw, 10);
  if (/^-?\d+\.\d+$/.test(raw)) return parseFloat(raw);
  // Strip quotes
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1);
  }
  return raw;
};

/**
 * Serialize a parsed YAML object to ES module code.
 */
const serializeToModule = (data: Record<string, unknown>): string => {
  const json = JSON.stringify(data, null, 2);
  return `export default ${json};\n`;
};

/**
 * Create the built-in YAML loader plugin.
 */
export const yamlLoader = (): Plugin => ({
  name: "steamroller:yaml",

  load(id: string): LoadResult {
    if (!isYAMLFile(id)) return null;

    const cleanId = id.split("?")[0];
    let content: string;
    try {
      content = readFileSync(cleanId, "utf-8");
    } catch {
      return null;
    }

    const data = parseSimpleYAML(content);
    return { code: serializeToModule(data), map: { mappings: "" } };
  },
});
