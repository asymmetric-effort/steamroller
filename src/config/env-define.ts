/**
 * @module config/env-define
 * @description Build-time environment variable injection and define processing.
 * Handles import.meta.env.MODE/PROD/DEV, process.env.NODE_ENV, custom defines,
 * and STEAMROLLER_-prefixed environment variables.
 */

import { setDefineMap } from "../minify/constant-fold.js";

/** Build mode. */
export type BuildMode = "production" | "development";

/** Define configuration from steamroller.config.ts. */
export interface DefineConfig {
  /** Key-value pairs to replace at build time. */
  readonly define?: Readonly<Record<string, string | number | boolean>>;
  /** Build mode. Defaults to "production". */
  readonly mode?: BuildMode;
  /** Prefix for auto-injected env vars. Defaults to "STEAMROLLER_". */
  readonly envPrefix?: string;
}

/**
 * Build the complete define map from config and environment.
 *
 * Includes:
 * - import.meta.env.MODE → mode string
 * - import.meta.env.PROD → true/false
 * - import.meta.env.DEV → true/false
 * - process.env.NODE_ENV → mode string
 * - Custom defines from config
 * - STEAMROLLER_-prefixed env vars via import.meta.env
 *
 * @param config - The define configuration.
 * @returns The complete define map.
 */
export const buildDefineMap = (
  config?: DefineConfig,
): ReadonlyMap<string, string | number | boolean | null> => {
  const mode = config?.mode ?? "production";
  const isProd = mode === "production";
  const prefix = config?.envPrefix ?? "STEAMROLLER_";
  const map = new Map<string, string | number | boolean | null>();

  // import.meta.env builtins
  map.set("import.meta.env.MODE", mode);
  map.set("import.meta.env.PROD", isProd);
  map.set("import.meta.env.DEV", !isProd);

  // process.env.NODE_ENV compatibility
  map.set("process.env.NODE_ENV", mode);

  // Vite-compatible env vars
  map.set(
    "import.meta.env.BASE_URL",
    config?.define?.["import.meta.env.BASE_URL"] ?? "/",
  );
  map.set("import.meta.env.SSR", false);

  // HMR: import.meta.hot is undefined in production (enables DCE of HMR code)
  if (isProd) {
    map.set("import.meta.hot", null);
  }

  // Auto-inject STEAMROLLER_-prefixed env vars
  if (typeof process !== "undefined" && process.env) {
    for (const [key, value] of Object.entries(process.env)) {
      if (key.startsWith(prefix) && value !== undefined) {
        map.set(`import.meta.env.${key}`, value);
      }
    }
  }

  // Custom defines from config
  if (config?.define) {
    for (const [key, value] of Object.entries(config.define)) {
      map.set(key, value);
    }
  }

  return map;
};

/**
 * Apply the define map to the constant folder.
 * Should be called at build startup before any module processing.
 *
 * @param config - The define configuration.
 */
export const applyDefines = (config?: DefineConfig): void => {
  const map = buildDefineMap(config);
  setDefineMap(map);
};
