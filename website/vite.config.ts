import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import {
  specifyJsSeoPlugin,
  specifyJsNoscriptPlugin,
} from "@asymmetric-effort/specifyjs/build";

const rootPkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf-8"),
);
const STEAMROLLER_VERSION = rootPkg.version;

export default defineConfig({
  plugins: [
    specifyJsSeoPlugin({
      siteUrl: "https://steamroller.asymmetric-effort.com",
      title: "Steamroller",
      description:
        "A TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, single-stream zstd delivery, safety guards, and strict mode.",
      routes: ["/", "/features", "/cli", "/api"],
      npmPackage: "@asymmetric-effort/steamroller",
      author: "Asymmetric Effort, LLC",
      license: "MIT",
      repository: "https://github.com/asymmetric-effort/steamroller",
      robotsRules: ["User-agent: *", "Allow: /"],
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "SoftwareSourceCode",
        name: "Steamroller",
        description:
          "A TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, single-stream zstd delivery, safety guards, and strict mode.",
        url: "https://steamroller.asymmetric-effort.com",
        codeRepository: "https://github.com/asymmetric-effort/steamroller",
        programmingLanguage: "TypeScript",
        license: "https://opensource.org/licenses/MIT",
        author: {
          "@type": "Organization",
          name: "Asymmetric Effort, LLC",
        },
      },
    }),
    specifyJsNoscriptPlugin({
      title: "Steamroller",
      description:
        "A TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, single-stream zstd delivery, safety guards, and strict mode.",
      sections: [
        {
          id: "home",
          title: "Home",
          html: "<h1>Steamroller</h1><p>A TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, single-stream zstd delivery, safety guards, and strict mode.</p><h2>Installation</h2><pre><code>bun add @asymmetric-effort/steamroller</code></pre>",
        },
        {
          id: "features",
          title: "Features",
          html: "<h2>Features</h2><ul><li>TypeScript-only input</li><li>Zstd single-stream delivery at 64 kbps</li><li>Safety guards (number, bounds, error handling)</li><li>Strict mode</li><li>Statement-level tree-shaking</li><li>Load planner with priority hints</li><li>Structured diagnostics</li><li>Watch mode with incremental rebuilds</li></ul>",
        },
        {
          id: "cli",
          title: "CLI",
          html: "<h2>CLI Usage</h2><pre><code>steamroller src/main.ts --file dist/bundle.js --format es</code></pre>",
        },
        {
          id: "api",
          title: "API",
          html: '<h2>JavaScript API</h2><pre><code>import { rollup } from "@asymmetric-effort/steamroller";</code></pre>',
        },
      ],
      copyright: "MIT License (c) 2026 Asymmetric Effort, LLC",
    }),
  ],
  define: {
    __STEAMROLLER_VERSION__: JSON.stringify(STEAMROLLER_VERSION),
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
