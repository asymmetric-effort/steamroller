import { describe, it, expect } from "bun:test";
import {
  parseCSV,
  csvToObjects,
  isCSVFile,
} from "../../../src/loaders/csv-loader.js";

describe("CSV loader", () => {
  it("detects .csv files", () => {
    expect(isCSVFile("data.csv")).toBe(true);
    expect(isCSVFile("data.tsv")).toBe(true);
    expect(isCSVFile("data.json")).toBe(false);
  });

  it("parses simple CSV", () => {
    const rows = parseCSV("a,b,c\n1,2,3");
    expect(rows.length).toBe(2);
    expect(rows[0]).toEqual(["a", "b", "c"]);
    expect(rows[1]).toEqual(["1", "2", "3"]);
  });

  it("parses quoted values", () => {
    const rows = parseCSV('"hello, world",test\n"a""b",c');
    expect(rows[0][0]).toBe("hello, world");
    expect(rows[1][0]).toBe('a"b');
  });

  it("parses TSV (tab-separated)", () => {
    const rows = parseCSV("a\tb\tc\n1\t2\t3");
    expect(rows[0]).toEqual(["a", "b", "c"]);
  });

  it("handles empty input", () => {
    expect(parseCSV("").length).toBe(0);
  });

  it("converts to objects with headers", () => {
    const rows = parseCSV("name,age\nAlice,30\nBob,25");
    const objects = csvToObjects(rows);
    expect(objects.length).toBe(2);
    expect(objects[0].name).toBe("Alice");
    expect(objects[0].age).toBe("30");
    expect(objects[1].name).toBe("Bob");
  });

  it("handles single-row CSV (no data rows)", () => {
    const rows = parseCSV("a,b,c");
    const objects = csvToObjects(rows);
    expect(objects.length).toBe(0);
  });
});
