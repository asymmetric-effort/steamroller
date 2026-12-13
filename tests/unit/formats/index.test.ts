/**
 * @module tests/unit/formats/index
 * @description Tests for format barrel exports and dispatcher.
 * Steamroller supports ES module and IIFE output formats only.
 */

import { describe, expect, it } from "bun:test";
import {
  esFormat,
  getFormatWrapper,
  iifeFormat,
} from "../../../src/formats/index.js";

describe("formats/index", () => {
  describe("getFormatWrapper", () => {
    it('should return esFormat for "es"', () => {
      expect(getFormatWrapper("es")).toBe(esFormat);
    });

    it('should return iifeFormat for "iife"', () => {
      expect(getFormatWrapper("iife")).toBe(iifeFormat);
    });

    it("should return undefined for unknown format", () => {
      expect(getFormatWrapper("unknown")).toBeUndefined();
    });

    it("should return undefined for empty string", () => {
      expect(getFormatWrapper("")).toBeUndefined();
    });

    it('should return cjsFormat for "cjs" format', () => {
      expect(getFormatWrapper("cjs")).toBeDefined();
      expect(getFormatWrapper("cjs")?.wrapChunk).toBeDefined();
    });

    it('should return undefined for removed "umd" format', () => {
      expect(getFormatWrapper("umd")).toBeUndefined();
    });

    it('should return undefined for removed "amd" format', () => {
      expect(getFormatWrapper("amd")).toBeUndefined();
    });

    it('should return undefined for removed "system" format', () => {
      expect(getFormatWrapper("system")).toBeUndefined();
    });
  });

  describe("format exports", () => {
    it("should export esFormat with required interface", () => {
      expect(esFormat.wrapChunk).toBeTypeOf("function");
      expect(esFormat.getExternalImportCode).toBeTypeOf("function");
      expect(esFormat.getExportCode).toBeTypeOf("function");
    });

    it("should export iifeFormat with required interface", () => {
      expect(iifeFormat.wrapChunk).toBeTypeOf("function");
      expect(iifeFormat.getExternalImportCode).toBeTypeOf("function");
      expect(iifeFormat.getExportCode).toBeTypeOf("function");
    });
  });
});
