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
- **ES module and IIFE output** — the two formats SpecifyJS needs
- **Zero runtime dependencies** — the entire bundler is self-contained
- **esbuild-compatible `build()` API** — with banner, alias and code splitting support
- **Rollup-compatible `rollup()` API** — with plugins, tree-shaking and code generation
- **Built-in asset support** — JSX/TSX, CSS, SVG inlining, JSON, and more (planned)
- **Dev server, HMR and watch mode** (planned)
- **Safety guards** — runtime checks where types can't prove safety (planned)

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
  format: "esm", // "esm" or "iife"
  bundle: true,
  minify: true,
  sourcemap: true,
  splitting: true, // ESM code splitting
  chunkNames: "chunks/[name]-[hash]",
  banner: { js: "/* copyright */" },
  alias: { mylib: "./src/index.ts" },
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

**Under active development.** The build and rollup APIs work for ES module and IIFE output. The roadmap covers the remaining features: type checking, optimization, safety guards, delivery, dev server, plugin APIs, diagnostics, and documentation.

See the [roadmap](https://github.com/asymmetric-effort/steamroller/issues/354) for the full plan.

## License

MIT — see [LICENSE](LICENSE).
