import { defineConfig } from "@asymmetric-effort/steamroller";
import { specifyJsBuiltinPlugin } from "@asymmetric-effort/steamroller";

const description =
  "A TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, single-stream zstd delivery, safety guards, and strict mode.";

export default defineConfig({
  input: "src/main.ts",
  output: {
    dir: "dist",
    format: "es",
    entryFileNames: "assets/[name]-[hash].js",
    chunkFileNames: "assets/[name]-[hash].js",
    assetFileNames: "assets/[name]-[hash][extname]",
  },
  plugins: [
    specifyJsBuiltinPlugin({
      seo: {
        siteUrl: "https://steamroller.asymmetric-effort.com",
        routes: [
          { path: "/", changefreq: "weekly", priority: 1.0 },
          { path: "/features", changefreq: "monthly", priority: 0.8 },
          { path: "/cli", changefreq: "monthly", priority: 0.7 },
          { path: "/api", changefreq: "monthly", priority: 0.7 },
        ],
        jsonLd: {
          "@context": "https://schema.org",
          "@type": "SoftwareSourceCode",
          name: "Steamroller",
          description,
          url: "https://steamroller.asymmetric-effort.com",
          codeRepository: "https://github.com/asymmetric-effort/steamroller",
          programmingLanguage: "TypeScript",
          license: "https://opensource.org/licenses/MIT",
          author: {
            "@type": "Organization",
            name: "Asymmetric Effort, LLC",
          },
        },
      },
      llmsTxt: [
        "# Steamroller",
        "",
        `> ${description}`,
        "",
        "## Links",
        "- Website: https://steamroller.asymmetric-effort.com",
        "- Repository: https://github.com/asymmetric-effort/steamroller",
        "- Documentation: https://steamroller.asymmetric-effort.com/#/api",
        "",
        "## Install",
        "```",
        "bun add @asymmetric-effort/steamroller",
        "```",
      ].join("\n"),
      noscript: [
        "<h1>Steamroller</h1>",
        `<p>${description}</p>`,
        "<h2>Installation</h2>",
        "<pre><code>bun add @asymmetric-effort/steamroller</code></pre>",
        "<h2>Features</h2>",
        "<ul>",
        "<li>TypeScript-only input</li>",
        "<li>Zstd single-stream delivery at 64 kbps</li>",
        "<li>Safety guards (number, bounds, error handling)</li>",
        "<li>Strict mode</li>",
        "<li>Statement-level tree-shaking</li>",
        "<li>Load planner with priority hints</li>",
        "<li>Structured diagnostics</li>",
        "<li>Watch mode with incremental rebuilds</li>",
        "</ul>",
        "<h2>CLI Usage</h2>",
        "<pre><code>steamroller src/main.ts --file dist/bundle.js --format es</code></pre>",
        "<h2>JavaScript API</h2>",
        '<pre><code>import { rollup } from "@asymmetric-effort/steamroller";</code></pre>',
        "<p>MIT License (c) 2026 Asymmetric Effort, LLC</p>",
      ].join("\n"),
      version: true,
      notFoundPage: [
        "<!DOCTYPE html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="UTF-8">',
        "<title>404 - Steamroller</title>",
        '<meta http-equiv="refresh" content="0;url=/">',
        "</head>",
        "<body>",
        '<p>Redirecting to <a href="/">home page</a>...</p>',
        "</body>",
        "</html>",
      ].join("\n"),
    }),
  ],
});
