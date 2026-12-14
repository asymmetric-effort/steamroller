import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Api(): ReturnType<typeof createElement> {
  useHead({
    title: "API Reference \u2014 Steamroller",
    description:
      "TypeScript API reference for Steamroller. rollup(), watch(), build(), safety guards, diagnostics, and more.",
    canonical: "https://steamroller.asymmetric-effort.com/#/api",
  });

  return createElement(
    "div",
    null,
    createElement("h1", null, "API Reference"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Steamroller provides a TypeScript API for building, analyzing, and optimizing SpecifyJS applications.",
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Entry Points"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Import Path"),
            createElement("th", null, "Exports"),
          ),
        ),
        createElement(
          "tbody",
          null,
          createElement(
            "tr",
            null,
            createElement(
              "td",
              null,
              createElement("code", null, "@asymmetric-effort/steamroller"),
            ),
            createElement(
              "td",
              null,
              "rollup, watch, build, defineConfig, VERSION, analyzeBuild, minify, optimizeSvg, federationPlugin, specifyJsBuiltinPlugin, createDevServer, createPreviewServer",
            ),
          ),
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "rollup()"),
      createElement(
        "p",
        null,
        "The main bundling function. Returns a RollupBuild object.",
      ),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "import { rollup } from '@asymmetric-effort/steamroller';\n\n" +
            "const bundle = await rollup({\n" +
            "  input: 'src/main.ts',\n" +
            "  plugins: [/* ... */],\n" +
            "  strict: true,\n" +
            "});\n\n" +
            "await bundle.write({\n" +
            "  dir: 'dist',\n" +
            "  format: 'es',\n" +
            "  sourcemap: true,\n" +
            "});\n\n" +
            "await bundle.close();",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "watch()"),
      createElement(
        "p",
        null,
        "Watch files and rebuild on changes with incremental compilation.",
      ),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "import { watch } from '@asymmetric-effort/steamroller';\n\n" +
            "const watcher = watch({\n" +
            "  input: 'src/main.ts',\n" +
            "  output: { dir: 'dist', format: 'es' },\n" +
            "});\n\n" +
            "watcher.on('event', (event) => {\n" +
            "  if (event.code === 'BUNDLE_END') {\n" +
            "    console.log(`Built in ${event.duration}ms`);\n" +
            "    event.result.close();\n" +
            "  }\n" +
            "});\n\n" +
            "await watcher.close();",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "build()"),
      createElement(
        "p",
        null,
        "esbuild-compatible build API for simple builds.",
      ),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "import { build } from '@asymmetric-effort/steamroller';\n\n" +
            "const result = await build({\n" +
            "  entryPoints: ['src/main.ts'],\n" +
            "  outdir: 'dist',\n" +
            "  format: 'esm',       // 'esm', 'iife', or 'cjs'\n" +
            "  target: 'es2020',    // 'esnext', 'es2022', 'es2021', 'es2020'\n" +
            "  sourcemap: true,     // true, 'inline', or 'hidden'\n" +
            "  minify: true,\n" +
            "  define: { 'process.env.NODE_ENV': '\"production\"' },\n" +
            "});",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Diagnostics"),
      createElement("p", null, "Structured diagnostic output with SR codes."),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "import {\n" +
            "  getCollectedDiagnostics,\n" +
            "  formatDiagnostic,\n" +
            "  filterByLogLevel,\n" +
            "} from '@asymmetric-effort/steamroller';\n\n" +
            "// After build, get diagnostics\n" +
            "const diags = filterByLogLevel(\n" +
            "  getCollectedDiagnostics(),\n" +
            "  'normal',\n" +
            ");\n" +
            "for (const d of diags) {\n" +
            "  console.log(formatDiagnostic(d, 'plain'));\n" +
            "}",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Migration from Rollup/esbuild/Vite"),
      createElement(
        "p",
        null,
        "Steamroller provides API compatibility with Rollup, esbuild, and Vite plugins:",
      ),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "// From Rollup\n" +
            "- import { rollup } from 'rollup';\n" +
            "+ import { rollup } from '@asymmetric-effort/steamroller';\n\n" +
            "// From esbuild\n" +
            "- import { build } from 'esbuild';\n" +
            "+ import { build } from '@asymmetric-effort/steamroller';\n\n" +
            "// Input files must be TypeScript (.ts, .tsx)",
        ),
      ),
    ),
  );
}
