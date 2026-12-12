import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Gallery(): ReturnType<typeof createElement> {
  useHead({
    title: "Component Gallery \u2014 SpecifyJS Test App",
    description: "Showcase of all UI components used in the test application.",
  });

  return createElement(
    "div",
    null,
    createElement("h1", null, "Component Gallery"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Every component rendered here must appear identically before and after Steamroller processing.",
    ),

    // Buttons
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-buttons" },
      createElement("h2", null, "Buttons"),
      createElement(
        "div",
        { className: "gallery-row" },
        createElement("button", { className: "btn btn-primary" }, "Primary"),
        createElement(
          "button",
          { className: "btn btn-secondary" },
          "Secondary",
        ),
        createElement(
          "button",
          { className: "btn", disabled: true },
          "Disabled",
        ),
      ),
    ),

    // Cards
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-cards" },
      createElement("h2", null, "Cards"),
      createElement(
        "div",
        { className: "feature-grid" },
        createElement(
          "div",
          { className: "feature-card" },
          createElement("h3", null, "Card Title"),
          createElement(
            "p",
            null,
            "Card body text with some content to verify rendering.",
          ),
        ),
        createElement(
          "div",
          { className: "feature-card" },
          createElement("h3", null, "Another Card"),
          createElement(
            "p",
            null,
            "Second card to verify grid layout works correctly.",
          ),
        ),
        createElement(
          "div",
          { className: "feature-card" },
          createElement("h3", null, "Third Card"),
          createElement(
            "p",
            null,
            "Third card to test 3-column responsive grid.",
          ),
        ),
      ),
    ),

    // Table
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-table" },
      createElement("h2", null, "Table"),
      createElement(
        "table",
        { className: "table" },
        createElement(
          "thead",
          null,
          createElement(
            "tr",
            null,
            createElement("th", null, "Feature"),
            createElement("th", null, "Status"),
            createElement("th", null, "Notes"),
          ),
        ),
        createElement(
          "tbody",
          null,
          tableRow("Routing", "Working", "Hash-based with 4 routes"),
          tableRow("State", "Working", "useState with re-render"),
          tableRow("CSS", "Working", "Light + dark themes"),
          tableRow("Data", "Working", "JSON imports, env vars"),
          tableRow("SEO", "Working", "sitemap, robots, JSON-LD"),
        ),
      ),
    ),

    // Code block
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-code" },
      createElement("h2", null, "Code Block"),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          'import { rollup } from "@asymmetric-effort/steamroller";\n\n' +
            "const bundle = await rollup({\n" +
            '  input: "src/main.ts",\n' +
            "  strict: true,\n" +
            "});\n\n" +
            'await bundle.write({ dir: "dist", format: "es" });',
        ),
      ),
    ),

    // List
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-list" },
      createElement("h2", null, "Feature List"),
      createElement(
        "ul",
        { className: "feature-list" },
        createElement("li", null, "TypeScript-only input"),
        createElement("li", null, "Zstd single-stream delivery"),
        createElement("li", null, "Safety guards and strict mode"),
        createElement("li", null, "Statement-level tree-shaking"),
        createElement("li", null, "Load planner with priority hints"),
      ),
    ),

    // Badges
    createElement(
      "section",
      { className: "section", "data-testid": "gallery-badges" },
      createElement("h2", null, "Badges"),
      createElement(
        "div",
        { className: "hero-badges" },
        createElement("span", { className: "badge" }, "Default"),
        createElement("span", { className: "badge badge-primary" }, "Primary"),
        createElement("span", { className: "badge badge-success" }, "Success"),
        createElement("span", { className: "badge badge-warning" }, "Warning"),
        createElement("span", { className: "badge badge-danger" }, "Danger"),
      ),
    ),
  );
}

function tableRow(
  feature: string,
  status: string,
  notes: string,
): ReturnType<typeof createElement> {
  return createElement(
    "tr",
    null,
    createElement("td", null, feature),
    createElement("td", null, status),
    createElement("td", null, notes),
  );
}
