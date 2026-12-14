<p align="center">
  <img src="logo.png" alt="Steamroller" width="128" height="128">
</p>

<h1 align="center">Steamroller</h1>

<p align="center">
  A zero-dependency, TypeScript-only optimizer and bundler for <a href="https://github.com/asymmetric-effort/specifyjs">SpecifyJS</a>.
</p>

## Overview

Steamroller turns a TypeScript SpecifyJS application into an optimized browser artifact. It provides feature parity with esbuild, Rollup and Vite so a SpecifyJS project never needs to install any of them.

### Key features

- **TypeScript-only input** — parses TypeScript and TSX directly, no JavaScript
- **ES module, IIFE, and CommonJS output** — all three formats SpecifyJS needs
- **Zero runtime dependencies** — the entire bundler is self-contained
- **Source maps** — separate, inline, or hidden modes with multi-module composition
- **Syntax downleveling** — optional `target` option (es2020, es2021, es2022, esnext)
- **esbuild-compatible `build()` API** — with banner, alias, code splitting, define, and sourcemap support
- **Rollup-compatible `rollup()` API** — with plugins, tree-shaking and code generation
- **Built-in asset support** — JSX/TSX, CSS (modules, Sass, Less, PostCSS), SVG inlining, JSON, images, fonts
- **Dev server with HMR** — HTTPS, watch mode with incremental rebuilds
- **Vite plugin compatibility** — run existing Vite plugins through the compatibility layer

## Install

```bash
bun add @asymmetric-effort/steamroller
```

## Quick start

```typescript
import { build } from "@asymmetric-effort/steamroller";

const result = await build({
  entryPoints: ["src/index.ts"],
  outdir: "dist",
  format: "esm",
  splitting: true,
  banner: { js: "/* (c) 2025-2026 Asymmetric Effort, LLC */" },
});
```

## API

### `build(options)` — esbuild-compatible

```typescript
import { build } from "@asymmetric-effort/steamroller";

await build({
  entryPoints: ["src/index.ts"],
  outdir: "dist",
  format: "esm", // "esm", "iife", or "cjs"
  bundle: true,
  minify: true,
  sourcemap: true, // true, "inline", or "hidden"
  target: "es2020", // "esnext" (default), "es2022", "es2021", "es2020"
  splitting: true, // ESM code splitting
  chunkNames: "chunks/[name]-[hash]",
  banner: { js: "/* copyright */" },
  alias: { mylib: "./src/index.ts" },
  define: { "process.env.NODE_ENV": '"production"' },
  external: ["node:fs"],
});
```

### `rollup(options)` — Rollup-compatible

```typescript
import { rollup } from "@asymmetric-effort/steamroller";

const bundle = await rollup({
  input: "src/index.ts",
  treeshake: true,
});

const { output } = await bundle.generate({
  format: "es",
  sourcemap: true,
});

await bundle.close();
```

## Status

**Production-ready for SpecifyJS projects.** ES module, IIFE, and CommonJS output with source maps, syntax downleveling, tree-shaking, code splitting, minification, and a full dev server. The bundler passes 7900+ tests including end-to-end PDV verification against a live SpecifyJS application.

See the [changelog](CHANGELOG.md) for release history.

## License

MIT — see [LICENSE](LICENSE).
