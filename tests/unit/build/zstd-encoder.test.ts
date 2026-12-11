/**
 * @module tests/unit/build/zstd-encoder
 * @description Tests for the zstd encoder/decoder.
 */

import { describe, it, expect } from "bun:test";
import {
  zstdEncode,
  zstdEncodeStream,
} from "../../../src/build/zstd-encoder.js";
import { zstdDecode } from "../../../src/build/zstd-decoder.js";

describe("zstd encoder", () => {
  describe("happy path", () => {
    it("round-trip identity: compress then decompress equals original", () => {
      const original = new TextEncoder().encode(
        "Hello, Steamroller! This is a test of the zstd encoder.",
      );
      const compressed = zstdEncode(original);
      const decompressed = zstdDecode(compressed);
      expect(decompressed).toEqual(original);
    });

    it("empty input: round-trip produces empty output", () => {
      const original = new Uint8Array(0);
      const compressed = zstdEncode(original);
      const decompressed = zstdDecode(compressed);
      expect(decompressed.length).toBe(0);
    });

    it("small input (< 256 bytes): round-trip identity", () => {
      const original = new TextEncoder().encode("short");
      const compressed = zstdEncode(original);
      const decompressed = zstdDecode(compressed);
      expect(decompressed).toEqual(original);
    });

    it("large input (> 1 MB): round-trip identity", () => {
      const original = new Uint8Array(2 * 1024 * 1024);
      for (let i = 0; i < original.length; i++) {
        original[i] = i % 256;
      }
      const compressed = zstdEncode(original);
      const decompressed = zstdDecode(compressed);
      expect(decompressed).toEqual(original);
    });

    it("magic number is correct (0xFD2FB528)", () => {
      const compressed = zstdEncode(new Uint8Array([1, 2, 3]));
      expect(compressed[0]).toBe(0x28);
      expect(compressed[1]).toBe(0xb5);
      expect(compressed[2]).toBe(0x2f);
      expect(compressed[3]).toBe(0xfd);
    });

    it("RLE compression for repeated data", () => {
      const original = new Uint8Array(1000).fill(0x42);
      const compressed = zstdEncode(original);
      // RLE should produce much smaller output than raw
      expect(compressed.length).toBeLessThan(original.length);
      const decompressed = zstdDecode(compressed);
      expect(decompressed).toEqual(original);
    });

    it("streaming encode produces same result as batch", () => {
      const original = new TextEncoder().encode(
        "streaming test data for zstd encoder",
      );
      const batchResult = zstdEncode(original);

      // Create a ReadableStream from the data
      const chunks = [
        original.subarray(0, 10),
        original.subarray(10, 20),
        original.subarray(20),
      ];
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      });

      return zstdEncodeStream(stream).then((streamResult) => {
        expect(streamResult).toEqual(batchResult);
      });
    });

    it("medium sized content (256-65535 bytes) round-trips", () => {
      const original = new Uint8Array(500);
      for (let i = 0; i < 500; i++) original[i] = i % 128;
      const compressed = zstdEncode(original);
      const decompressed = zstdDecode(compressed);
      expect(decompressed).toEqual(original);
    });
  });

  describe("sad path", () => {
    it("throws TypeError for null input", () => {
      expect(() => zstdEncode(null as any)).toThrow(TypeError);
    });

    it("throws TypeError for undefined input", () => {
      expect(() => zstdEncode(undefined as any)).toThrow(TypeError);
    });

    it("throws TypeError for string input", () => {
      expect(() => zstdEncode("hello" as any)).toThrow(TypeError);
    });
  });
});

describe("zstd decoder", () => {
  describe("sad path", () => {
    it("throws on truncated input", () => {
      expect(() => zstdDecode(new Uint8Array([0x28, 0xb5]))).toThrow(
        /too short/,
      );
    });

    it("throws on invalid magic number", () => {
      expect(() =>
        zstdDecode(new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00])),
      ).toThrow(/magic number/);
    });

    it("throws on plain text input", () => {
      const plainText = new TextEncoder().encode("this is not zstd");
      expect(() => zstdDecode(plainText)).toThrow(/magic number/);
    });

    it("throws on truncated block", () => {
      // Valid magic + minimal header but truncated block
      const data = new Uint8Array([
        0x28,
        0xb5,
        0x2f,
        0xfd, // magic
        0x20, // descriptor: single segment, 1-byte FCS
        0x05, // FCS: 5 bytes content
        0x00,
        0x28,
        0x00, // block header: raw, 5 bytes, not last
        // but no actual block data follows
      ]);
      expect(() => zstdDecode(data)).toThrow(/[Tt]runcated/);
    });
  });
});
