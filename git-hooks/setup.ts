#!/usr/bin/env bun
/**
 * Set up git hooks by configuring git to use the git-hooks/ directory.
 * Run once after clone: `bun run git-hooks/setup.ts`
 */

import { execSync } from "node:child_process";
import { resolve, dirname } from "node:path";

const repoRoot = resolve(dirname(import.meta.path), "..");
execSync(`git -C "${repoRoot}" config core.hooksPath git-hooks`);
process.stdout.write("Git hooks configured: core.hooksPath = git-hooks\n");
