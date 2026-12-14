import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Features(): ReturnType<typeof createElement> {
  useHead({
    title: "Features \u2014 Steamroller",
    description:
      "Full feature list for Steamroller: TypeScript-only input, zstd delivery, safety guards, strict mode, tree-shaking, load planner, diagnostics.",
    canonical: "https://steamroller.asymmetric-effort.com/#/features",
  });

  return createElement(
    "div",
    null,
    createElement("h1", null, "Features"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "A TypeScript-only optimizer for SpecifyJS with esbuild/Rollup/Vite parity.",
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Output Formats"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Format"),
            createElement("th", null, "Description"),
          ),
        ),
        createElement(
          "tbody",
          null,
          formatRow("es", "ES modules with import/export (default)"),
          formatRow(
            "iife",
            "Immediately Invoked Function Expression (for bootstrap)",
          ),
          formatRow(
            "cjs",
            "CommonJS with require()/module.exports (for npm packages)",
          ),
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Core Capabilities"),
      createElement(
        "ul",
        { className: "feature-list" },
        li(
          "TypeScript-only input \u2014 type annotations stripped, enums and namespaces compiled",
        ),
        li("Zstd single-stream delivery at 64 kbps load budget"),
        li(
          "Safety guards: number guards, array bounds checks, error handling diagnostics",
        ),
        li(
          "Strict mode: catches any, casts, non-null assertions, @ts-ignore at build time",
        ),
        li(
          "Statement-level tree-shaking with multi-pass dead code elimination",
        ),
        li("Load planner with RFC 9218 priority headers and budget marks"),
        li(
          "Structured diagnostics with SR001\u2013SR015 codes, --quiet/--verbose",
        ),
        li("Code splitting via dynamic imports and multiple entry points"),
        li(
          "Optional syntax downleveling via --target (es2020, es2021, es2022, esnext)",
        ),
        li(
          "Full source map support (separate, inline, hidden) with composition",
        ),
        li("Watch mode with incremental rebuilds and file change detection"),
        li("JSX/TSX support targeting SpecifyJS jsx-runtime"),
        li("CSS Modules, Sass/SCSS, Less, PostCSS auto-detection"),
        li("Built-in loaders: JSON, YAML, CSV, XML, WASM, text, assets"),
        li("CommonJS conversion for node_modules dependencies"),
        li("Dev server with HTTPS, HMR, and preview server"),
        li("Module federation (Webpack 5 compatible)"),
        li("Vite plugin API compatibility (enforce, apply, config hooks)"),
        li(
          "Built-in SEO: sitemap.xml, robots.txt, llms.txt, JSON-LD, noscript",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Plugin System"),
      createElement(
        "p",
        null,
        "Full Rollup/Vite-compatible plugin system with pre/normal/post ordering:",
      ),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Phase"),
            createElement("th", null, "Hooks"),
          ),
        ),
        createElement(
          "tbody",
          null,
          createElement(
            "tr",
            null,
            createElement("td", null, "Build"),
            createElement(
              "td",
              null,
              "options, buildStart, resolveId, resolveDynamicImport, load, shouldTransformCachedModule, transform, moduleParsed, buildEnd",
            ),
          ),
          createElement(
            "tr",
            null,
            createElement("td", null, "Output"),
            createElement(
              "td",
              null,
              "outputOptions, renderStart, renderDynamicImport, resolveFileUrl, resolveImportMeta, banner, footer, intro, outro, renderChunk, augmentChunkHash, generateBundle, writeBundle, renderError, closeBundle",
            ),
          ),
          createElement(
            "tr",
            null,
            createElement("td", null, "Watch"),
            createElement("td", null, "watchChange, closeWatcher"),
          ),
          createElement(
            "tr",
            null,
            createElement("td", null, "Vite"),
            createElement(
              "td",
              null,
              "config, configResolved, configureServer, transformIndexHtml, handleHotUpdate",
            ),
          ),
        ),
      ),
    ),
  );
}

function formatRow(
  format: string,
  description: string,
): ReturnType<typeof createElement> {
  return createElement(
    "tr",
    null,
    createElement("td", null, createElement("code", null, format)),
    createElement("td", null, description),
  );
}

function li(text: string): ReturnType<typeof createElement> {
  return createElement("li", null, text);
}
