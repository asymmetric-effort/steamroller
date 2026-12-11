import { describe, it, expect } from "bun:test";
import {
  buildPrioritizationTable,
  type ChunkDescriptor,
} from "../../../src/build/prioritization-table.js";

const mkChunk = (
  name: string,
  opts: Partial<ChunkDescriptor> = {},
): ChunkDescriptor => ({
  name,
  byteSize: opts.byteSize ?? 1000,
  isEntry: opts.isEntry ?? false,
  isBootstrap: opts.isBootstrap ?? false,
  isShared: opts.isShared ?? false,
  hasOnLoadHandler: opts.hasOnLoadHandler ?? false,
});

describe("prioritization table", () => {
  it("tier 1: bootstrap and entry chunks come first", () => {
    const table = buildPrioritizationTable([
      mkChunk("applet", { byteSize: 500 }),
      mkChunk("bootstrap", { isBootstrap: true, byteSize: 200 }),
      mkChunk("entry", { isEntry: true, byteSize: 300 }),
    ]);
    expect(table[0].tier).toBe(1);
    expect(table[1].tier).toBe(1);
    expect(table[2].tier).toBe(3);
  });

  it("tier 2: shared chunks after hot-path", () => {
    const table = buildPrioritizationTable([
      mkChunk("shared", { isShared: true }),
      mkChunk("entry", { isEntry: true }),
    ]);
    expect(table[0].tier).toBe(1); // entry
    expect(table[1].tier).toBe(2); // shared
  });

  it("tier 3: applets sorted smallest-first", () => {
    const table = buildPrioritizationTable([
      mkChunk("big", { byteSize: 5000 }),
      mkChunk("small", { byteSize: 100 }),
      mkChunk("medium", { byteSize: 2000 }),
    ]);
    expect(table[0].name).toBe("small");
    expect(table[1].name).toBe("medium");
    expect(table[2].name).toBe("big");
  });

  it("each entry has name, tier, and byteSize", () => {
    const table = buildPrioritizationTable([mkChunk("test", { byteSize: 42 })]);
    expect(table[0].name).toBe("test");
    expect(table[0].tier).toBe(3);
    expect(table[0].byteSize).toBe(42);
  });

  it("empty input produces empty table", () => {
    expect(buildPrioritizationTable([]).length).toBe(0);
  });

  it("on-load handlers are tier 1", () => {
    const table = buildPrioritizationTable([
      mkChunk("handler", { hasOnLoadHandler: true }),
    ]);
    expect(table[0].tier).toBe(1);
  });
});
