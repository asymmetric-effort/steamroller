/**
 * @module harnesses/size-meter
 * @description Size-meter test harness. Measures the compressed size of
 * build output and asserts it stays within a threshold. Reports actual
 * size in bytes.
 *
 * Uses gzip compression as a proxy for compressed size since zstd is
 * not yet built (E8.1). Will switch to zstd when available.
 */

import { gzipSync } from "node:zlib";

/** Result of a size measurement. */
export interface SizeMeterResult {
  /** Whether the size is within the threshold. */
  readonly passed: boolean;
  /** The raw (uncompressed) size in bytes. */
  readonly rawSize: number;
  /** The compressed size in bytes. */
  readonly compressedSize: number;
  /** The maximum allowed compressed size, or undefined if no threshold. */
  readonly threshold: number | undefined;
  /** Human-readable message. */
  readonly message: string;
}

/**
 * Measure the compressed size of output bytes and optionally check
 * against a maximum threshold.
 *
 * @param output - The build output bytes to measure.
 * @param maxCompressedBytes - Optional maximum compressed size in bytes.
 *   If provided and exceeded, the result will have passed=false.
 * @returns A SizeMeterResult with size details and pass/fail status.
 */
export const measureSize = (
  output: Uint8Array,
  maxCompressedBytes?: number,
): SizeMeterResult => {
  const rawSize = output.length;
  const compressed = gzipSync(Buffer.from(output), { level: 9 });
  const compressedSize = compressed.length;

  if (maxCompressedBytes !== undefined && compressedSize > maxCompressedBytes) {
    return {
      passed: false,
      rawSize,
      compressedSize,
      threshold: maxCompressedBytes,
      message:
        `Size budget exceeded:\n` +
        `  Raw size:        ${rawSize} bytes\n` +
        `  Compressed size: ${compressedSize} bytes\n` +
        `  Threshold:       ${maxCompressedBytes} bytes\n` +
        `  Over budget by:  ${compressedSize - maxCompressedBytes} bytes`,
    };
  }

  return {
    passed: true,
    rawSize,
    compressedSize,
    threshold: maxCompressedBytes,
    message:
      `Size check passed:\n` +
      `  Raw size:        ${rawSize} bytes\n` +
      `  Compressed size: ${compressedSize} bytes` +
      (maxCompressedBytes !== undefined
        ? `\n  Threshold:       ${maxCompressedBytes} bytes (${maxCompressedBytes - compressedSize} bytes remaining)`
        : ""),
  };
};
