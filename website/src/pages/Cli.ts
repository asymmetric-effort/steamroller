import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Cli(): ReturnType<typeof createElement> {
  useHead({
    title: "CLI Reference \u2014 Steamroller",
    description:
      "Command-line interface reference for Steamroller. All flags, options, and usage examples.",
    canonical: "https://steamroller.asymmetric-effort.com/#/cli",
  });

  return createElement(
    "div",
    null,
    createElement("h1", null, "CLI Reference"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Steamroller provides a full-featured command-line interface for building, serving, and previewing SpecifyJS applications.",
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Basic Usage"),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "# Bundle with inline options\n" +
            "steamroller src/main.ts --file dist/bundle.js --format es\n\n" +
            "# Use a config file\n" +
            "steamroller -c\n\n" +
            "# Watch mode\n" +
            "steamroller -c -w\n\n" +
            "# Dev server with HMR\n" +
            "steamroller dev\n\n" +
            "# Preview production build\n" +
            "steamroller preview",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Commands"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Command"),
            createElement("th", null, "Description"),
          ),
        ),
        createElement(
          "tbody",
          null,
          flagRow("steamroller [options]", "Build the project"),
          flagRow("steamroller dev", "Start dev server with HMR"),
          flagRow("steamroller serve", "Alias for dev"),
          flagRow("steamroller preview", "Serve production build locally"),
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Core Options"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Flag"),
            createElement("th", null, "Description"),
          ),
        ),
        createElement(
          "tbody",
          null,
          flagRow("-i, --input <file>", "Entry point file (.ts)"),
          flagRow("-o, --file <output>", "Output file"),
          flagRow("-d, --dir <dirname>", "Output directory for code splitting"),
          flagRow("-f, --format <fmt>", "Output format: es, iife, cjs"),
          flagRow("-n, --name <name>", "Name for IIFE export"),
          flagRow(
            "-e, --external <ids>",
            "Comma-separated external module IDs",
          ),
          flagRow(
            "-g, --globals <pairs>",
            "moduleID:Global mapping for externals",
          ),
          flagRow(
            "-c, --config <file>",
            "Config file (auto-discovers if unspecified)",
          ),
          flagRow("-w, --watch", "Watch mode with incremental rebuilds"),
          flagRow("-m, --sourcemap", "Generate source maps"),
          flagRow("--strict", "Enable strict mode (catches any, casts, etc.)"),
          flagRow(
            "--target <target>",
            "ECMAScript target: esnext (default), es2022, es2021, es2020",
          ),
          flagRow("--import-map", "Generate importmap.json alongside output"),
          flagRow("--analyze [format]", "Bundle analysis (text, json, html)"),
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Dev Server Options"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Flag"),
            createElement("th", null, "Description"),
          ),
        ),
        createElement(
          "tbody",
          null,
          flagRow(
            "--port <port>",
            "Server port (default: 3000 dev, 4173 preview)",
          ),
          flagRow("--host <host>", "Server host (default: localhost)"),
          flagRow("--https", "Enable HTTPS"),
          flagRow("--cert <path>", "TLS certificate file"),
          flagRow("--key <path>", "TLS key file"),
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Diagnostics"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Flag"),
            createElement("th", null, "Description"),
          ),
        ),
        createElement(
          "tbody",
          null,
          flagRow("--silent", "Suppress all output"),
          flagRow("--quiet", "Show errors only"),
          flagRow("--verbose", "Show all diagnostics including info"),
          flagRow("--failAfterWarnings", "Exit code 1 on warnings"),
          flagRow("--perf", "Display performance timings"),
          flagRow("--validate", "Validate output is valid JS"),
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Config File"),
      createElement(
        "p",
        null,
        "Steamroller discovers config files in this order:",
      ),
      createElement(
        "ol",
        null,
        createElement(
          "li",
          null,
          createElement("code", null, "rollup.config.mjs"),
        ),
        createElement(
          "li",
          null,
          createElement("code", null, "rollup.config.js"),
        ),
        createElement(
          "li",
          null,
          createElement("code", null, "rollup.config.cjs"),
        ),
        createElement(
          "li",
          null,
          createElement("code", null, "rollup.config.ts"),
        ),
      ),
    ),
  );
}

function flagRow(
  flag: string,
  description: string,
): ReturnType<typeof createElement> {
  return createElement(
    "tr",
    null,
    createElement("td", null, createElement("code", null, flag)),
    createElement("td", null, description),
  );
}
