import { describe, it, expect } from "bun:test";
import {
  checkLoadBudget,
  validateBudgetMarks,
  DEFAULT_MARKS,
  BYTES_PER_SECOND,
} from "../../../src/build/load-budget.js";

describe("load budget verification", () => {
  it("all marks met when output is small", () => {
    const result = checkLoadBudget([1000]); // 1KB total
    expect(result.passed).toBe(true);
    expect(result.violations.length).toBe(0);
  });

  it("reports visible mark miss", () => {
    const result = checkLoadBudget([12000]); // 12KB > 8KB visible
    expect(result.passed).toBe(false);
    const vis = result.violations.find((v) => v.mark === "visible");
    expect(vis).toBeDefined();
    expect(vis!.actualBytes).toBe(12000);
    expect(vis!.budgetBytes).toBe(8192);
    expect(vis!.overageBytes).toBe(12000 - 8192);
  });

  it("reports interactive mark miss", () => {
    const result = checkLoadBudget([45000]); // 45KB > 40KB interactive
    const inter = result.violations.find((v) => v.mark === "interactive");
    expect(inter).toBeDefined();
    expect(inter!.message).toContain("interactive");
    expect(inter!.message).toContain("45,000");
  });

  it("reports multiple marks missed", () => {
    const result = checkLoadBudget([90000]); // exceeds all three
    expect(result.violations.length).toBe(3);
  });

  it("exact boundary passes (inclusive)", () => {
    const result = checkLoadBudget([40960]); // exactly 40KB
    const inter = result.marks.find((m) => m.name === "interactive");
    expect(inter!.passed).toBe(true);
  });

  it("uses 8192 bytes per second", () => {
    expect(BYTES_PER_SECOND).toBe(8192);
  });

  it("empty build doesn't crash", () => {
    const result = checkLoadBudget([]);
    expect(result.passed).toBe(true);
  });

  it("validates non-numeric budget marks", () => {
    expect(() =>
      validateBudgetMarks([
        { name: "bad", bytes: "not a number" as any, description: "bad" },
      ]),
    ).toThrow(/non-numeric/);
  });

  it("validates zero budget marks", () => {
    expect(() =>
      validateBudgetMarks([{ name: "bad", bytes: 0, description: "bad" }]),
    ).toThrow(/non-positive/);
  });

  it("validates negative budget marks", () => {
    expect(() =>
      validateBudgetMarks([{ name: "bad", bytes: -100, description: "bad" }]),
    ).toThrow(/non-positive/);
  });

  it("default marks have correct values", () => {
    expect(DEFAULT_MARKS.length).toBe(3);
    expect(DEFAULT_MARKS[0].bytes).toBe(8192);
    expect(DEFAULT_MARKS[1].bytes).toBe(40960);
    expect(DEFAULT_MARKS[2].bytes).toBe(81920);
  });

  it("report format includes budget details", () => {
    const result = checkLoadBudget([50000]);
    const v = result.violations.find((v) => v.mark === "interactive");
    expect(v!.message).toContain("Load budget exceeded");
    expect(v!.message).toContain("interactive");
    expect(v!.message).toContain("over by");
  });
});
