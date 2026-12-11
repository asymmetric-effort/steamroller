# Strict Mode

Steamroller's strict mode enforces additional safety checks at build time, catching patterns
that could lead to runtime errors or unexpected behavior.

## Enabling Strict Mode

```ts
import { rollup } from "@asymmetric-effort/steamroller";

const bundle = await rollup({
  input: "src/main.ts",
  strict: true,
});
```

Or via CLI:

```bash
steamroller src/main.ts --strict
```

## What Strict Mode Checks

- **`any` type usage** — Flags explicit `any` annotations (code `STRICT_ANY`)
- **Type assertions** — Flags `as` casts that bypass type safety (code `STRICT_CAST`)
- **Non-null assertions** — Flags `!` postfix assertions (code `STRICT_NON_NULL_ASSERTION`)
- **`@ts-ignore` comments** — Flags suppressed type errors (code `STRICT_TS_IGNORE`)
- **Unchecked indexing** — Flags bracket access without bounds verification (code `STRICT_UNCHECKED`)

## Configuration

When `strictDeprecations` is enabled, deprecated options throw errors instead of warnings.

## Error Messages

Each strict mode violation includes:

- **What**: The pattern that was detected
- **Where**: File path, line, and column
- **Why**: The safety risk
- **Fix**: How to resolve the violation
