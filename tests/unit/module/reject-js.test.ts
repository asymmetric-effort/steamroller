/**
 * @module tests/unit/module/reject-js
 * @description Tests for JavaScript file rejection. Steamroller accepts
 * TypeScript only — JS files from app code are rejected with a clear
 * error, while JS files in node_modules are allowed for CJS conversion.
 */

import { describe, it, expect } from "bun:test";
import { rejectJavaScriptFile } from "../../../src/module/loader.js";

describe("rejectJavaScriptFile", () => {
  describe("happy path — allowed files", () => {
    it("allows .ts files", () => {
      expect(() => rejectJavaScriptFile("/src/index.ts")).not.toThrow();
    });

    it("allows .tsx files", () => {
      expect(() => rejectJavaScriptFile("/src/App.tsx")).not.toThrow();
    });

    it("allows .ts files in subdirectories", () => {
      expect(() =>
        rejectJavaScriptFile("/src/components/Button.ts"),
      ).not.toThrow();
    });

    it("allows .d.ts declaration files", () => {
      expect(() => rejectJavaScriptFile("/src/types.d.ts")).not.toThrow();
    });

    it("allows files with no extension", () => {
      expect(() => rejectJavaScriptFile("/src/Makefile")).not.toThrow();
    });

    it("allows .json files", () => {
      expect(() => rejectJavaScriptFile("/src/config.json")).not.toThrow();
    });

    it("allows .css files", () => {
      expect(() => rejectJavaScriptFile("/src/styles.css")).not.toThrow();
    });

    it("allows .js files inside node_modules (forward slash)", () => {
      expect(() =>
        rejectJavaScriptFile("/project/node_modules/lodash/index.js"),
      ).not.toThrow();
    });

    it("allows .cjs files inside node_modules (forward slash)", () => {
      expect(() =>
        rejectJavaScriptFile("/project/node_modules/pkg/lib/util.cjs"),
      ).not.toThrow();
    });

    it("allows .mjs files inside node_modules (forward slash)", () => {
      expect(() =>
        rejectJavaScriptFile("/project/node_modules/pkg/index.mjs"),
      ).not.toThrow();
    });

    it("allows .js files inside node_modules (backslash — Windows)", () => {
      expect(() =>
        rejectJavaScriptFile("C:\\project\\node_modules\\lodash\\index.js"),
      ).not.toThrow();
    });

    it("allows .jsx files inside node_modules", () => {
      expect(() =>
        rejectJavaScriptFile("/project/node_modules/react-lib/Component.jsx"),
      ).not.toThrow();
    });

    it("allows nested node_modules paths", () => {
      expect(() =>
        rejectJavaScriptFile("/project/node_modules/a/node_modules/b/index.js"),
      ).not.toThrow();
    });

    // E2.2 AC4: .js file under node_modules/ with 'type': 'module' in package.json
    // is NOT rejected. The exemption is path-based (any file under node_modules/),
    // so a package declaring "type": "module" still gets through — the caller is
    // responsible for routing ESM vs CJS, but rejection never fires.
    it("E2.2 AC4 — .js file in node_modules with package.json type:module is NOT rejected", () => {
      // Simulate: node_modules/my-esm-pkg/ has {"type":"module"} in package.json
      // and contains index.js. The path is what matters for the rejection check.
      expect(() =>
        rejectJavaScriptFile("/project/node_modules/my-esm-pkg/index.js"),
      ).not.toThrow();
    });
  });

  describe("sad path — rejected files", () => {
    it("rejects .js entry point", () => {
      expect(() => rejectJavaScriptFile("/src/entry.js")).toThrow(
        /JavaScript source file not supported/,
      );
    });

    it("rejects .mjs entry point", () => {
      expect(() => rejectJavaScriptFile("/src/entry.mjs")).toThrow(
        /JavaScript source file not supported/,
      );
    });

    it("rejects .cjs entry point", () => {
      expect(() => rejectJavaScriptFile("/src/entry.cjs")).toThrow(
        /JavaScript source file not supported/,
      );
    });

    it("rejects .jsx entry point", () => {
      expect(() => rejectJavaScriptFile("/src/component.jsx")).toThrow(
        /JavaScript source file not supported/,
      );
    });

    it("error message includes the file path", () => {
      try {
        rejectJavaScriptFile("/project/src/helper.js");
        expect(true).toBe(false); // should not reach
      } catch (e) {
        expect((e as Error).message).toContain("/project/src/helper.js");
      }
    });

    it("error message includes the rejected extension", () => {
      try {
        rejectJavaScriptFile("/src/utils.mjs");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain(".mjs");
      }
    });

    it("error message suggests .ts for .js files", () => {
      try {
        rejectJavaScriptFile("/src/index.js");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain('".ts"');
      }
    });

    it("error message suggests .ts for .mjs files", () => {
      try {
        rejectJavaScriptFile("/src/index.mjs");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain('".ts"');
      }
    });

    it("error message suggests .ts for .cjs files", () => {
      try {
        rejectJavaScriptFile("/src/index.cjs");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain('".ts"');
      }
    });

    it("error message suggests .tsx for .jsx files", () => {
      try {
        rejectJavaScriptFile("/src/App.jsx");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain('".tsx"');
      }
    });

    it("rejects .js files in subdirectories", () => {
      expect(() =>
        rejectJavaScriptFile("/src/lib/deep/nested/helper.js"),
      ).toThrow(/JavaScript source file not supported/);
    });

    it("rejects .JS files (case insensitive)", () => {
      expect(() => rejectJavaScriptFile("/src/entry.JS")).toThrow(
        /JavaScript source file not supported/,
      );
    });

    it("rejects .Jsx files (mixed case)", () => {
      expect(() => rejectJavaScriptFile("/src/App.Jsx")).toThrow(
        /JavaScript source file not supported/,
      );
    });

    it("error message states TypeScript only", () => {
      try {
        rejectJavaScriptFile("/src/main.js");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain("TypeScript only");
      }
    });

    it("error message contains Rename suggestion", () => {
      try {
        rejectJavaScriptFile("/src/main.js");
        expect(true).toBe(false);
      } catch (e) {
        expect((e as Error).message).toContain("Rename");
      }
    });
  });
});
