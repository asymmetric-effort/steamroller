import { describe, it, expect } from "bun:test";
import { createLazyLoader } from "../../../src/build/lazy-loader.js";

describe("lazy loader", () => {
  it("event-driven request uses high priority", async () => {
    let lastPriority: string = "";
    const loader = createLazyLoader({
      priorityTable: [{ name: "mod", tier: 2, byteSize: 100 }],
      fetchChunk: async (name, priority) => {
        lastPriority = priority;
        return "code";
      },
    });

    await loader.requestChunk("mod");
    expect(lastPriority).toBe("high");
  });

  it("loaded chunks are not re-fetched", async () => {
    let fetchCount = 0;
    const loader = createLazyLoader({
      priorityTable: [],
      fetchChunk: async () => {
        fetchCount++;
        return "";
      },
    });

    await loader.requestChunk("mod");
    await loader.requestChunk("mod");
    expect(fetchCount).toBe(1);
  });

  it("getState reports loaded chunks", async () => {
    const loader = createLazyLoader({
      priorityTable: [],
      fetchChunk: async () => "",
    });

    await loader.requestChunk("mod");
    expect(loader.getState().loaded.has("mod")).toBe(true);
  });

  it("parallel not allowed before delay", () => {
    const loader = createLazyLoader({
      priorityTable: [],
      parallelDelay: 60000,
      fetchChunk: async () => "",
    });

    expect(loader.getState().parallelAllowed).toBe(false);
  });

  it("parallel allowed after delay", () => {
    const loader = createLazyLoader({
      priorityTable: [],
      parallelDelay: 0, // immediate
      fetchChunk: async () => "",
    });

    expect(loader.getState().parallelAllowed).toBe(true);
  });

  it("startIdlePrefetch is callable without error", () => {
    const loader = createLazyLoader({
      priorityTable: [{ name: "idle", tier: 3, byteSize: 50 }],
      parallelDelay: 0,
      fetchChunk: async () => "",
    });

    expect(() => loader.startIdlePrefetch()).not.toThrow();
  });
});
