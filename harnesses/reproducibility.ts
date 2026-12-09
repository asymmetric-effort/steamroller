/**
 * @module harnesses/reproducibility
 * @description Reproducibility test harness. Builds the same input twice
 * with the same seed and asserts the outputs are byte-identical. Fails
 * with a clear message showing the first mismatch.
 */

/** Result of a reproducibility check. */
export interface ReproducibilityResult {
  /** Whether the two builds produced identical output. */
  readonly passed: boolean;
  /** Output from the first build. */
  readonly firstBuild: Uint8Array;
  /** Output from the second build. */
  readonly secondBuild: Uint8Array;
  /** Human-readable message. */
  readonly message: string;
  /** Byte offset of the first mismatch, or -1 if identical. */
  readonly firstMismatch: number;
}

/**
 * Format a byte value as a hex string for display.
 */
const hexByte = (b: number): string => `0x${b.toString(16).padStart(2, "0")}`;

/**
 * Compare two build outputs for byte-level identity.
 *
 * @param firstBuild - Output bytes from the first build.
 * @param secondBuild - Output bytes from the second build.
 * @returns A ReproducibilityResult with pass/fail and mismatch details.
 */
export const checkReproducibility = (
  firstBuild: Uint8Array,
  secondBuild: Uint8Array,
): ReproducibilityResult => {
  if (firstBuild.length !== secondBuild.length) {
    const offset = Math.min(firstBuild.length, secondBuild.length);
    return {
      passed: false,
      firstBuild,
      secondBuild,
      message:
        `Reproducibility check failed: different lengths.\n` +
        `  First build:  ${firstBuild.length} bytes\n` +
        `  Second build: ${secondBuild.length} bytes\n` +
        `  Divergence at byte offset ${offset}`,
      firstMismatch: offset,
    };
  }

  for (let i = 0; i < firstBuild.length; i++) {
    if (firstBuild[i] !== secondBuild[i]) {
      return {
        passed: false,
        firstBuild,
        secondBuild,
        message:
          `Reproducibility check failed: byte mismatch.\n` +
          `  Both builds: ${firstBuild.length} bytes\n` +
          `  First mismatch at byte offset ${i}: ` +
          `first=${hexByte(firstBuild[i])}, second=${hexByte(secondBuild[i])}`,
        firstMismatch: i,
      };
    }
  }

  return {
    passed: true,
    firstBuild,
    secondBuild,
    message: `Reproducibility check passed: ${firstBuild.length} bytes, identical`,
    firstMismatch: -1,
  };
};
