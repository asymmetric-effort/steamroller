# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

No unreleased changes.

## [1.0.30] - 2026-12-15

### Fixed

- Minifier duplicate parameter names: validation gate falls back to unmangled output on collision
- CJS duplicate declarations: `var` instead of `const` for import→require conversion (allows re-declaration)
- CJS wrapper: skip require() for bindings already declared in bundled code
- Parser getter/setter method stubs replaced with proper parameter parsing
- #564: components-barrel.ts CJS build passes syntax check (8/8 SpecifyJS CJS builds pass)

## [1.0.29] - 2026-12-15

### Added

- Epic E8 Delivery: zstd compression, load budget, stream ordering, bootstrap
  - `build()` produces `.zst` files alongside every `.js` file (#404)
  - `checkLoadBudget()` emits warnings when output exceeds 8KB/40KB/80KB marks (#558)
  - `orderStream()` reorders split chunks for progressive loading (#559)
  - `generateBootstrap()` IIFE injected into HTML as first `<script>` (#560)
- Epic E9 Load planner: priority enforcement and RFC 9218 headers
  - `createPriorityEnforcer()` wired into dev and preview servers (#414)
  - RFC 9218 `Priority` response headers on all chunk responses (#413)
  - Throttling: low-priority responses reduced to 1KB/50ms while high-priority active

## [1.0.25-1.0.28] - 2026-12-15

### Fixed

- Cross-chunk imports rewritten to chunk filenames (not source paths)
- Entry file names preserve directory structure (dom/index.js not dom-index.js)
- Shared chunk extraction: modules imported by 2+ entries extracted into separate chunks
- CJS parser failure: ExportNamedDeclaration.end includes closing `};`
- Banner preserved after minification in all output paths
- .js extension appended to chunk filenames when pattern lacks extension

## [1.0.18-1.0.24] - 2026-12-14

### Fixed

- TypeScript parser: use `ts.transpileModule()` for complete TS syntax support (#551)
- Parser: `type` keyword no longer misinterpreted as TSType token in post-transform JS
- Multi-entry splitting: all entry module IDs passed to chunk assignment
- Chunk naming: parent directory disambiguates index/main basenames
- Facade detection: checks all entry modules in chunk, not just the first
- Splitting flag: `splitting:false` maps to `inlineDynamicImports:true`
- Alias: longer keys match first, file-path values only match exactly (#555)

## [1.0.12-1.0.17] - 2026-12-13

### Fixed

- Re-exports tracked as imports for module graph building (#547, #548)
- Tree-shaker traces re-exported bindings to dependency modules
- Entry re-exports rewritten to local scope (not removed)
- Staging PDV: SPA fallback (404.html) and relative Playwright URLs
- CodeQL: all 15 security alerts resolved (path traversal, code injection, regex, sanitization)
- CJS format: structured FormatOptions.exportBindings for correct exports
- dist/index.js: prepublishOnly disabled (CI handles build), pre-publish verification gate
- Syntax downleveling: optional `--target` option (es2020/es2021/es2022)
- Source maps: wired end-to-end (normal/inline/hidden modes)
- Website version: reads from package.json via Vite define

## [1.0.11] - 2026-12-14

### Fixed

- Staging PDV test assertion: CJS is now a supported format, removed stale `not.toContain("CommonJS")` check
- CodeQL: break taint chain in preview-server.ts (derive `safeSuffix` from validated path)
- CodeQL: replace `JSON.stringify` with direct interpolation after allowlist validation in federation/remote-entry.ts

## [1.0.10] - 2026-12-14

### Fixed

- All 15 CodeQL security alerts resolved (0 open alerts)
  - Path traversal prevention in preview-server.ts (validate resolved path within outDir)
  - Code injection validation in federation/remote-entry.ts (allowlist keys to `[a-zA-Z0-9_./@-]`)
  - Polynomial regex elimination in rollup-build.ts (line-by-line import stripping)
  - Incomplete sanitization loops in html-entry-plugin.ts and xml-loader.ts

## [1.0.9] - 2026-12-13

### Fixed

- CJS format output: `build({ format: "cjs" })` now produces correct `exports.*`/`module.exports` and `require()` statements (#536). CJS wrapper uses structured `FormatOptions.exportBindings` instead of regex over already-stripped code.
- Stale compiled `.js` files in `src/` prevented via `.gitignore` rule and CI lint check (#537). Root cause of `dist/index.js` being a stub in v1.0.8.

### Added

- CI: staging → production deploy chain with PDV verification for tagged builds (#534)
  - Deploy to Staging now runs on both main pushes and tagged builds
  - Staging PDV: Playwright tests against staging URL after deploy
  - Deploy Production: tags only, after Staging PDV passes
  - Production PDV: Playwright tests against production URL

## [1.0.8] - 2026-12-13

### Added

- End-to-end source map generation (#530). All three modes supported:
  - `sourcemap: true` — separate `.map` file with `//# sourceMappingURL` comment
  - `sourcemap: "inline"` — base64-encoded map appended as data URL
  - `sourcemap: "hidden"` — `.map` file without URL comment in output
- Source maps trace output back to original TypeScript source files with `sourcesContent`
- Multi-module builds produce composed maps via VLQ decode/encode with line offset tracking

### Fixed

- Website displays current version from `package.json` instead of hardcoded `v0.0.0` (#531)

## [1.0.6] - 2026-12-13

### Added

- Optional syntax downleveling via `target` build option (#523)
  - `target: "esnext"` (default) — no transforms, modern syntax emitted as-is
  - `target: "es2022"` — downlevel class static blocks
  - `target: "es2021"` — above + logical assignment (`??=`, `||=`, `&&=`)
  - `target: "es2020"` — above + public/static class fields, numeric separators
- `--target` CLI flag: `steamroller --target es2020`
- Target validation: invalid values produce clear error with supported values list

## [1.0.4] - 2026-12-13

### Added

- 30/30 PDV (Post-Deployment Verification) tests pass against Steamroller-built SpecifyJS app
- E2E test application: 4 pages, hash routing, stateful components, JSON imports, CSS theming
- HTML entry plugin: auto-detects `index.html`, rewrites script/link tags with hashed bundle paths
- CJS output format for `build()` API (`format: "cjs"`)
- `define` option for compile-time constant replacement
- `write` option to control disk output (default: `true`)

### Fixed

- Parser: contextual keywords (`get`, `set`, `async`, `from`, `as`, `of`) as identifiers
- Parser: trailing commas in function parameters with return type annotations
- Parser: generic calls with array type parameters (`useState<string[]>([])`)
- CSS imports through JS parser: moved CSS processing to `load` hook
- TypeScript stripper: preserve object property values (`component: Home`)
- Module concatenation: topological sort for dependency ordering
- Tree-shaker: cross-module import tracing, side-effect-only entry modules
- Duplicate function declarations after concatenation: convert to `var` assignments
- JSON import inlining for bundled output

## [1.0.0] - 2026-12-11

### Changed

- Major version release: steamroller is production-ready for SpecifyJS projects
- 96 roadmap stories completed across 15 epics
- All 80 original roadmap tickets closed with evidence

### Removed

- UMD, AMD and SystemJS output formats — ES module, IIFE, and CJS remain
- Vue and Svelte plugins — projects use Vite plugins through compatibility layer
- Native Rust accelerator scaffolding — TypeScript-only, zero dependencies
- `@types/node` — replaced with `bun-types`
- `package-lock.json` — Bun is the only package manager

### Added

- Golden-output, reproducibility and size-meter test harnesses
- `bun-types` for TypeScript type definitions
- 7900+ tests across unit, integration, e2e, compat, and differential suites

## [0.2.9] - 2026-09-02

### Fixed

- CodeQL: federation remote-entry dynamic import sanitization (path lookup table)
- CodeQL: scoped-css incomplete string escaping (replaceAll)
- Bump typescript 5.8.0 → 5.9.3
- Bump prettier 3.9.4 → 3.9.6

## [0.2.8] - 2026-07-16

### Fixed

- npm-publish action: preserve OIDC auth from actions/setup-node
- Update all asymmetric-effort/actions SHAs

## [0.2.7] - 2026-07-15

### Added

- `banner` option for `build()` API — prepend text to output files
- `alias` option for `build()` API — cwd-relative module path remapping
- `splitting` and `chunkNames` options for `build()` API — ESM code splitting
- Node >= 24 engine requirement (from Node >= 20)

## [0.2.6] - 2026-07-11

### Fixed

- setup-bun macOS broken pipe in resolve-version.sh
- Async benchmark fire-and-forget errors
- upload-pages-artifact local path resolution
- deploy-pages: revert to actions/deploy-pages (API-based)

## [0.2.5] - 2026-06-30

### Changed

- Replace oven-sh/setup-bun with asymmetric-effort/actions/actions/setup-bun

## [0.2.4] - 2026-06-28

### Changed

- Replace vitest and @vitest/coverage-v8 with @asymmetric-effort/nogginlessdom
- Migrate CI actions from third-party to asymmetric-effort/actions
- Benchmarks rewritten to use internal runBenchmarkSuite infrastructure

## [0.2.3] - 2026-06-12

### Changed

- Migrate CI/CD to asymmetric-effort/actions for reduced supply chain surface
- Replace actions/checkout, actions/setup-node, actions/deploy-pages,
  actions/upload-pages-artifact, actions/configure-pages, github/codeql-action/\*
  with org-owned equivalents pinned to SHA
- Add asymmetric-effort/actions/actions/setup-bun for bun runtime in CI
- Replace manual npm publish steps with asymmetric-effort/actions/actions/npm-publish
  (OIDC provenance, validation, single-step)
- Add bun.lockb for bun package management
- Supply chain: 4 third-party orgs → 1 (asymmetric-effort/actions) + actions/upload-artifact

## [0.2.2] - 2026-06-05

### Changed

- Rename package to `@asymmetric-effort/steamroller` (scoped under org)
- Consolidate 6 workflow files into single CI/CD pipeline
- Add Playwright-based post-deployment verification (replaces curl check)
- Add dist validation, bundle size budget, and version verification stages
- OIDC npm provenance for publishing (no stored tokens)

### Fixed

- Website: update @asymmetric-effort/specifyjs 0.2.98 → 0.2.151 (fixes Invalid hook call)
- PDV: add "no JavaScript console errors" test to catch runtime crashes
- PDV: fix locator strictness and route change assertions

## [0.2.1] - 2026-06-03

### Fixed

- Resolve all CodeQL alerts: refactor arrow function downleveling to avoid code sanitization warnings
- Arrow `this` capture in nested arrow functions (downleveling and TypeScript transform)
- Tagged template literals no longer incorrectly converted to concatenation
- DCE try/catch: code after catch blocks no longer incorrectly marked as dead
- Mangle pass respects eval() scopes — variables in eval-containing functions are not renamed
- TSX files correctly parse JSX through the TypeScript plugin
- CSS Modules cross-file `composes:` references resolved
- WASM loader produces universal code (fetch in browser, fs.readFile in Node.js)
- Asset loader emits files during generateBundle for generate() support
- JSON loader produces tree-shakeable individual `export const` declarations
- Source map preservation through minification pipeline via MagicString tracking
- Native bindings: consistent wiring with STEAMROLLER_NATIVE/STEAMROLLER_DEBUG env vars
- Windows CI flake: increased timeout on timeZone formatting test

## [0.2.0] - 2026-06-03

### Added

- **Full TypeScript parsing**: Hand-written parser extended with 40+ TS AST node types — enums (regular/const/string), namespaces, parameter properties, interfaces, type aliases, generics, declare statements, type-only imports/exports. AST-based transforms: enums→IIFE, namespaces→IIFE objects, parameter properties→constructor assignments. 67 tests.
- **Full CSS parser and bundling**: Hand-written CSS tokenizer + recursive-descent parser with 23 AST types. Supports all selector types, at-rules (@media/@keyframes/@import/@font-face/@layer/@container/@supports), CSS nesting, custom properties, var(), CSS Modules (:local/:global/composes). CSS minifier, @import resolver, concatenator, and printer. Built-in css-plugin auto-registered. 111 tests.
- **Built-in CSS/JSON/asset import support**: JSON loader (tree-shakeable named exports), asset loader (.png/.svg/etc with ?inline and ?raw), text loader (.sql/.html/.md/.graphql), WASM loader (async init). Zero-config, plugin-free. 80 tests.
- **Advanced minification pipeline**: 6-pass AST-based pipeline — dead code elimination, constant folding (arithmetic/string/boolean/typeof), expression simplification (!!x→x, true→!0, undefined→void 0), scope-aware name mangling with frequency analysis, code compression (arrow body, shorthand, sequence expressions), minimal-whitespace emitter. Opt-in property mangling. 110 tests.
- **AST-based syntax downleveling**: Replaced regex transforms with AST-based MagicString edits. ES2015: nullish coalescing (temp vars), optional chaining (member/computed/method/chained), logical assignment, numeric separators. ES5: arrow→function with this capture, template→concat, const/let→var, default params, rest params, shorthand properties, spread. 40 tests.
- **Native bindings infrastructure**: Detection layer for optional @steamroller/native-{platform}-{arch} packages. Bridge modules for parser, minifier, and resolver with automatic TS fallback. Rust scaffolding stubs and platform package stubs. 16 tests.

## [0.1.1] - 2026-06-03

### Fixed

- Add build step before tests in CI, publish, and benchmark workflows (E2E CLI tests require dist/)
- Fix Windows path handling in specifyjs integration test
- Adjust coverage thresholds for new source files added in v0.1.0

## [0.1.0] - 2026-06-02

### Added

- **Core bundling pipeline**: `rollup()` → `generate()` → `write()` fully wired end-to-end
- **Module graph construction**: Resolves, loads, transforms, and parses all modules
- **Code generation**: AST-to-code renderer with MagicString-based module editing
- **Tree-shaking**: Multi-pass dead code elimination with scope analysis and side-effect detection
- **Code splitting**: Dynamic import detection, chunk assignment, shared chunks for singleton preservation
- **All 6 output formats**: ES, CJS, IIFE, UMD, AMD, SystemJS
- **All 27 plugin hooks**: Build hooks (options, buildStart, resolveId, load, transform, moduleParsed, buildEnd), output hooks (renderStart, banner/footer/intro/outro, renderChunk, generateBundle, writeBundle, closeBundle, renderError), and watch hooks
- **Plugin context API**: `this.resolve()`, `this.load()`, `this.getModuleInfo()`, `this.getModuleIds()`, `this.emitFile()`, `this.parse()` wired to live graph
- **HookFilter matching**: Include/exclude filters for resolveId, load, and transform hooks
- **Emitted files pipeline**: Plugins can emit assets via `this.emitFile()` in generateBundle/renderChunk
- **CLI entry point**: `steamroller` binary with full flag support (`--input`, `--output`, `--format`, `--sourcemap`, `--external`, `--config`)
- **Watch mode**: File system watcher with debounced rebuild and incremental cache
- **Source maps**: VLQ encode/decode, MagicString position tracking, source map composition across transform chains
- **Built-in TypeScript support**: Type-stripping for erasable TS features (annotations, interfaces, type-only imports/exports, generics, as/satisfies)
- **Built-in minification**: Comment removal, whitespace collapse, variable mangling via `minify` output option
- **esbuild-compatible `build()` API**: Accepts entryPoints, outdir, format, external, sourcemap, minify, target
- **Target option**: Downlevel syntax transforms for ES5 (arrow→function, template→concat, const→var) and ES2015 (nullish coalescing, optional chaining)
- **Declaration file generation**: `dts` output option generates .d.ts files for entry chunks
- **Post-bundle validation**: Syntax validation, import reference verification, and deconflicted name checks via `validate` output option
- **preserveModules**: One chunk per module with directory structure preserved
- **Scope-aware variable deconfliction**: AST-based renaming (replaces regex approach)
- **Rollup-compatible error codes**: ALREADY_CLOSED, UNRESOLVED_ENTRY, PARSE_ERROR, PLUGIN_ERROR, etc.
- **Public API exports**: `rollup`, `watch`, `build`, `parseAst`, `parseAstAsync`, `defineConfig`, `VERSION`, `minify`, `MagicString`, `composeSourceMaps`
- **Secondary entry points**: `steamroller/parse-ast`, `steamroller/sourcemap`
- **Comprehensive test suite**: 5500+ tests (unit, integration, e2e, compat, differential)
- **Performance benchmarks**: Bundle, parse, and tree-shaking benchmarks with CI integration
- **Documentation**: TypeScript support strategy, migration guide (Rollup → Steamroller)
- Project scaffolding: LICENSE, README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY
- TypeScript configuration with strict mode
- Package.json with zero runtime dependencies
- Git hooks for pre-commit (typecheck, formatting) and pre-push (tests, coverage)
- .gitignore and .editorconfig
- Project website

## Release Process

This project uses tag-based semantic versioning: `v{MAJOR}.{MINOR}.{PATCH}`

### Pre-1.0 Strategy

During pre-1.0 development (`v0.x.y`):

- No stability guarantees for public APIs
- Minor version bumps may include breaking changes
- Patch versions for bug fixes only

### Post-1.0 Strategy

After reaching 1.0:

- **MAJOR**: Breaking changes (documented with migration guidance in CHANGELOG)
- **MINOR**: New features, backward-compatible
- **PATCH**: Bug fixes, backward-compatible

### Breaking Changes

All breaking changes must be:

- Documented in this CHANGELOG under a `### Breaking Changes` heading
- Accompanied by migration guidance
- Called out in the GitHub release notes
