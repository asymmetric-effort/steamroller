import { describe, it, expect, beforeEach } from "bun:test";
import { detectDynamicCode } from "../../../src/diagnostics/dynamic-code.js";
import {
  clearDiagnostics,
  getCollectedDiagnostics,
} from "../../../src/diagnostics/formatter.js";

describe("diagnostics/dynamic-code", () => {
  beforeEach(() => {
    clearDiagnostics();
  });

  it("detects eval()", () => {
    const diags = detectDynamicCode('const x = eval("1+1");', "test.ts");
    expect(diags.length).toBeGreaterThanOrEqual(1);
    expect(diags[0].code).toBe("SR001");
    expect(diags[0].what).toContain("eval");
    expect(diags[0].file).toBe("test.ts");
    expect(diags[0].line).toBe(1);
    expect(diags[0].byteCost).toBeGreaterThan(0);
  });

  it("detects new Function()", () => {
    const diags = detectDynamicCode(
      'const fn = new Function("return 1");',
      "test.ts",
    );
    expect(diags.length).toBeGreaterThanOrEqual(1);
    expect(diags[0].code).toBe("SR002");
  });

  it("detects with statement", () => {
    const diags = detectDynamicCode("with (obj) { foo(); }", "test.ts");
    expect(diags.length).toBeGreaterThanOrEqual(1);
    expect(diags[0].code).toBe("SR003");
  });

  it("detects dynamic import()", () => {
    const diags = detectDynamicCode("const m = import(variable);", "test.ts");
    expect(diags.length).toBeGreaterThanOrEqual(1);
    expect(diags[0].code).toBe("SR004");
  });

  it("detects dynamic require()", () => {
    const diags = detectDynamicCode("const m = require(name);", "test.ts");
    expect(diags.length).toBeGreaterThanOrEqual(1);
    expect(diags[0].code).toBe("SR005");
  });

  it("detects computed exports", () => {
    const diags = detectDynamicCode("exports[name] = value;", "test.ts");
    expect(diags.length).toBeGreaterThanOrEqual(1);
    expect(diags[0].code).toBe("SR006");
  });

  it("includes package name for node_modules files", () => {
    const diags = detectDynamicCode(
      'eval("code")',
      "/project/node_modules/some-pkg/index.js",
    );
    expect(diags[0].packageName).toBe("some-pkg");
  });

  it("includes scoped package name", () => {
    const diags = detectDynamicCode(
      'eval("code")',
      "/project/node_modules/@scope/pkg/index.js",
    );
    expect(diags[0].packageName).toBe("@scope/pkg");
  });

  it("suppresses warnings for configured files", () => {
    const diags = detectDynamicCode(
      'eval("code")',
      "node_modules/legacy-pkg/index.js",
      { suppress: ["legacy-pkg"] },
    );
    expect(diags).toHaveLength(0);
  });

  it("returns no diagnostics for clean code", () => {
    const diags = detectDynamicCode(
      'import { foo } from "./bar";\nexport const x = foo();',
      "clean.ts",
    );
    expect(diags).toHaveLength(0);
  });

  it("includes why and fix fields", () => {
    const diags = detectDynamicCode('eval("x")', "test.ts");
    expect(diags[0].why).toBeTruthy();
    expect(diags[0].fix).toBeTruthy();
  });

  it("emits to global diagnostic collection", () => {
    detectDynamicCode('eval("x")', "test.ts");
    const collected = getCollectedDiagnostics();
    expect(collected.length).toBeGreaterThanOrEqual(1);
  });

  it("detects top-level side effects (SR007)", () => {
    const source = "initApp();\nconst x = 1;\nsetupRouter();";
    const diags = detectDynamicCode(source, "test.ts");
    const sideEffects = diags.filter((d) => d.code === "SR007");
    expect(sideEffects.length).toBeGreaterThanOrEqual(1);
    expect(sideEffects[0].what).toContain("side effect");
  });

  it("does not flag declarations as top-level side effects", () => {
    const source =
      'import { foo } from "./bar";\nconst x = 1;\nexport const y = 2;\nfunction z() {}';
    const diags = detectDynamicCode(source, "test.ts");
    const sideEffects = diags.filter((d) => d.code === "SR007");
    expect(sideEffects).toHaveLength(0);
  });
});
