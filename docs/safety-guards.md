# Safety Guards

Steamroller includes built-in safety guards that detect and prevent common runtime errors
at build time or by injecting lightweight runtime checks.

## Number Guards

The `__sr_checkNum()` guard prevents `NaN` propagation and integer overflow:

- Division by zero detection (literal `0/0` or `n/0`)
- `NaN` checks on arithmetic results
- Integer context validation

Configuration: Enabled by default. Guards are inserted during the transform phase and
can be stripped in production via `stripGuards()`.

## Array Bounds Guards

The `__sr_checkBounds()` guard prevents out-of-bounds array access:

- Negative index detection (`index < 0`)
- Length overflow detection (`index >= arr.length`)
- Build-time detection of literal out-of-bounds access

## Error Handling Diagnostics

Build-time detection of error handling anti-patterns:

- **Empty catch blocks** — Silently swallowed errors
- **Non-Error throw** — Throwing non-Error values (`throw "string"`)
- **Return in finally** — Control flow corruption
- **Throw in finally** — Overridden exception

## Guard Lifecycle

1. `insertGuards(program, context)` — Adds guards during build
2. `generateAutoProofs()` — Auto-proves safe patterns (e.g., for-loop bounds)
3. `stripGuards(program)` — Removes guards from production output (optional)

## Proof Context

The `ProofContext` framework tracks proven-safe patterns:

- For-loop bounds are automatically proven safe
- Array.prototype callbacks (map, filter, forEach) have proven indices
- Literal division with non-zero divisor is proven safe
