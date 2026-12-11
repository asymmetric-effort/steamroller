/**
 * @module plugins/cjs-plugin
 * @description Built-in CommonJS conversion plugin for steamroller.
 * Automatically converts require()/module.exports patterns to ES module
 * syntax for files in node_modules. Emits a warning for every conversion.
 */

import type { Plugin, TransformResult } from "../types.js";
import {
  convertCjsToEsm,
  hasCjsPatterns,
} from "../transforms/cjs-converter.js";

/**
 * Create the built-in CJS conversion plugin.
 * Only processes files from node_modules that contain CJS patterns.
 */
export const cjsPlugin = (): Plugin => ({
  name: "steamroller:cjs",

  transform(code: string, id: string): TransformResult {
    // Only convert CJS in third-party code (node_modules)
    if (!id.includes("/node_modules/") && !id.includes("\\node_modules\\")) {
      return null;
    }

    // Skip if no CJS patterns present
    if (!hasCjsPatterns(code)) {
      return null;
    }

    const result = convertCjsToEsm(code, id);

    if (!result.converted) {
      return null;
    }

    // Emit warnings for each conversion
    for (const warning of result.warnings) {
      if (typeof this?.warn === "function") {
        this.warn(warning);
      }
    }

    return {
      code: result.code,
      map: { mappings: "" },
    };
  },
});
