import { createElement, useHead } from "@asymmetric-effort/specifyjs";
import appConfig from "../data/config.json";

export function DataPage(): ReturnType<typeof createElement> {
  useHead({
    title: "Data \u2014 SpecifyJS Test App",
    description:
      "Tests data imports, environment variables, and build-time constants.",
  });

  const mode = import.meta.env?.MODE ?? "unknown";
  const isProd = import.meta.env?.PROD ?? false;

  return createElement(
    "div",
    null,
    createElement("h1", null, "Data & Environment"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Tests JSON imports, build-time constants, and environment variable injection.",
    ),

    // JSON import
    createElement(
      "section",
      { className: "section", "data-testid": "json-import" },
      createElement("h2", null, "JSON Import"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Key"),
            createElement("th", null, "Value"),
          ),
        ),
        createElement(
          "tbody",
          null,
          dataRow(
            "name",
            (appConfig as Record<string, unknown>).name as string,
          ),
          dataRow(
            "version",
            (appConfig as Record<string, unknown>).version as string,
          ),
          dataRow(
            "features count",
            String(
              ((appConfig as Record<string, unknown>).features as string[])
                ?.length ?? 0,
            ),
          ),
        ),
      ),
    ),

    // Environment variables
    createElement(
      "section",
      { className: "section", "data-testid": "env-vars" },
      createElement("h2", null, "Environment Variables"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Variable"),
            createElement("th", null, "Value"),
          ),
        ),
        createElement(
          "tbody",
          null,
          dataRow("import.meta.env.MODE", mode),
          dataRow("import.meta.env.PROD", String(isProd)),
        ),
      ),
    ),
  );
}

function dataRow(key: string, value: string): ReturnType<typeof createElement> {
  return createElement(
    "tr",
    null,
    createElement("td", null, createElement("code", null, key)),
    createElement(
      "td",
      { "data-testid": `data-${key.replace(/[.\s]/g, "-")}` },
      value,
    ),
  );
}
