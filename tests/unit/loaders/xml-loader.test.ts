import { describe, it, expect } from "bun:test";
import {
  isXMLFile,
  parseSimpleXML,
  xmlLoader,
} from "../../../src/loaders/xml-loader.js";

describe("xml-loader", () => {
  describe("isXMLFile", () => {
    it("detects .xml files", () => {
      expect(isXMLFile("data.xml")).toBe(true);
      expect(isXMLFile("/path/to/config.xml")).toBe(true);
    });

    it("detects .xsl and .xslt files", () => {
      expect(isXMLFile("transform.xsl")).toBe(true);
      expect(isXMLFile("transform.xslt")).toBe(true);
    });

    it("rejects non-XML files", () => {
      expect(isXMLFile("data.json")).toBe(false);
      expect(isXMLFile("styles.css")).toBe(false);
    });

    it("strips query params before checking", () => {
      expect(isXMLFile("data.xml?parsed")).toBe(true);
    });
  });

  describe("parseSimpleXML", () => {
    it("parses a simple element with text", () => {
      const result = parseSimpleXML("<name>John</name>");
      expect(result.name).toBe("John");
    });

    it("parses nested elements", () => {
      const xml = "<root><child>value</child></root>";
      const result = parseSimpleXML(xml);
      const root = result.root as Record<string, unknown>;
      expect(root.child).toBe("value");
    });

    it("parses attributes", () => {
      const xml = '<item id="1" type="test">content</item>';
      const result = parseSimpleXML(xml);
      const item = result.item as Record<string, unknown>;
      expect(item["@attrs"]).toEqual({ id: "1", type: "test" });
      expect(item["#text"]).toBe("content");
    });

    it("parses self-closing tags", () => {
      const xml = "<root><br/></root>";
      const result = parseSimpleXML(xml);
      const root = result.root as Record<string, unknown>;
      expect(root.br).toEqual({});
    });

    it("handles repeated children as arrays", () => {
      const xml = "<list><item>a</item><item>b</item></list>";
      const result = parseSimpleXML(xml);
      const list = result.list as Record<string, unknown>;
      expect(list.item).toEqual(["a", "b"]);
    });

    it("strips XML declaration", () => {
      const xml = '<?xml version="1.0"?><root>data</root>';
      const result = parseSimpleXML(xml);
      expect(result.root).toBe("data");
    });

    it("strips comments", () => {
      const xml = "<root><!-- comment -->value</root>";
      const result = parseSimpleXML(xml);
      expect(result.root).toBe("value");
    });

    it("returns empty object for empty input", () => {
      const result = parseSimpleXML("");
      expect(result).toEqual({});
    });
  });

  describe("xmlLoader plugin", () => {
    it("creates plugin with correct name", () => {
      const plugin = xmlLoader();
      expect(plugin.name).toBe("steamroller:xml");
    });

    it("returns null for non-XML files", () => {
      const plugin = xmlLoader();
      const result = (plugin.load as (id: string) => unknown)("data.json");
      expect(result).toBeNull();
    });
  });
});
