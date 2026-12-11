# Load Planner Hints

Steamroller's load planner optimizes delivery order using RFC 9218 priority headers
and configurable budget thresholds.

## Priority Tiers

| Tier     | Priority | Description                                |
| -------- | -------- | ------------------------------------------ |
| Hot-path | `u=1`    | Critical rendering path, loaded first      |
| Shared   | `u=3`    | Dependencies shared across multiple chunks |
| Applets  | `u=5`    | Lazy-loaded features, loaded on demand     |

## Budget Marks

| Mark        | Threshold | Timing Target               |
| ----------- | --------- | --------------------------- |
| Visible     | 8 KB      | First meaningful paint      |
| Interactive | 40 KB     | First user interaction      |
| Lazy        | 80 KB     | Background loading complete |

## Hint Syntax

Hints are configured via `manualChunks` in the output options:

```ts
await bundle.write({
  format: "es",
  dir: "dist",
  manualChunks: {
    vendor: ["react", "react-dom"],
    charts: ["chart.js"],
  },
});
```

The `applyHints()` function in `src/build/developer-hints.ts` maps manual chunks
to priority tiers and emits budget violation warnings.

## Priority Enforcer

The `PriorityEnforcer` in `src/server/priority-enforcer.ts` throttles low-priority
requests when high-priority requests are in flight:

- High-priority: 64 KB chunks, 0ms delay
- Low-priority (during throttle): 1 KB chunks, 50ms delay

## Examples

```ts
import { rollup } from "@asymmetric-effort/steamroller";

const bundle = await rollup({
  input: "src/main.ts",
});

await bundle.write({
  dir: "dist",
  format: "es",
  manualChunks: {
    critical: ["./src/app.ts", "./src/router.ts"],
    vendor: ["react"],
  },
});
```
