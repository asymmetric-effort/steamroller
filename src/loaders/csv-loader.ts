/**
 * @module loaders/csv-loader
 * @description Built-in CSV loader. Parses CSV files and inlines them as
 * JavaScript array constants at build time.
 *
 * Default: array of arrays. With header row: array of objects.
 */

import type { Plugin, LoadResult } from "../types.js";
import { readFileSync } from "node:fs";

/**
 * Check if a file is a CSV file.
 */
export const isCSVFile = (id: string): boolean => {
  const clean = id.split("?")[0];
  return clean.endsWith(".csv") || clean.endsWith(".tsv");
};

/**
 * Parse CSV content into rows.
 *
 * @param source - The CSV text.
 * @param delimiter - Column delimiter (default: auto-detect comma or tab).
 * @returns Array of rows, each row is an array of string values.
 */
export const parseCSV = (source: string, delimiter?: string): string[][] => {
  const lines = source.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];

  // Auto-detect delimiter
  const sep = delimiter ?? (lines[0].includes("\t") ? "\t" : ",");

  return lines.map((line) => {
    const values: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++; // skip escaped quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        values.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    values.push(current.trim());
    return values;
  });
};

/**
 * Convert parsed CSV to array of objects using first row as headers.
 */
export const csvToObjects = (rows: string[][]): Record<string, string>[] => {
  if (rows.length < 2) return [];
  const headers = rows[0];
  return rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = row[i] ?? "";
    }
    return obj;
  });
};

/**
 * Create the built-in CSV loader plugin.
 */
export const csvLoader = (): Plugin => ({
  name: "steamroller:csv",

  load(id: string): LoadResult {
    if (!isCSVFile(id)) return null;

    const cleanId = id.split("?")[0];
    let content: string;
    try {
      content = readFileSync(cleanId, "utf-8");
    } catch {
      return null;
    }

    const rows = parseCSV(content);
    const hasHeaders = id.includes("?headers") || id.includes("&headers");
    const data = hasHeaders ? csvToObjects(rows) : rows;
    const json = JSON.stringify(data);

    return {
      code: `export default ${json};\n`,
      map: { mappings: "" },
    };
  },
});
