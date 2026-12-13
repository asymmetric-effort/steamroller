#!/usr/bin/env bun
/**
 * Checks that no shell (.sh, .bash, .zsh) or Python (.py) scripts exist
 * in the repository. All scripting in this repo must be Bun + TypeScript.
 *
 * Used by: pre-commit hook, CI lint stage.
 * Exit code: 0 if clean, 1 if violations found.
 */

import { readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const BLOCKED_EXTENSIONS = new Set([".sh", ".bash", ".zsh", ".py", ".pyw"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "coverage"]);

const violations: string[] = [];

function scan(dir: string): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      scan(fullPath);
    } else {
      const ext = extname(entry).toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        violations.push(fullPath);
      }
    }
  }
}

scan(process.cwd());

if (violations.length > 0) {
  process.stderr.write(
    "\x1b[31mError: Shell and Python scripts are not allowed in this repo.\x1b[0m\n",
  );
  process.stderr.write(
    "Shell and Python scripts should be re-written as bun+typescript in this repo.\n\n",
  );
  for (const v of violations) {
    process.stderr.write(`  \x1b[33m${v}\x1b[0m\n`);
  }
  process.stderr.write(`\n${violations.length} violation(s) found.\n`);
  process.exit(1);
}

process.stdout.write("No shell or Python scripts found.\n");
