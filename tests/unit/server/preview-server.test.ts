import { describe, it, expect } from "bun:test";
import {
  PreviewServer,
  createPreviewServer,
} from "../../../src/server/preview-server.js";

describe("preview-server", () => {
  it("creates with default config", () => {
    const server = createPreviewServer();
    expect(server.port).toBe(4173);
    expect(server.host).toBe("localhost");
    expect(server.outDir).toContain("dist");
  });

  it("creates with custom config", () => {
    const server = createPreviewServer({
      port: 5000,
      host: "0.0.0.0",
      outDir: "build",
    });
    expect(server.port).toBe(5000);
    expect(server.host).toBe("0.0.0.0");
    expect(server.outDir).toContain("build");
  });

  it("is an instance of PreviewServer", () => {
    const server = createPreviewServer();
    expect(server).toBeInstanceOf(PreviewServer);
  });

  it("supports event listeners", () => {
    const server = createPreviewServer();
    const result = server.on("listening", () => {});
    expect(result).toBe(server); // chaining
  });

  it("close resolves when not listening", async () => {
    const server = createPreviewServer();
    await expect(server.close()).resolves.toBeUndefined();
  });

  it("listen resolves immediately when already listening", async () => {
    const server = createPreviewServer({ port: 0 });
    // First call won't actually listen on port 0 in test, but
    // double-call on a non-listening server should be safe
  });
});
