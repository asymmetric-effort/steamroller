/**
 * @module build/zstd-decoder
 * @description Test-only zstd decoder. Decompresses zstd frames produced by
 * the encoder. NOT shipped in dist/ — used only for round-trip testing.
 *
 * Supports Raw and RLE block types (the types our encoder produces).
 */

/** Zstd magic number bytes */
const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd];

/**
 * Decode a zstd-compressed frame back to the original bytes.
 *
 * @param input - The zstd-compressed data.
 * @returns The decompressed data.
 * @throws {Error} If the input is not valid zstd or uses unsupported features.
 */
export const zstdDecode = (input: Uint8Array): Uint8Array => {
  if (input.length < 4) {
    throw new Error("Invalid zstd frame: too short for magic number");
  }

  // Verify magic number
  for (let i = 0; i < 4; i++) {
    if (input[i] !== ZSTD_MAGIC[i]) {
      throw new Error(
        `Invalid zstd magic number: expected 0xFD2FB528, got 0x${Array.from(
          input.subarray(0, 4),
        )
          .map((b) => b.toString(16).padStart(2, "0"))
          .reverse()
          .join("")}`,
      );
    }
  }

  let pos = 4; // past magic

  // Parse frame header descriptor
  if (pos >= input.length) {
    throw new Error("Invalid zstd frame: truncated frame header");
  }
  const descriptor = input[pos++];

  const fcsFlag = (descriptor >> 6) & 0x3;
  const singleSegment = (descriptor >> 5) & 0x1;
  const contentChecksum = (descriptor >> 2) & 0x1;
  const dictIdFlag = descriptor & 0x3;

  // Skip Window_Descriptor if not single segment
  if (!singleSegment) {
    pos++; // skip window descriptor
  }

  // Skip Dictionary_ID
  const dictIdSizes = [0, 1, 2, 4];
  pos += dictIdSizes[dictIdFlag];

  // Read Frame_Content_Size
  let contentSize = 0;
  if (singleSegment && fcsFlag === 0) {
    // 1-byte FCS
    if (pos >= input.length) throw new Error("Truncated FCS");
    contentSize = input[pos++];
  } else {
    const fcsSizes = [0, 2, 4, 8];
    const fcsSize = fcsSizes[fcsFlag];
    if (fcsSize === 2) {
      contentSize = input[pos] | (input[pos + 1] << 8);
      contentSize += 256;
      pos += 2;
    } else if (fcsSize === 4) {
      contentSize =
        input[pos] |
        (input[pos + 1] << 8) |
        (input[pos + 2] << 16) |
        ((input[pos + 3] << 24) >>> 0);
      pos += 4;
    } else if (fcsSize === 8) {
      const lo =
        input[pos] |
        (input[pos + 1] << 8) |
        (input[pos + 2] << 16) |
        ((input[pos + 3] << 24) >>> 0);
      const hi =
        input[pos + 4] |
        (input[pos + 5] << 8) |
        (input[pos + 6] << 16) |
        ((input[pos + 7] << 24) >>> 0);
      contentSize = lo + hi * 0x100000000;
      pos += 8;
    }
  }

  // Decode blocks
  const output = new Uint8Array(contentSize);
  let outPos = 0;

  while (pos < input.length) {
    if (pos + 3 > input.length) {
      throw new Error("Truncated block header");
    }

    const bh = input[pos] | (input[pos + 1] << 8) | (input[pos + 2] << 16);
    pos += 3;

    const isLast = bh & 0x1;
    const blockType = (bh >> 1) & 0x3;
    const blockSize = (bh >> 3) & 0x1fffff;

    if (blockType === 0) {
      // Raw block
      if (pos + blockSize > input.length) {
        throw new Error(
          `Truncated raw block: need ${blockSize} bytes at offset ${pos}, have ${input.length - pos}`,
        );
      }
      output.set(input.subarray(pos, pos + blockSize), outPos);
      outPos += blockSize;
      pos += blockSize;
    } else if (blockType === 1) {
      // RLE block
      if (pos >= input.length) {
        throw new Error("Truncated RLE block: missing byte value");
      }
      const byte = input[pos++];
      output.fill(byte, outPos, outPos + blockSize);
      outPos += blockSize;
    } else if (blockType === 2) {
      throw new Error(
        "Compressed blocks are not supported by this test decoder",
      );
    } else {
      throw new Error(`Reserved block type ${blockType}`);
    }

    if (isLast) break;
  }

  return output.subarray(0, outPos);
};
