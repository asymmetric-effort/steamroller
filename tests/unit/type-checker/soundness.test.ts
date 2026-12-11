/**
 * @module tests/unit/type-checker/soundness
 * @description Tests for soundness tracking — marking locations with
 * unsound types and querying the soundness map.
 */

import { describe, it, expect } from "bun:test";
import {
  buildSoundnessMap,
  isUnsound,
  getUnsoundEntry,
  getUnsoundCount,
} from "../../../src/type-checker/soundness.js";
import type { TypeCheckDiagnostic } from "../../../src/type-checker/index.js";

const makeDiag = (
  code: string,
  file: string,
  line: number,
  column: number,
): TypeCheckDiagnostic => ({
  code,
  message: `Test diagnostic: ${code}`,
  loc: { file, line, column },
  severity: "warning",
});

describe("buildSoundnessMap", () => {
  it("creates entries for STRICT_ANY diagnostics", () => {
    const diags = [makeDiag("STRICT_ANY", "a.ts", 1, 5)];
    const map = buildSoundnessMap(diags);
    expect(getUnsoundCount(map)).toBe(1);
    expect(isUnsound(map, "a.ts", 1, 5)).toBe(true);
  });

  it("creates entries for STRICT_CAST diagnostics", () => {
    const diags = [makeDiag("STRICT_CAST", "b.ts", 3, 10)];
    const map = buildSoundnessMap(diags);
    expect(isUnsound(map, "b.ts", 3, 10)).toBe(true);
  });

  it("creates entries for STRICT_UNCHECKED diagnostics", () => {
    const diags = [makeDiag("STRICT_UNCHECKED", "c.ts", 5, 0)];
    const map = buildSoundnessMap(diags);
    expect(isUnsound(map, "c.ts", 5, 0)).toBe(true);
  });

  it("creates entries for STRICT_NON_NULL_ASSERTION diagnostics", () => {
    const diags = [makeDiag("STRICT_NON_NULL_ASSERTION", "d.ts", 2, 8)];
    const map = buildSoundnessMap(diags);
    expect(isUnsound(map, "d.ts", 2, 8)).toBe(true);
  });

  it("ignores STRICT_TS_IGNORE diagnostics (not a type unsoundness)", () => {
    const diags = [makeDiag("STRICT_TS_IGNORE", "e.ts", 1, 0)];
    const map = buildSoundnessMap(diags);
    expect(getUnsoundCount(map)).toBe(0);
  });

  it("handles multiple diagnostics across files", () => {
    const diags = [
      makeDiag("STRICT_ANY", "a.ts", 1, 5),
      makeDiag("STRICT_CAST", "b.ts", 3, 10),
      makeDiag("STRICT_ANY", "a.ts", 7, 2),
    ];
    const map = buildSoundnessMap(diags);
    expect(getUnsoundCount(map)).toBe(3);
    expect(isUnsound(map, "a.ts", 1, 5)).toBe(true);
    expect(isUnsound(map, "b.ts", 3, 10)).toBe(true);
    expect(isUnsound(map, "a.ts", 7, 2)).toBe(true);
  });

  it("deduplicates same location", () => {
    const diags = [
      makeDiag("STRICT_ANY", "a.ts", 1, 5),
      makeDiag("STRICT_CAST", "a.ts", 1, 5),
    ];
    const map = buildSoundnessMap(diags);
    expect(getUnsoundCount(map)).toBe(1);
  });

  it("returns empty map for no diagnostics", () => {
    const map = buildSoundnessMap([]);
    expect(getUnsoundCount(map)).toBe(0);
  });

  it("returns empty map for non-unsound diagnostics only", () => {
    const diags = [makeDiag("STRICT_TS_IGNORE", "a.ts", 1, 0)];
    const map = buildSoundnessMap(diags);
    expect(getUnsoundCount(map)).toBe(0);
  });
});

describe("isUnsound", () => {
  it("returns false for clean locations", () => {
    const map = buildSoundnessMap([]);
    expect(isUnsound(map, "clean.ts", 1, 0)).toBe(false);
  });

  it("returns true for marked locations", () => {
    const map = buildSoundnessMap([makeDiag("STRICT_ANY", "a.ts", 5, 3)]);
    expect(isUnsound(map, "a.ts", 5, 3)).toBe(true);
  });

  it("returns false for wrong file", () => {
    const map = buildSoundnessMap([makeDiag("STRICT_ANY", "a.ts", 5, 3)]);
    expect(isUnsound(map, "b.ts", 5, 3)).toBe(false);
  });

  it("returns false for wrong line", () => {
    const map = buildSoundnessMap([makeDiag("STRICT_ANY", "a.ts", 5, 3)]);
    expect(isUnsound(map, "a.ts", 6, 3)).toBe(false);
  });
});

describe("getUnsoundEntry", () => {
  it("returns entry with correct fields", () => {
    const map = buildSoundnessMap([makeDiag("STRICT_ANY", "a.ts", 5, 3)]);
    const entry = getUnsoundEntry(map, "a.ts", 5, 3);
    expect(entry).toBeDefined();
    expect(entry!.file).toBe("a.ts");
    expect(entry!.line).toBe(5);
    expect(entry!.column).toBe(3);
    expect(entry!.reason).toBe("STRICT_ANY");
    expect(entry!.direct).toBe(true);
  });

  it("returns undefined for clean location", () => {
    const map = buildSoundnessMap([]);
    expect(getUnsoundEntry(map, "a.ts", 1, 0)).toBeUndefined();
  });
});

describe("transitive propagation", () => {
  it("marks variable initialized from unsound binding as transitively unsound", () => {
    const code = "const x: any = 1;\nconst y = x;\n";
    const { parse } = require("../../../src/parser/parser.ts");
    const ast = parse(code, { sourceType: "module", typescript: true });

    const diags: TypeCheckDiagnostic[] = [
      makeDiag("STRICT_ANY", "test.ts", 1, 9),
    ];

    const map = buildSoundnessMap(diags, [{ file: "test.ts", code, ast }]);

    // x is directly unsound
    expect(isUnsound(map, "test.ts", 1, 9)).toBe(true);
    // y should be transitively unsound (initialized from x)
    expect(getUnsoundCount(map)).toBeGreaterThan(1);

    // Find the entry for y
    let yEntry: ReturnType<typeof getUnsoundEntry> = undefined;
    for (const [, entry] of map) {
      if (!entry.direct) {
        yEntry = entry;
      }
    }
    expect(yEntry).toBeDefined();
    expect(yEntry!.direct).toBe(false);
    expect(yEntry!.reason).toBe("STRICT_UNCHECKED");
  });

  it("propagates through chains: x→y→z", () => {
    const code = "const x: any = 1;\nconst y = x;\nconst z = y;\n";
    const { parse } = require("../../../src/parser/parser.ts");
    const ast = parse(code, { sourceType: "module", typescript: true });

    const diags: TypeCheckDiagnostic[] = [
      makeDiag("STRICT_ANY", "test.ts", 1, 9),
    ];

    const map = buildSoundnessMap(diags, [{ file: "test.ts", code, ast }]);

    // x direct, y and z transitive
    const transitiveEntries = [...map.values()].filter((e) => !e.direct);
    expect(transitiveEntries.length).toBeGreaterThanOrEqual(2);
  });

  it("does not propagate from sound bindings", () => {
    const code = "const x: number = 1;\nconst y = x;\n";
    const { parse } = require("../../../src/parser/parser.ts");
    const ast = parse(code, { sourceType: "module", typescript: true });

    const map = buildSoundnessMap([], [{ file: "test.ts", code, ast }]);
    expect(getUnsoundCount(map)).toBe(0);
  });
});
