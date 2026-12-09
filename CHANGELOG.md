# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Removed

- CommonJS, UMD, AMD and SystemJS output formats — only ES module and IIFE remain (E14.1)
- Syntax downleveling for older browsers — modern syntax passes through unchanged (E14.2)
- Vue and Svelte plugins — projects use Vite plugins through compatibility layer (E14.3)
- Native Rust accelerator scaffolding — TypeScript parser, minifier and resolver called directly (E14.4)
- `@types/node` — replaced with `bun-types` (E1.2)
- `package-lock.json` — Bun is the only package manager (E1.1)

### Changed

- Package engine requirement: Node >= 24 → Bun >= 1.0.0 (E1.1)
- Package description updated to match spec
- All npm/npx references replaced with bun (E1.1)
- CONTRIBUTING.md rewritten with bun commands and dependency table (E1.2)
- README.md rewritten against the spec — no longer claims Rollup drop-in status
- PLAN.md replaced with pointer to GitHub roadmap (#354)
- GapAnalysis.md removed (superseded by roadmap issues)

### Added

- Golden-output, reproducibility and size-meter test harnesses (E1.4)
- `bun-types` for TypeScript type definitions (E1.2)
- Build API: `banner`, `alias`, and `splitting`/`chunkNames` options (v0.2.7)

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
