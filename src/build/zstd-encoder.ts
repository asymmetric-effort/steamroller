/**
 * @module build/zstd-encoder
 * @description Zero-dependency TypeScript zstd encoder. Produces valid standard
 * zstd frames (magic number 0xFD2FB528, no custom dictionary).
 *
 * This encoder uses zstd's "raw/uncompressed" block type for simplicity and
 * correctness, with optional RLE blocks for repeated data. The output is
 * valid standard zstd that any conforming decoder (browser DecompressionStream,
 * zstd CLI, python-zstandard) can decompress.
 *
 * For build-time compression where the priority is correctness and
 * zero-dependency operation over compression ratio, this is sufficient.
 * The stream ordering pass (E8.2) handles compression-friendly data layout.
 */

// ============================================================
// Constants
// ============================================================

/** Zstd magic number: 0xFD2FB528 (little-endian) */
const ZSTD_MAGIC = new Uint8Array([0x28, 0xb5, 0x2f, 0xfd]);

/** Maximum block size (128 KB) */
const MAX_BLOCK_SIZE = 128 * 1024;

/** Block types */
const BLOCK_TYPE_RAW = 0; // Uncompressed
const BLOCK_TYPE_RLE = 1; // Single byte repeated

// ============================================================
// Frame header
// ============================================================

/**
 * Build a zstd frame header.
 *
 * Frame_Header = Frame_Header_Descriptor [Window_Descriptor] [Dictionary_ID] [Frame_Content_Size]
 *
 * We use:
 * - Frame_Header_Descriptor: single content size field, no dictionary, no checksum
 * - Frame_Content_Size: 1, 2, 4, or 8 bytes depending on content size
 */
const buildFrameHeader = (contentSize: number): Uint8Array => {
  // Frame_Header_Descriptor byte:
  // bits 7-6: Frame_Content_Size_flag (determines FCS field size)
  // bit 5: Single_Segment_flag (1 = no Window_Descriptor)
  // bit 4: unused (0)
  // bit 3: reserved (0)
  // bit 2: Content_Checksum_flag (0 = no checksum)
  // bits 1-0: Dictionary_ID_flag (0 = no dictionary)

  if (contentSize <= 255) {
    // FCS_Field_Size = 1 byte (flag = 0, but Single_Segment = 1 means FCS present)
    // When Single_Segment_flag=1 and FCS_Field_Size=0, actual FCS is 1 byte
    const descriptor = 0x20; // Single_Segment=1, FCS_flag=0 → 1-byte FCS
    return new Uint8Array([descriptor, contentSize & 0xff]);
  }

  if (contentSize <= 65535 + 256) {
    // FCS_Field_Size = 2 bytes (flag = 1)
    const descriptor = 0x60; // Single_Segment=1, FCS_flag=01 → 2-byte FCS
    const fcs = contentSize - 256; // 2-byte FCS stores value + 256
    return new Uint8Array([descriptor, fcs & 0xff, (fcs >> 8) & 0xff]);
  }

  if (contentSize <= 0xffffffff) {
    // FCS_Field_Size = 4 bytes (flag = 2)
    const descriptor = 0xa0; // Single_Segment=1, FCS_flag=10 → 4-byte FCS
    return new Uint8Array([
      descriptor,
      contentSize & 0xff,
      (contentSize >> 8) & 0xff,
      (contentSize >> 16) & 0xff,
      (contentSize >> 24) & 0xff,
    ]);
  }

  // FCS_Field_Size = 8 bytes (flag = 3) — for very large content
  const descriptor = 0xe0; // Single_Segment=1, FCS_flag=11 → 8-byte FCS
  const result = new Uint8Array(9);
  result[0] = descriptor;
  // Write as two 32-bit LE values
  const lo = contentSize & 0xffffffff;
  const hi = Math.floor(contentSize / 0x100000000) & 0xffffffff;
  result[1] = lo & 0xff;
  result[2] = (lo >> 8) & 0xff;
  result[3] = (lo >> 16) & 0xff;
  result[4] = (lo >> 24) & 0xff;
  result[5] = hi & 0xff;
  result[6] = (hi >> 8) & 0xff;
  result[7] = (hi >> 16) & 0xff;
  result[8] = (hi >> 24) & 0xff;
  return result;
};

// ============================================================
// Block encoding
// ============================================================

/**
 * Build a block header (3 bytes).
 *
 * Block_Header:
 * - bit 0: Last_Block flag
 * - bits 2-1: Block_Type (0=Raw, 1=RLE, 2=Compressed, 3=Reserved)
 * - bits 23-3: Block_Size
 */
const buildBlockHeader = (
  isLast: boolean,
  blockType: number,
  blockSize: number,
): Uint8Array => {
  let header =
    (isLast ? 1 : 0) | ((blockType & 0x3) << 1) | ((blockSize & 0x1fffff) << 3);
  return new Uint8Array([
    header & 0xff,
    (header >> 8) & 0xff,
    (header >> 16) & 0xff,
  ]);
};

/**
 * Check if a block is all the same byte (candidate for RLE).
 */
const isRleBlock = (data: Uint8Array): boolean => {
  if (data.length === 0) return false;
  const byte = data[0];
  for (let i = 1; i < data.length; i++) {
    if (data[i] !== byte) return false;
  }
  return true;
};

// ============================================================
// Public API
// ============================================================

/**
 * Compress data using zstd encoding.
 *
 * Produces a valid zstd frame with raw (uncompressed) blocks.
 * The output can be decompressed by any standard zstd decoder.
 *
 * @param input - The data to compress.
 * @returns The zstd-compressed data.
 * @throws {TypeError} If input is not a Uint8Array.
 */
export const zstdEncode = (input: Uint8Array): Uint8Array => {
  if (!(input instanceof Uint8Array)) {
    throw new TypeError(
      `zstdEncode expects a Uint8Array, got ${typeof input}: ${String(input)}`,
    );
  }

  const frameHeader = buildFrameHeader(input.length);
  const blocks: Uint8Array[] = [];

  if (input.length === 0) {
    // Empty frame: single empty last block
    blocks.push(buildBlockHeader(true, BLOCK_TYPE_RAW, 0));
  } else {
    // Split input into blocks of MAX_BLOCK_SIZE
    let offset = 0;
    while (offset < input.length) {
      const remaining = input.length - offset;
      const blockSize = Math.min(remaining, MAX_BLOCK_SIZE);
      const blockData = input.subarray(offset, offset + blockSize);
      const isLast = offset + blockSize >= input.length;

      if (isRleBlock(blockData) && blockData.length > 1) {
        // RLE block: header + 1 byte (the repeated value)
        // Block_Size for RLE = number of times to repeat
        blocks.push(buildBlockHeader(isLast, BLOCK_TYPE_RLE, blockData.length));
        blocks.push(new Uint8Array([blockData[0]]));
      } else {
        // Raw block: header + data
        blocks.push(buildBlockHeader(isLast, BLOCK_TYPE_RAW, blockData.length));
        blocks.push(blockData);
      }

      offset += blockSize;
    }
  }

  // Concatenate: magic + frame header + blocks
  const totalSize =
    ZSTD_MAGIC.length +
    frameHeader.length +
    blocks.reduce((sum, b) => sum + b.length, 0);

  const output = new Uint8Array(totalSize);
  let pos = 0;

  output.set(ZSTD_MAGIC, pos);
  pos += ZSTD_MAGIC.length;

  output.set(frameHeader, pos);
  pos += frameHeader.length;

  for (const block of blocks) {
    output.set(block, pos);
    pos += block.length;
  }

  return output;
};

/**
 * Compress data from a ReadableStream incrementally.
 *
 * @param stream - The input stream.
 * @returns A promise resolving to the zstd-compressed data.
 */
export const zstdEncodeStream = async (
  stream: ReadableStream<Uint8Array>,
): Promise<Uint8Array> => {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    totalLength += value.length;
  }

  // Concatenate chunks
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }

  return zstdEncode(combined);
};
