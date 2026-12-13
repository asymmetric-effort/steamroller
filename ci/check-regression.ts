#!/usr/bin/env bun
/**
 * Compare two benchmark result JSON files and alert on >10% regression.
 * Usage: bun run ci/check-regression.ts <baseline.json> <current.json>
 */

import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args.length !== 2) {
  process.stderr.write(
    "Usage: bun run ci/check-regression.ts <baseline.json> <current.json>\n",
  );
  process.exit(1);
}

const baseline = JSON.parse(readFileSync(args[0], "utf8"));
const current = JSON.parse(readFileSync(args[1], "utf8"));
const THRESHOLD = 10;
let failed = false;

process.stdout.write(
  `Comparing benchmarks (threshold: ${THRESHOLD}% regression)\n`,
);
process.stdout.write(`  Baseline: ${args[0]}\n`);
process.stdout.write(`  Current:  ${args[1]}\n\n`);

for (const metric of ["parse", "bundle", "render"]) {
  const baseVal = baseline[metric] ?? 0;
  const currVal = current[metric] ?? 0;

  if (baseVal === 0) {
    process.stdout.write(`  ${metric}: no baseline — skipping\n`);
    continue;
  }

  const pctChange = ((currVal - baseVal) / baseVal) * 100;
  process.stdout.write(
    `  ${metric}: ${baseVal}ms -> ${currVal}ms (${pctChange.toFixed(2)}%)\n`,
  );

  if (pctChange > THRESHOLD) {
    process.stdout.write(
      `  \x1b[33m⚠ REGRESSION: ${metric} regressed by ${pctChange.toFixed(2)}% (threshold: ${THRESHOLD}%)\x1b[0m\n`,
    );
    failed = true;
  }
}

process.stdout.write("\n");
if (failed) {
  process.stdout.write("FAIL: Performance regression detected\n");
  process.exit(1);
} else {
  process.stdout.write("PASS: No significant regressions\n");
}
