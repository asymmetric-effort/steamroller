import { describe, it, expect } from "bun:test";
import {
  hasCjsPatterns,
  convertCjsToEsm,
} from "../../../src/transforms/cjs-converter.js";

describe("cjs-converter", () => {
  describe("hasCjsPatterns", () => {
    it("detects require()", () => {
      expect(hasCjsPatterns('const x = require("mod")')).toBe(true);
    });

    it("detects module.exports", () => {
      expect(hasCjsPatterns("module.exports = {}")).toBe(true);
    });

    it("detects exports.name", () => {
      expect(hasCjsPatterns("exports.foo = 42")).toBe(true);
    });

    it("returns false for ES modules", () => {
      expect(hasCjsPatterns('import x from "mod"')).toBe(false);
      expect(hasCjsPatterns("export default 42")).toBe(false);
    });
  });

  describe("convertCjsToEsm", () => {
    it("converts require() to import", () => {
      const result = convertCjsToEsm('const fs = require("fs");', "test.js");
      expect(result.converted).toBe(true);
      expect(result.code).toContain("import fs from 'fs'");
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it("converts destructured require", () => {
      const result = convertCjsToEsm(
        'const { readFile, writeFile } = require("fs");',
        "test.js",
      );
      expect(result.converted).toBe(true);
      expect(result.code).toContain("import { readFile, writeFile } from 'fs'");
    });

    it("converts require().default", () => {
      const result = convertCjsToEsm(
        'const React = require("react").default;',
        "test.js",
      );
      expect(result.converted).toBe(true);
      expect(result.code).toContain("import React from 'react'");
    });

    it("converts module.exports to export default", () => {
      const result = convertCjsToEsm("module.exports = { a: 1 };", "test.js");
      expect(result.converted).toBe(true);
      expect(result.code).toContain("export default { a: 1 }");
    });

    it("converts exports.name to named export", () => {
      const result = convertCjsToEsm("exports.foo = 42;", "test.js");
      expect(result.converted).toBe(true);
      expect(result.code).toContain("export const foo = 42");
    });

    it("returns unchanged code when no CJS patterns", () => {
      const source = 'import x from "mod";\nexport default x;';
      const result = convertCjsToEsm(source, "test.js");
      expect(result.converted).toBe(false);
      expect(result.code).toBe(source);
      expect(result.warnings).toHaveLength(0);
    });

    it("emits a warning per converted pattern", () => {
      const result = convertCjsToEsm(
        'const a = require("a");\nconst b = require("b");\nmodule.exports = {};',
        "test.js",
      );
      expect(result.warnings.length).toBe(3);
      expect(result.warnings[0]).toContain("[CJS conversion]");
    });

    it("includes module id in warnings", () => {
      const result = convertCjsToEsm(
        'const x = require("mod");',
        "node_modules/pkg/index.js",
      );
      expect(result.warnings[0]).toContain("node_modules/pkg/index.js");
    });
  });
});
