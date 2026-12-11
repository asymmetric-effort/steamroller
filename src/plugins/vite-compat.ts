/**
 * @module plugins/vite-compat
 * @description Vite plugin API compatibility layer. Adapts Vite-specific
 * plugin hooks and conventions to work within the Steamroller plugin driver.
 *
 * Supports: enforce, apply, config, configResolved, configureServer,
 * transformIndexHtml, handleHotUpdate.
 */

import type { Plugin } from "../types.js";

/** Vite-specific plugin fields beyond standard Rollup hooks. */
export interface VitePlugin extends Plugin {
  /** Vite ordering: "pre" runs before normal, "post" runs after. */
  readonly enforce?: "pre" | "post";
  /** When to apply: "build" only during build, "serve" only during dev. */
  readonly apply?:
    | "build"
    | "serve"
    | ((
        config: ViteResolvedConfig,
        env: { mode: string; command: string },
      ) => boolean);
  /** Modify config before resolution. */
  readonly config?: (
    config: Record<string, unknown>,
    env: { mode: string; command: string },
  ) => Record<string, unknown> | null | undefined | void;
  /** Called after config is resolved. */
  readonly configResolved?: (
    config: ViteResolvedConfig,
  ) => void | Promise<void>;
  /** Called with the dev server instance for middleware customization. */
  readonly configureServer?: (server: ViteDevServer) => void | Promise<void>;
  /** Transform index.html content. */
  readonly transformIndexHtml?: (
    html: string,
    ctx: { path: string; filename: string },
  ) =>
    | string
    | ViteHtmlTagDescriptor[]
    | { html: string; tags: ViteHtmlTagDescriptor[] }
    | void
    | Promise<
        | string
        | ViteHtmlTagDescriptor[]
        | { html: string; tags: ViteHtmlTagDescriptor[] }
        | void
      >;
  /** Handle HMR updates. */
  readonly handleHotUpdate?: (ctx: ViteHmrContext) => void | Promise<void>;
}

/** Minimal Vite resolved config for compatibility. */
export interface ViteResolvedConfig {
  readonly root: string;
  readonly base: string;
  readonly mode: string;
  readonly command: "build" | "serve";
  readonly isProduction: boolean;
  readonly env: Record<string, string | boolean>;
  readonly build: {
    readonly outDir: string;
    readonly assetsDir: string;
    readonly sourcemap: boolean | "inline" | "hidden";
    readonly minify: boolean;
  };
}

/** Vite dev server interface for configureServer hook. */
export interface ViteDevServer {
  readonly middlewares: { use: (fn: unknown) => void };
  readonly ws: { send: (data: unknown) => void };
  readonly moduleGraph: {
    readonly getModuleById: (id: string) => unknown;
    readonly invalidateModule: (mod: unknown) => void;
  };
}

/** HTML tag descriptor for transformIndexHtml. */
export interface ViteHtmlTagDescriptor {
  readonly tag: string;
  readonly attrs?: Readonly<Record<string, string | boolean>>;
  readonly children?: string;
  readonly injectTo?: "head" | "body" | "head-prepend" | "body-prepend";
}

/** HMR context for handleHotUpdate. */
export interface ViteHmrContext {
  readonly file: string;
  readonly timestamp: number;
  readonly modules: ReadonlyArray<unknown>;
  readonly read: () => Promise<string>;
  readonly server: ViteDevServer;
}

/**
 * Check if a plugin is a Vite plugin (has Vite-specific fields).
 */
export const isVitePlugin = (plugin: Plugin): plugin is VitePlugin => {
  const p = plugin as unknown as Record<string, unknown>;
  return (
    p.enforce !== undefined ||
    p.apply !== undefined ||
    p.config !== undefined ||
    p.configResolved !== undefined ||
    p.configureServer !== undefined ||
    p.transformIndexHtml !== undefined ||
    p.handleHotUpdate !== undefined
  );
};

/**
 * Adapt Vite `enforce` field to Rollup-compatible hook ordering.
 * Maps enforce: "pre" → order: "pre", enforce: "post" → order: "post".
 */
export const adaptViteEnforce = (
  plugins: ReadonlyArray<Plugin>,
): ReadonlyArray<Plugin> => {
  const pre: Plugin[] = [];
  const normal: Plugin[] = [];
  const post: Plugin[] = [];

  for (const plugin of plugins) {
    const vp = plugin as VitePlugin;
    if (vp.enforce === "pre") {
      pre.push(plugin);
    } else if (vp.enforce === "post") {
      post.push(plugin);
    } else {
      normal.push(plugin);
    }
  }

  return [...pre, ...normal, ...post];
};

/**
 * Filter plugins by the `apply` field for a given command.
 */
export const filterByApply = (
  plugins: ReadonlyArray<Plugin>,
  command: "build" | "serve",
  mode: string,
): ReadonlyArray<Plugin> => {
  return plugins.filter((plugin) => {
    const vp = plugin as VitePlugin;
    if (vp.apply === undefined) return true;
    if (typeof vp.apply === "function") {
      return vp.apply({} as ViteResolvedConfig, { mode, command });
    }
    return vp.apply === command;
  });
};

/**
 * Run Vite-specific lifecycle hooks on all plugins.
 */
export const runViteConfigHooks = async (
  plugins: ReadonlyArray<Plugin>,
  userConfig: Record<string, unknown>,
  env: { mode: string; command: string },
): Promise<Record<string, unknown>> => {
  let config = { ...userConfig };

  for (const plugin of plugins) {
    const vp = plugin as VitePlugin;
    if (vp.config) {
      const result = vp.config(config, env);
      if (result && typeof result === "object") {
        config = { ...config, ...result };
      }
    }
  }

  return config;
};

/**
 * Run configResolved hooks on all Vite plugins.
 */
export const runConfigResolved = async (
  plugins: ReadonlyArray<Plugin>,
  resolvedConfig: ViteResolvedConfig,
): Promise<void> => {
  for (const plugin of plugins) {
    const vp = plugin as VitePlugin;
    if (vp.configResolved) {
      await vp.configResolved(resolvedConfig);
    }
  }
};

/**
 * Run configureServer hooks on all Vite plugins.
 */
export const runConfigureServer = async (
  plugins: ReadonlyArray<Plugin>,
  server: ViteDevServer,
): Promise<void> => {
  for (const plugin of plugins) {
    const vp = plugin as VitePlugin;
    if (vp.configureServer) {
      await vp.configureServer(server);
    }
  }
};

/**
 * Run transformIndexHtml hooks on all Vite plugins.
 */
export const runTransformIndexHtml = async (
  plugins: ReadonlyArray<Plugin>,
  html: string,
  ctx: { path: string; filename: string },
): Promise<string> => {
  let result = html;

  for (const plugin of plugins) {
    const vp = plugin as VitePlugin;
    if (!vp.transformIndexHtml) continue;

    const hookResult = await vp.transformIndexHtml(result, ctx);
    if (hookResult === undefined || hookResult === null) continue;

    if (typeof hookResult === "string") {
      result = hookResult;
    } else if (Array.isArray(hookResult)) {
      result = applyHtmlTags(result, hookResult);
    } else if (typeof hookResult === "object" && "html" in hookResult) {
      result = hookResult.html;
      if (hookResult.tags) {
        result = applyHtmlTags(result, hookResult.tags);
      }
    }
  }

  return result;
};

/**
 * Apply HTML tag descriptors to an HTML string.
 */
const applyHtmlTags = (
  html: string,
  tags: ReadonlyArray<ViteHtmlTagDescriptor>,
): string => {
  let result = html;

  for (const tag of tags) {
    const attrs = tag.attrs
      ? " " +
        Object.entries(tag.attrs)
          .map(([k, v]) => (v === true ? k : `${k}="${v}"`))
          .join(" ")
      : "";
    const tagStr = tag.children
      ? `<${tag.tag}${attrs}>${tag.children}</${tag.tag}>`
      : `<${tag.tag}${attrs} />`;

    switch (tag.injectTo) {
      case "head":
        result = result.replace("</head>", `${tagStr}\n</head>`);
        break;
      case "head-prepend":
        result = result.replace("<head>", `<head>\n${tagStr}`);
        break;
      case "body-prepend":
        result = result.replace("<body>", `<body>\n${tagStr}`);
        break;
      case "body":
      default:
        result = result.replace("</body>", `${tagStr}\n</body>`);
        break;
    }
  }

  return result;
};

/**
 * Run handleHotUpdate hooks on all Vite plugins.
 */
export const runHandleHotUpdate = async (
  plugins: ReadonlyArray<Plugin>,
  ctx: ViteHmrContext,
): Promise<void> => {
  for (const plugin of plugins) {
    const vp = plugin as VitePlugin;
    if (vp.handleHotUpdate) {
      await vp.handleHotUpdate(ctx);
    }
  }
};
