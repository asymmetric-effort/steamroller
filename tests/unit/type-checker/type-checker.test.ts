/**
 * @module tests/unit/type-checker/type-checker
 * @description Tests for the type checker — detects type-safety conditions
 * in the AST and source code.
 */

import { describe, it, expect } from "bun:test";
import {
  typeCheck,
  hasTypeErrors,
  getTypeErrors,
  getTypeWarnings,
} from "../../../src/type-checker/index.js";
import type { ModuleAST } from "../../../src/type-checker/index.js";
import { parse } from "../../../src/parser/parser.js";

/** Helper for source-text-only analysis (no parsing needed). */
const makeSourceModule = (code: string, file = "test.ts"): ModuleAST => ({
  file,
  ast: { type: "Program", start: 0, end: code.length, body: [] } as any,
  code,
});

/** Helper to create a ModuleAST from TypeScript source code that can be parsed. */
const makeModule = (code: string, file = "test.ts"): ModuleAST => ({
  file,
  ast: parse(code, { sourceType: "module", typescript: true }) as any,
  code,
});

describe("typeCheck", () => {
  describe("any detection (STRICT_ANY)", () => {
    it("detects explicit any type annotation on a variable", () => {
      const mod = makeModule("const x: any = 1;");
      const diags = typeCheck([mod], false);
      const anyDiags = diags.filter((d) => d.code === "STRICT_ANY");
      expect(anyDiags.length).toBeGreaterThan(0);
      expect(anyDiags[0].message).toContain("any");
    });

    it("detects any in function parameter", () => {
      const mod = makeModule("function foo(x: any): void {}");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });

    it("detects any in return type", () => {
      const mod = makeModule("function foo(): any { return 1; }");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });

    it("does not flag non-any type annotations", () => {
      const mod = makeModule("const x: number = 1;");
      const diags = typeCheck([mod], false);
      expect(diags.filter((d) => d.code === "STRICT_ANY")).toHaveLength(0);
    });

    it("reports warning in default mode", () => {
      const mod = makeModule("const x: any = 1;");
      const diags = typeCheck([mod], false);
      const anyDiag = diags.find((d) => d.code === "STRICT_ANY");
      expect(anyDiag?.severity).toBe("warning");
    });

    it("reports error in strict mode", () => {
      const mod = makeModule("const x: any = 1;");
      const diags = typeCheck([mod], true);
      const anyDiag = diags.find((d) => d.code === "STRICT_ANY");
      expect(anyDiag?.severity).toBe("error");
    });
  });

  describe("type assertion detection (STRICT_CAST)", () => {
    it("detects as-expression type assertion", () => {
      const mod = makeSourceModule("const x = value as String;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_CAST")).toBe(true);
    });

    it("reports warning in default mode for cast", () => {
      const mod = makeSourceModule("const x = value as Number;");
      const diags = typeCheck([mod], false);
      const castDiag = diags.find((d) => d.code === "STRICT_CAST");
      expect(castDiag?.severity).toBe("warning");
    });

    it("reports error in strict mode for cast", () => {
      const mod = makeSourceModule("const x = value as Boolean;");
      const diags = typeCheck([mod], true);
      const castDiag = diags.find((d) => d.code === "STRICT_CAST");
      expect(castDiag?.severity).toBe("error");
    });

    it("does not flag as const", () => {
      const mod = makeSourceModule("const x = [1, 2] as const;");
      const diags = typeCheck([mod], false);
      expect(diags.filter((d) => d.code === "STRICT_CAST")).toHaveLength(0);
    });

    it("does not flag non-cast expressions", () => {
      const mod = makeModule("const x = 'hello';");
      const diags = typeCheck([mod], false);
      expect(diags.filter((d) => d.code === "STRICT_CAST")).toHaveLength(0);
    });
  });

  describe("non-null assertion detection (STRICT_NON_NULL_ASSERTION)", () => {
    it("detects non-null assertion operator (expr!.prop)", () => {
      const mod = makeSourceModule("const x = foo()!.bar;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_NON_NULL_ASSERTION")).toBe(
        true,
      );
    });

    it("reports warning in default mode", () => {
      const mod = makeSourceModule("const x = foo()!.bar;");
      const diags = typeCheck([mod], false);
      const nnDiag = diags.find((d) => d.code === "STRICT_NON_NULL_ASSERTION");
      expect(nnDiag?.severity).toBe("warning");
    });

    it("reports error in strict mode", () => {
      const mod = makeSourceModule("const x = foo()!.bar;");
      const diags = typeCheck([mod], true);
      const nnDiag = diags.find((d) => d.code === "STRICT_NON_NULL_ASSERTION");
      expect(nnDiag?.severity).toBe("error");
    });

    it("detects non-null assertion at statement end (expr!;)", () => {
      const mod = makeSourceModule("foo()!;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_NON_NULL_ASSERTION")).toBe(
        true,
      );
    });

    it("does not flag logical NOT (!expr)", () => {
      const mod = makeSourceModule("const x = !foo();");
      const diags = typeCheck([mod], false);
      expect(
        diags.filter((d) => d.code === "STRICT_NON_NULL_ASSERTION"),
      ).toHaveLength(0);
    });
  });

  describe("@ts-ignore detection (STRICT_TS_IGNORE)", () => {
    it("detects @ts-ignore comment", () => {
      const mod = makeModule("// @ts-ignore\nconst x = 1;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_TS_IGNORE")).toBe(true);
    });

    it("detects @ts-expect-error comment", () => {
      const mod = makeModule("// @ts-expect-error\nconst x = 1;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_TS_IGNORE")).toBe(true);
    });

    it("detects multiple @ts-ignore comments", () => {
      const mod = makeModule(
        "// @ts-ignore\nconst x = 1;\n// @ts-ignore\nconst y = 2;",
      );
      const diags = typeCheck([mod], false).filter(
        (d) => d.code === "STRICT_TS_IGNORE",
      );
      expect(diags).toHaveLength(2);
    });

    it("does not flag regular comments", () => {
      const mod = makeModule("// normal comment\nconst x = 1;");
      const diags = typeCheck([mod], false).filter(
        (d) => d.code === "STRICT_TS_IGNORE",
      );
      expect(diags).toHaveLength(0);
    });
  });

  describe("clean code (no conditions)", () => {
    it("produces no diagnostics for clean TypeScript", () => {
      const mod = makeModule(
        "const x: number = 1;\nconst y: string = 'hello';\nexport { x, y };",
      );
      const diags = typeCheck([mod], false);
      expect(diags).toHaveLength(0);
    });

    it("produces no diagnostics for clean code in strict mode", () => {
      const mod = makeModule(
        "export function add(a: number, b: number): number { return a + b; }",
      );
      const diags = typeCheck([mod], true);
      expect(diags).toHaveLength(0);
    });
  });

  describe("multi-module checking", () => {
    it("checks all modules and aggregates diagnostics", () => {
      const mod1 = makeModule("const x: any = 1;", "a.ts");
      const mod2 = makeModule("const y: any = 2;", "b.ts");
      const diags = typeCheck([mod1, mod2], false);
      expect(diags.filter((d) => d.code === "STRICT_ANY")).toHaveLength(2);
    });

    it("includes correct file in diagnostics", () => {
      const mod1 = makeModule("const x: any = 1;", "first.ts");
      const mod2 = makeModule("const y: number = 2;", "second.ts");
      const diags = typeCheck([mod1, mod2], false);
      expect(diags[0].loc.file).toBe("first.ts");
    });
  });

  describe("diagnostic location", () => {
    it("includes file, line, and column in diagnostics", () => {
      const mod = makeModule("const x: any = 1;");
      const diags = typeCheck([mod], false);
      const diag = diags.find((d) => d.code === "STRICT_ANY");
      expect(diag).toBeDefined();
      expect(diag!.loc.file).toBe("test.ts");
      expect(diag!.loc.line).toBeGreaterThan(0);
      expect(diag!.loc.column).toBeGreaterThanOrEqual(0);
    });

    it("reports correct line for multi-line code", () => {
      const mod = makeModule("const a = 1;\nconst b: any = 2;");
      const diags = typeCheck([mod], false);
      const anyDiag = diags.find((d) => d.code === "STRICT_ANY");
      expect(anyDiag!.loc.line).toBe(2);
    });
  });
});

describe("hasTypeErrors", () => {
  it("returns false when no diagnostics", () => {
    expect(hasTypeErrors([])).toBe(false);
  });

  it("returns false when only warnings", () => {
    const mod = makeModule("const x: any = 1;");
    const diags = typeCheck([mod], false);
    expect(hasTypeErrors(diags)).toBe(false);
  });

  it("returns true when errors exist (strict mode)", () => {
    const mod = makeModule("const x: any = 1;");
    const diags = typeCheck([mod], true);
    expect(hasTypeErrors(diags)).toBe(true);
  });
});

describe("getTypeErrors / getTypeWarnings", () => {
  it("separates errors from warnings", () => {
    const mod = makeModule("const x: any = 1;");
    const warnings = typeCheck([mod], false);
    expect(getTypeWarnings(warnings).length).toBeGreaterThan(0);
    expect(getTypeErrors(warnings)).toHaveLength(0);

    const errors = typeCheck([mod], true);
    expect(getTypeErrors(errors).length).toBeGreaterThan(0);
    expect(getTypeWarnings(errors)).toHaveLength(0);
  });
});

describe("cross-module type resolution", () => {
  it("detects import of unsound export across modules", () => {
    const modA = makeModule(
      "export const x: any = 1;",
      "src/a.ts",
    );
    const modB: ModuleAST = {
      file: "src/b.ts",
      ast: parse('import { x } from "./a.ts";\nexport const y = x;', {
        sourceType: "module",
        typescript: true,
      }) as any,
      code: 'import { x } from "./a.ts";\nexport const y = x;',
    };
    const diags = typeCheck([modA, modB], false);
    expect(diags.some((d) => d.code === "STRICT_UNCHECKED")).toBe(true);
    const unchecked = diags.find((d) => d.code === "STRICT_UNCHECKED");
    expect(unchecked!.loc.file).toBe("src/b.ts");
    expect(unchecked!.message).toContain("x");
  });

  it("does not flag import of sound export", () => {
    const modA = makeModule(
      "export const x: number = 1;",
      "src/a.ts",
    );
    const modB: ModuleAST = {
      file: "src/b.ts",
      ast: parse('import { x } from "./a.ts";\nexport const y = x;', {
        sourceType: "module",
        typescript: true,
      }) as any,
      code: 'import { x } from "./a.ts";\nexport const y = x;',
    };
    const diags = typeCheck([modA, modB], false);
    expect(diags.filter((d) => d.code === "STRICT_UNCHECKED")).toHaveLength(0);
  });

  it("reports STRICT_UNCHECKED as error in strict mode", () => {
    const modA = makeModule(
      "export const x: any = 1;",
      "src/a.ts",
    );
    const modB: ModuleAST = {
      file: "src/b.ts",
      ast: parse('import { x } from "./a.ts";\n', {
        sourceType: "module",
        typescript: true,
      }) as any,
      code: 'import { x } from "./a.ts";\n',
    };
    const diags = typeCheck([modA, modB], true);
    const unchecked = diags.find((d) => d.code === "STRICT_UNCHECKED");
    expect(unchecked?.severity).toBe("error");
  });
});

describe("AST-based type checking", () => {
  describe("any detection via AST walk", () => {
    it("detects any in variable type annotation via AST node", () => {
      const mod = makeModule("const x: any = 1;");
      const diags = typeCheck([mod], false);
      const anyDiags = diags.filter((d) => d.code === "STRICT_ANY");
      expect(anyDiags.length).toBeGreaterThan(0);
    });

    it("detects any in function parameter type annotation", () => {
      const mod = makeModule("function foo(x: any): void {}");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });

    it("detects any in function return type annotation", () => {
      const mod = makeModule("function foo(): any { return 1; }");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });

    it("detects any in generic type parameter", () => {
      const mod = makeModule("const x: Array<any> = [];");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });

    it("does not flag non-any keyword types", () => {
      const mod = makeModule(
        "const x: number = 1;\nconst y: string = '';\nconst z: boolean = true;",
      );
      const diags = typeCheck([mod], false);
      expect(diags.filter((d) => d.code === "STRICT_ANY")).toHaveLength(0);
    });

    it("detects multiple any annotations in one module", () => {
      const mod = makeModule(
        "const x: any = 1;\nfunction f(y: any): any { return y; }",
      );
      const diags = typeCheck([mod], false);
      const anyDiags = diags.filter((d) => d.code === "STRICT_ANY");
      expect(anyDiags.length).toBeGreaterThanOrEqual(3);
    });

    it("detects as any via source-text fallback", () => {
      // `as any` is stripped by the parser, so it's detected via source text
      const mod = makeSourceModule("const x = value as any;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });
  });

  describe("fallback for ASTs without type annotations", () => {
    it("uses source-text regex when AST lacks type nodes", () => {
      // Create a module with a minimal AST that has no type annotation nodes
      const mod = makeSourceModule("const x: any = 1;");
      const diags = typeCheck([mod], false);
      expect(diags.some((d) => d.code === "STRICT_ANY")).toBe(true);
    });
  });
});
