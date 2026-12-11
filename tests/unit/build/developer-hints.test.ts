import { describe, it, expect } from "bun:test";
import {
  applyHints,
  manualChunksToHints,
} from "../../../src/build/developer-hints.js";
import type { PriorityEntry } from "../../../src/build/prioritization-table.js";

describe("developer hints", () => {
  const baseTable: PriorityEntry[] = [
    { name: "entry", tier: 1, byteSize: 2000 },
    { name: "shared", tier: 2, byteSize: 3000 },
    { name: "analytics", tier: 3, byteSize: 5000 },
  ];

  it("honors hint that doesn't violate budget", () => {
    const { table } = applyHints(baseTable, [{ name: "analytics", tier: 2 }]);
    const analytics = table.find((e) => e.name === "analytics");
    expect(analytics?.tier).toBe(2);
  });

  it("warns when hint violates budget", () => {
    // Push a large chunk to tier 1 — total might exceed visible budget
    const bigTable: PriorityEntry[] = [
      { name: "big", tier: 3, byteSize: 50000 },
    ];
    const { warnings, hasBudgetViolation } = applyHints(bigTable, [
      { name: "big", tier: 1 },
    ]);
    expect(hasBudgetViolation).toBe(true);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0]).toContain("big");
  });

  it("no warnings for empty hints", () => {
    const { warnings } = applyHints(baseTable, []);
    expect(warnings.length).toBe(0);
  });

  it("re-sorts table by tier after hint application", () => {
    const { table } = applyHints(baseTable, [{ name: "analytics", tier: 1 }]);
    // All tier-1 entries should come before tier-2
    const tiers = table.map((e) => e.tier);
    for (let i = 1; i < tiers.length; i++) {
      expect(tiers[i]).toBeGreaterThanOrEqual(tiers[i - 1]);
    }
  });

  it("manualChunksToHints converts Vite config to hints", () => {
    const hints = manualChunksToHints({
      vendor: ["react", "react-dom"],
      utils: ["lodash"],
    });
    expect(hints.length).toBe(2);
    expect(hints[0].name).toBe("vendor");
    expect(hints[0].tier).toBe(2);
  });

  it("warning message includes hint name and byte details", () => {
    const bigTable: PriorityEntry[] = [
      { name: "heavy", tier: 3, byteSize: 100000 },
    ];
    const { warnings } = applyHints(bigTable, [{ name: "heavy", tier: 1 }]);
    expect(warnings[0]).toContain("heavy");
    expect(warnings[0]).toContain("bytes");
  });
});
