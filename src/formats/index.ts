/**
 * @module formats
 * @description Barrel export and format dispatcher for output format wrappers.
 * Steamroller supports ES module and IIFE output formats only.
 */

export type {
  ExportBinding,
  ExportMode,
  FormatOptions,
  FormatWrapper,
  ImportBinding,
} from "./shared.js";

export {
  generateSourceMapComment,
  getExportMode,
  getFileExtension,
  insertStrictMode,
} from "./shared.js";

export { esFormat } from "./es.js";
export { iifeFormat } from "./iife.js";

import { esFormat } from "./es.js";
import { iifeFormat } from "./iife.js";
import type { FormatWrapper } from "./shared.js";

/**
 * Returns the appropriate format wrapper for the given format string.
 * @param format - The module format identifier ("es" or "iife")
 * @returns The format wrapper or undefined if the format is unknown
 */
export const getFormatWrapper = (format: string): FormatWrapper | undefined => {
  switch (format) {
    case "es":
      return esFormat;
    case "iife":
      return iifeFormat;
    default:
      return undefined;
  }
};
