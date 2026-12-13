/**
 * @module tests/unit/codegen/syntax-downlevel
 * @description Unit tests for syntax downleveling transforms.
 * Covers all target levels, individual transforms, idempotency,
 * cumulative behavior, and determinism.
 *
 * Note: Some transforms (private field access, top-level await, using
 * declarations) are limited by parser support. These features cannot
 * appear in steamroller output because the parser rejects them during
 * input parsing. Tests document current capabilities.
 */

import { describe, expect, it } from "bun:test";
import {
  downlevelSyntax,
  isValidTarget,
  VALID_TARGETS,
} from "../../../src/codegen/syntax-downlevel.js";

describe("syntax-downlevel", () => {
  // ── Target validation ───────────────────────────────────────
  describe("target validation", () => {
    it("isValidTarget returns true for all valid targets", () => {
      for (const t of VALID_TARGETS) {
        expect(isValidTarget(t)).toBe(true);
      }
    });

    it("isValidTarget returns false for invalid targets", () => {
      expect(isValidTarget("es3")).toBe(false);
      expect(isValidTarget("ie11")).toBe(false);
      expect(isValidTarget("")).toBe(false);
      expect(isValidTarget("ES2020")).toBe(false);
    });

    it("returns input unchanged for 'esnext'", () => {
      const code = "class Foo { x = 1; }";
      expect(downlevelSyntax(code, "esnext")).toBe(code);
    });

    it("returns input unchanged for unknown target (no crash)", () => {
      const code = "const x = 1;";
      expect(downlevelSyntax(code, "unknown")).toBe(code);
    });

    it("VALID_TARGETS contains all four supported values", () => {
      expect(VALID_TARGETS).toContain("esnext");
      expect(VALID_TARGETS).toContain("es2022");
      expect(VALID_TARGETS).toContain("es2021");
      expect(VALID_TARGETS).toContain("es2020");
      expect(VALID_TARGETS.length).toBe(4);
    });
  });

  // ── Numeric separators (es2020) ─────────────────────────────
  describe("numeric separators", () => {
    it("strips underscores from integer literals", () => {
      const code = "const x = 1_000_000;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("1000000");
      expect(result).not.toContain("1_000_000");
    });

    it("strips underscores from hex literals", () => {
      const code = "const x = 0xFF_FF;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("0xFFFF");
      expect(result).not.toContain("0xFF_FF");
    });

    it("strips underscores from binary literals", () => {
      const code = "const x = 0b1010_0001;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("0b10100001");
      expect(result).not.toContain("0b1010_0001");
    });

    it("does not strip underscores from string literals", () => {
      const code = 'const x = "1_000";';
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain('"1_000"');
    });

    it("does NOT transform at es2021", () => {
      const code = "const x = 1_000;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("1_000");
    });

    it("handles multiple numeric separators in one expression", () => {
      const code = "const x = 1_000 + 2_000;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("1000");
      expect(result).toContain("2000");
    });
  });

  // ── Logical assignment (es2021) ─────────────────────────────
  describe("logical assignment", () => {
    it("transforms ??= to expanded form", () => {
      const code = "x ??= 5;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("x ?? (x = 5)");
      expect(result).not.toContain("??=");
    });

    it("transforms ||= to expanded form", () => {
      const code = "x ||= 5;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("x || (x = 5)");
      expect(result).not.toContain("||=");
    });

    it("transforms &&= to expanded form", () => {
      const code = "x &&= 5;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("x && (x = 5)");
      expect(result).not.toContain("&&=");
    });

    it("handles member expression LHS", () => {
      const code = "obj.prop ??= value;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("obj.prop ?? (obj.prop = value)");
    });

    it("handles computed property LHS", () => {
      const code = "obj[key] &&= value;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("obj[key] && (obj[key] = value)");
    });

    it("does NOT transform at es2022", () => {
      const code = "x ??= 5;";
      const result = downlevelSyntax(code, "es2022");
      expect(result).toContain("??=");
    });

    it("transforms multiple logical assignments in one source", () => {
      const code = "a ??= 1; b ||= 2; c &&= 3;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("a ?? (a = 1)");
      expect(result).toContain("b || (b = 2)");
      expect(result).toContain("c && (c = 3)");
    });

    it("does not transform regular assignment", () => {
      const code = "x = 5;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toBe(code);
    });

    it("does not transform bitwise assignment", () => {
      const code = "x |= 5;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("|=");
    });
  });

  // ── Static blocks (es2022) ──────────────────────────────────
  describe("static blocks", () => {
    it("transforms static block to static IIFE", () => {
      const code = "class Foo { static { this.x = 1; } }";
      const result = downlevelSyntax(code, "es2022");
      expect(result).toContain("static _$sb = (() => {");
      expect(result).toContain("this.x = 1;");
      expect(result).toContain("})()");
    });

    it("transforms multiple static blocks", () => {
      const code =
        "class Foo { static { this.a = 1; } static { this.b = 2; } }";
      const result = downlevelSyntax(code, "es2022");
      expect(result).toContain("this.a = 1;");
      expect(result).toContain("this.b = 2;");
      expect(result).not.toContain("static {");
    });

    it("does NOT transform at esnext", () => {
      const code = "class Foo { static { this.x = 1; } }";
      const result = downlevelSyntax(code, "esnext");
      expect(result).toBe(code);
    });

    it("preserves other class members alongside static block", () => {
      const code =
        "class Foo { static { this.x = 1; } method() { return 42; } }";
      const result = downlevelSyntax(code, "es2022");
      expect(result).toContain("method()");
      expect(result).toContain("return 42;");
    });
  });

  // ── Class fields (es2020) ───────────────────────────────────
  describe("class fields", () => {
    it("transforms public instance field to constructor assignment", () => {
      const code = "class Foo { x = 1; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("constructor()");
      expect(result).toContain("this.x = 1;");
    });

    it("transforms multiple instance fields", () => {
      const code = "class Foo { x = 1; y = 2; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("this.x = 1;");
      expect(result).toContain("this.y = 2;");
    });

    it("transforms field without initializer", () => {
      const code = "class Foo { x; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("this.x = undefined;");
    });

    it("merges with existing constructor", () => {
      const code = "class Foo { x = 1; constructor() { this.z = 3; } }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("this.x = 1;");
      expect(result).toContain("this.z = 3;");
      const ctorCount = (result.match(/constructor\s*\(/g) ?? []).length;
      expect(ctorCount).toBe(1);
    });

    it("inserts after super() in derived class", () => {
      const code =
        "class Bar extends Foo { x = 1; constructor() { super(); this.z = 3; } }";
      const result = downlevelSyntax(code, "es2020");
      const superIdx = result.indexOf("super()");
      const fieldIdx = result.indexOf("this.x = 1;");
      expect(superIdx).toBeGreaterThan(-1);
      expect(fieldIdx).toBeGreaterThan(superIdx);
    });

    it("creates constructor with super() for derived class without constructor", () => {
      const code = "class Bar extends Foo { x = 1; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("super(...arguments)");
      expect(result).toContain("this.x = 1;");
    });

    it("transforms static fields to post-class assignments", () => {
      const code = "class Foo { static y = 2; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("Foo.y = 2;");
    });

    it("handles both instance and static fields", () => {
      const code = "class Foo { x = 1; static y = 2; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("this.x = 1;");
      expect(result).toContain("Foo.y = 2;");
    });

    it("does NOT transform at es2022", () => {
      const code = "class Foo { x = 1; }";
      const result = downlevelSyntax(code, "es2022");
      expect(result).toContain("x = 1");
    });

    it("does NOT transform at es2021", () => {
      const code = "class Foo { x = 1; }";
      const result = downlevelSyntax(code, "es2021");
      expect(result).toContain("x = 1");
    });

    it("preserves methods alongside fields", () => {
      const code = "class Foo { x = 1; method() { return this.x; } }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("method()");
      expect(result).toContain("this.x = 1;");
    });

    it("handles class with only static fields", () => {
      const code = "class Config { static debug = true; static version = 2; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("Config.debug = true;");
      expect(result).toContain("Config.version = 2;");
    });
  });

  // ── Private members (es2020) — parser limitation ────────────
  describe("private members", () => {
    it("private field declaration is detected by parser", () => {
      // Parser can parse private field declarations (class body only)
      // but NOT this.#x member expressions, so full downleveling
      // is limited. This test documents current capability.
      const code = "class Foo { #x = 1; }";
      // The class still parses — but this.#x in methods would fail
      const result = downlevelSyntax(code, "es2020");
      // Private field without method access — WeakMap is created
      expect(result).toContain("var _x = new WeakMap()");
    });

    it("does NOT transform at es2022", () => {
      const code = "class Foo { #x = 1; }";
      const result = downlevelSyntax(code, "es2022");
      expect(result).toContain("#x");
    });
  });

  // ── Top-level await (es2020) — parser limitation ────────────
  describe("top-level await", () => {
    it("parser does not support TLA — falls back to regex", () => {
      // Top-level await is not supported by steamroller's parser,
      // so it cannot appear in bundled output. The fallback handles
      // numeric separators only.
      const code = 'const data = await fetch("/api");';
      // Falls back to regex-only (parser error) — no IIFE wrapping
      const result = downlevelSyntax(code, "es2020");
      // Falls through gracefully without crash
      expect(result).toBeDefined();
    });

    it("does not wrap when await is only inside a function", () => {
      const code = "async function f() { await Promise.resolve(1); }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).not.toContain("(async () => {");
    });
  });

  // ── Using declarations (es2022) — parser limitation ─────────
  describe("using declarations", () => {
    it("parser does not support using — falls back to regex", () => {
      // `using` is not a keyword in steamroller's parser,
      // so it fails to parse and falls back to regex-only.
      const code = "using conn = getConnection();";
      const result = downlevelSyntax(code, "es2022");
      // Falls through gracefully without crash
      expect(result).toBeDefined();
    });

    it("does NOT transform at esnext", () => {
      const code = "using conn = getConnection();";
      const result = downlevelSyntax(code, "esnext");
      expect(result).toBe(code);
    });
  });

  // ── ES2020-native features preserved ────────────────────────
  describe("ES2020-native features preserved", () => {
    it("preserves optional chaining at es2020", () => {
      const code = "const x = a?.b?.c;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("?.");
    });

    it("preserves nullish coalescing at es2020", () => {
      const code = "const x = a ?? b;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("??");
    });

    it("preserves globalThis at es2020", () => {
      const code = "const x = globalThis.location;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("globalThis");
    });

    it("preserves dynamic import at es2020", () => {
      const code = 'const m = import("./module.js");';
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain('import("./module.js")');
    });
  });

  // ── Idempotency ─────────────────────────────────────────────
  describe("idempotency", () => {
    it("ES2020-only code unchanged at es2020", () => {
      const code = "const x = a?.b ?? c; function f() { return 1; }";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toBe(code);
    });

    it("running downlevel twice produces same result", () => {
      const code = "class Foo { x = 1; } let a; a ??= 5;";
      const once = downlevelSyntax(code, "es2020");
      const twice = downlevelSyntax(once, "es2020");
      expect(twice).toBe(once);
    });
  });

  // ── Cumulative transforms ───────────────────────────────────
  describe("cumulative transforms", () => {
    it("es2020 applies es2021 and es2022 transforms", () => {
      const code =
        "class Foo { static { this.a = 1; } } let x; x ??= 5; const n = 1_000;";
      const result = downlevelSyntax(code, "es2020");
      expect(result).not.toContain("static {");
      expect(result).not.toContain("??=");
      expect(result).not.toContain("1_000");
    });

    it("es2022 only applies its own transforms", () => {
      const code =
        "class Foo { static { this.a = 1; } } let x; x ??= 5; const n = 1_000;";
      const result = downlevelSyntax(code, "es2022");
      expect(result).not.toContain("static {");
      expect(result).toContain("??=");
      expect(result).toContain("1_000");
    });

    it("es2021 applies es2022 transforms but not es2020", () => {
      const code =
        "class Foo { static { this.a = 1; } x = 1; } let v; v ??= 5;";
      const result = downlevelSyntax(code, "es2021");
      expect(result).not.toContain("static {");
      expect(result).not.toContain("??=");
      expect(result).toContain("x = 1");
    });
  });

  // ── Determinism ─────────────────────────────────────────────
  describe("determinism", () => {
    it("two identical runs produce identical output", () => {
      const code =
        "class Foo { x = 1; static y = 2; } let a; a ??= 5; const n = 1_000;";
      const run1 = downlevelSyntax(code, "es2020");
      const run2 = downlevelSyntax(code, "es2020");
      expect(run1).toBe(run2);
    });
  });

  // ── Regex fallback ──────────────────────────────────────────
  describe("regex fallback", () => {
    it("handles numeric separators when parser fails", () => {
      // Source with syntax our parser can't handle falls back to regex
      // The regex fallback strips numeric separators
      const code = "const x = 1_000; await fetch('/api');";
      const result = downlevelSyntax(code, "es2020");
      expect(result).toContain("1000");
      expect(result).not.toContain("1_000");
    });

    it("does not crash on unparseable input", () => {
      const code = "this is not valid javascript at all!!!";
      expect(() => downlevelSyntax(code, "es2020")).not.toThrow();
    });
  });
});
