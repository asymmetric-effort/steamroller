import { describe, it, expect } from "bun:test";
import {
  isVitePlugin,
  adaptViteEnforce,
  filterByApply,
  runTransformIndexHtml,
  runViteConfigHooks,
} from "../../../src/plugins/vite-compat.js";
import type { Plugin } from "../../../src/types.js";

const makePlugin = (
  name: string,
  extra: Record<string, unknown> = {},
): Plugin => ({ name, ...extra }) as unknown as Plugin;

describe("vite-compat", () => {
  describe("isVitePlugin", () => {
    it("detects enforce field", () => {
      expect(isVitePlugin(makePlugin("p", { enforce: "pre" }))).toBe(true);
    });

    it("detects apply field", () => {
      expect(isVitePlugin(makePlugin("p", { apply: "build" }))).toBe(true);
    });

    it("detects configResolved field", () => {
      expect(isVitePlugin(makePlugin("p", { configResolved: () => {} }))).toBe(
        true,
      );
    });

    it("returns false for plain Rollup plugin", () => {
      expect(isVitePlugin(makePlugin("p"))).toBe(false);
    });
  });

  describe("adaptViteEnforce", () => {
    it("sorts pre before normal before post", () => {
      const plugins = [
        makePlugin("normal"),
        makePlugin("post", { enforce: "post" }),
        makePlugin("pre", { enforce: "pre" }),
      ];
      const sorted = adaptViteEnforce(plugins);
      expect(sorted[0].name).toBe("pre");
      expect(sorted[1].name).toBe("normal");
      expect(sorted[2].name).toBe("post");
    });

    it("preserves order within same enforce group", () => {
      const plugins = [makePlugin("a"), makePlugin("b")];
      const sorted = adaptViteEnforce(plugins);
      expect(sorted[0].name).toBe("a");
      expect(sorted[1].name).toBe("b");
    });
  });

  describe("filterByApply", () => {
    it("keeps plugins without apply field", () => {
      const plugins = [makePlugin("a")];
      expect(filterByApply(plugins, "build", "production")).toHaveLength(1);
    });

    it("filters by build command", () => {
      const plugins = [
        makePlugin("build-only", { apply: "build" }),
        makePlugin("serve-only", { apply: "serve" }),
      ];
      const filtered = filterByApply(plugins, "build", "production");
      expect(filtered).toHaveLength(1);
      expect(filtered[0].name).toBe("build-only");
    });

    it("filters by serve command", () => {
      const plugins = [
        makePlugin("build-only", { apply: "build" }),
        makePlugin("serve-only", { apply: "serve" }),
      ];
      const filtered = filterByApply(plugins, "serve", "development");
      expect(filtered).toHaveLength(1);
      expect(filtered[0].name).toBe("serve-only");
    });
  });

  describe("runTransformIndexHtml", () => {
    it("passes through when no plugins have the hook", async () => {
      const html = "<html><body></body></html>";
      const result = await runTransformIndexHtml([makePlugin("p")], html, {
        path: "/",
        filename: "index.html",
      });
      expect(result).toBe(html);
    });

    it("applies string return", async () => {
      const plugin = makePlugin("p", {
        transformIndexHtml: () => "<html><body>modified</body></html>",
      });
      const result = await runTransformIndexHtml(
        [plugin],
        "<html><body></body></html>",
        {
          path: "/",
          filename: "index.html",
        },
      );
      expect(result).toContain("modified");
    });

    it("applies tag descriptors", async () => {
      const plugin = makePlugin("p", {
        transformIndexHtml: () => [
          {
            tag: "meta",
            attrs: { name: "test", content: "value" },
            injectTo: "head",
          },
        ],
      });
      const result = await runTransformIndexHtml(
        [plugin],
        "<html><head></head><body></body></html>",
        { path: "/", filename: "index.html" },
      );
      expect(result).toContain('<meta name="test" content="value" />');
    });
  });

  describe("runViteConfigHooks", () => {
    it("merges config from plugins", async () => {
      const plugin = makePlugin("p", {
        config: () => ({ base: "./" }),
      });
      const result = await runViteConfigHooks(
        [plugin],
        {},
        { mode: "production", command: "build" },
      );
      expect(result.base).toBe("./");
    });

    it("skips plugins without config hook", async () => {
      const result = await runViteConfigHooks(
        [makePlugin("p")],
        { a: 1 },
        { mode: "production", command: "build" },
      );
      expect(result.a).toBe(1);
    });
  });
});
