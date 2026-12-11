import { describe, it, expect } from "bun:test";
import {
  orderStream,
  type StreamChunk,
  DEFAULT_BUDGET,
} from "../../../src/build/stream-order.js";

const mkChunk = (id: string, opts: Partial<StreamChunk> = {}): StreamChunk => ({
  id,
  content: opts.content ?? `// chunk ${id}`,
  dependencies: opts.dependencies ?? [],
  isShared: opts.isShared ?? false,
  isHotPath: opts.isHotPath ?? false,
  isEntry: opts.isEntry ?? false,
});

describe("stream ordering", () => {
  it("shared chunks precede dependents", () => {
    const chunks = [
      mkChunk("B", { dependencies: ["A"] }),
      mkChunk("C", { dependencies: ["A"] }),
      mkChunk("A", { isShared: true }),
    ];
    const { chunks: ordered } = orderStream(chunks);
    const aIdx = ordered.findIndex((c) => c.id === "A");
    const bIdx = ordered.findIndex((c) => c.id === "B");
    const cIdx = ordered.findIndex((c) => c.id === "C");
    expect(aIdx).toBeLessThan(bIdx);
    expect(aIdx).toBeLessThan(cIdx);
  });

  it("hot-path chunks come first", () => {
    const chunks = [
      mkChunk("regular", {}),
      mkChunk("hot", { isHotPath: true }),
    ];
    const { chunks: ordered } = orderStream(chunks);
    expect(ordered[0].id).toBe("hot");
  });

  it("deterministic ordering", () => {
    const chunks = [mkChunk("A"), mkChunk("B"), mkChunk("C")];
    const r1 = orderStream(chunks);
    const r2 = orderStream(chunks);
    expect(r1.chunks.map((c) => c.id)).toEqual(r2.chunks.map((c) => c.id));
  });

  it("single chunk app works", () => {
    const { chunks } = orderStream([mkChunk("only")]);
    expect(chunks.length).toBe(1);
  });

  it("empty chunk list works", () => {
    const { chunks } = orderStream([]);
    expect(chunks.length).toBe(0);
  });

  it("circular shared dependencies handled", () => {
    const chunks = [
      mkChunk("A", { isShared: true, dependencies: ["B"] }),
      mkChunk("B", { isShared: true, dependencies: ["A"] }),
    ];
    const { chunks: ordered } = orderStream(chunks);
    expect(ordered.length).toBe(2);
  });

  it("warns when hot-path exceeds visible budget", () => {
    const bigContent = "x".repeat(10000);
    const chunks = [mkChunk("hot", { isHotPath: true, content: bigContent })];
    const { warnings } = orderStream(chunks);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0]).toContain("exceeding");
  });
});
