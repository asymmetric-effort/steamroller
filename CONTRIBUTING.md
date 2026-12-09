# Contributing to Steamroller

Thank you for your interest in contributing to Steamroller.

## Getting Started

1. Fork the repository
2. Clone your fork: `git clone git@github.com:YOUR_USERNAME/steamroller.git`
3. Install dependencies: `bun install`
4. Run tests: `bun run test`

## Development Workflow

```bash
bun run typecheck     # TypeScript strict mode check
bun run lint          # Prettier formatting check
bun run test          # Run unit/integration/e2e/compat tests
bun run build         # Production build
bun run benchmark     # Run benchmarks
bun run format        # Auto-fix formatting
```

## Before Submitting a PR

All of these must pass:

1. **TypeScript typecheck** — `bun run typecheck` (zero errors)
2. **Prettier** — `bun run lint` (zero issues)
3. **Tests** — `bun run test` (zero failures)
4. **Coverage** — >=98% statements/lines/functions/branches

## Definition of Done

All feature work must include:

- > =98% test coverage (happy and sad paths)
- Unit, integration, and e2e tests
- Documentation for public APIs
- All linters pass
- All tests pass

See https://coding-standards.asymmetric-effort.com for full reference.

## Dependencies

Steamroller has zero runtime dependencies. Development dependencies are:

| Package                            | Version | Reason                                                                                                      | License    |
| ---------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- | ---------- |
| `@asymmetric-effort/nogginlessdom` | 0.0.44  | Test framework with DOM simulation, mocking, and fake timers. First-party (Asymmetric Effort).              | MIT        |
| `bun-types`                        | ^1.4.5  | TypeScript type definitions for the Bun runtime. Replaces `@types/node` since the project runs only on Bun. | MIT        |
| `prettier`                         | ^3.9.6  | Code formatting. Enforces consistent style across the codebase.                                             | MIT        |
| `typescript`                       | ^5.9.3  | TypeScript compiler for type checking and declaration generation.                                           | Apache-2.0 |

A dependency is replaced by project code only where writing the code is easier than keeping it.

## CI Thresholds

CI thresholds are defined in `ci/thresholds.json` — not inline in the workflow YAML. To read or change them:

### Bundle Size Budget

- **`bundleSize.maxTotalBytes`** (5,242,880 = 5MB): Maximum total size of `dist/`.
- **`bundleSize.maxGzipIndexBytes`** (524,288 = 512KB): Maximum gzipped size of `dist/index.js`.

If a PR exceeds either limit, the "Bundle Size Budget" CI job fails with a message showing the actual size, the threshold, and the config file location.

### Dist Validation

- **`distValidation.requiredExports`**: Symbols that must be exported from `dist/index.js` (e.g., `rollup`, `build`, `VERSION`).
- **`distValidation.requiredEntryPoints`**: Files that must exist in `dist/` after build (e.g., `dist/cli/main.js`).

If an export or file is missing, the "Dist Validation" CI job fails.

### Benchmarks

Benchmarks run with `continue-on-error` and do not block releases. No regression threshold is enforced yet.

### Changing a threshold

1. Edit `ci/thresholds.json`.
2. Justify the change in your PR description.
3. The CI workflow reads the config at runtime — no YAML changes needed.

## Code Style

- TypeScript strict mode
- No `any` types unless documented
- `const` over `let`, never `var`
- Named exports over default exports
- Zero runtime dependencies

## Commit Messages

Use conventional commits:

- `feat:` — new feature
- `fix:` — bug fix
- `test:` — test additions
- `docs:` — documentation
- `refactor:` — code restructuring
- `perf:` — performance improvement
- `chore:` — tooling, CI, etc.

## Intellectual Property

- All code must be original work or MIT-compatible
- Do not copy code from other projects without license verification
- All algorithms implemented from original understanding

## Security

- Report vulnerabilities to security@asymmetric-effort.com
- See SECURITY.md for details
