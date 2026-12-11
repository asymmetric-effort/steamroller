/**
 * @module build/manifest
 * @description Build manifest writer. After a successful build, writes a
 * manifest file recording the winning optimization seed, build timestamp,
 * steamroller version, and output file hashes.
 *
 * The manifest is never included in the shipped output stream — it's a
 * developer-side artifact for reproducible builds and debugging.
 */

import { createHash } from "node:crypto";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";

/** The structure of the build manifest JSON. */
export interface BuildManifest {
  /** The winning optimization seed that produced the smallest output. */
  readonly seed: number;
  /** ISO 8601 timestamp of when the build completed. */
  readonly timestamp: string;
  /** Steamroller version that produced this build. */
  readonly version: string;
  /** List of output files with their content hashes. */
  readonly outputs: ReadonlyArray<{
    readonly path: string;
    readonly hash: string;
  }>;
}

/**
 * Compute a SHA-256 hash of content.
 */
export const hashContent = (content: string): string => {
  return createHash("sha256").update(content, "utf-8").digest("hex");
};

/**
 * Write the build manifest to disk.
 *
 * @param manifestPath - Absolute path for the manifest file.
 * @param seed - The winning optimization seed.
 * @param version - Steamroller version string.
 * @param outputs - Map of output file paths to their content.
 * @param outputDir - The output directory (used for relative paths).
 */
export const writeBuildManifest = (
  manifestPath: string,
  seed: number,
  version: string,
  outputs: ReadonlyArray<{ path: string; content: string }>,
  outputDir: string,
): BuildManifest => {
  const manifest: BuildManifest = {
    seed,
    timestamp: new Date().toISOString(),
    version,
    outputs: outputs.map((o) => ({
      path: relative(outputDir, o.path),
      hash: hashContent(o.content),
    })),
  };

  // Ensure the directory exists
  const dir = dirname(manifestPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

  return manifest;
};

/**
 * Read and parse a build manifest from disk.
 *
 * @param manifestPath - Path to the manifest file.
 * @returns The parsed manifest, or null if the file doesn't exist.
 */
export const readBuildManifest = (
  manifestPath: string,
): BuildManifest | null => {
  try {
    const { readFileSync } = require("node:fs");
    const content = readFileSync(manifestPath, "utf-8");
    return JSON.parse(content) as BuildManifest;
  } catch {
    return null;
  }
};

/**
 * Validate a seed value.
 *
 * @param seed - The seed to validate.
 * @returns True if the seed is a valid non-negative integer.
 */
export const isValidSeed = (seed: unknown): seed is number => {
  return (
    typeof seed === "number" &&
    Number.isFinite(seed) &&
    Number.isInteger(seed) &&
    seed >= 0
  );
};
