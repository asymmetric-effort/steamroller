import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Home(): ReturnType<typeof createElement> {
  useHead({
    title: "Steamroller \u2014 TypeScript Optimizer for SpecifyJS",
    description:
      "A TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, single-stream zstd delivery, safety guards, and strict mode.",
    keywords:
      "steamroller, specifyjs, bundler, optimizer, typescript, zstd, safety-guards",
    canonical: "https://steamroller.asymmetric-effort.com",
    og: {
      title: "Steamroller \u2014 TypeScript Optimizer for SpecifyJS",
      type: "website",
      url: "https://steamroller.asymmetric-effort.com",
    },
  });

  return createElement(
    "div",
    null,
    createElement(
      "section",
      { className: "hero" },
      createElement("img", {
        src: "/logo.png",
        alt: "Steamroller",
        className: "hero-logo",
        width: 96,
        height: 96,
      }),
      createElement("h1", null, "Steamroller"),
      createElement(
        "p",
        { className: "hero-subtitle" },
        "A TypeScript-only optimizer for ",
        createElement(
          "a",
          {
            href: "https://specifyjs.com",
            target: "_blank",
            rel: "noopener noreferrer",
          },
          "SpecifyJS",
        ),
        " with esbuild/Rollup/Vite parity, single-stream zstd delivery, and safety guards.",
      ),
      createElement(
        "div",
        { className: "hero-badges" },
        createElement("span", { className: "badge" }, "TypeScript-Only Input"),
        createElement(
          "span",
          { className: "badge badge-primary" },
          "Zstd Streaming",
        ),
        createElement("span", { className: "badge" }, "Safety Guards"),
        createElement("span", { className: "badge" }, "Strict Mode"),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Installation"),
      createElement(
        "pre",
        null,
        createElement("code", null, "bun add @asymmetric-effort/steamroller"),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Quick Start"),
      createElement(
        "pre",
        null,
        createElement(
          "code",
          null,
          "import { rollup } from '@asymmetric-effort/steamroller';\n\n" +
            "const bundle = await rollup({\n" +
            "  input: 'src/main.ts',\n" +
            "});\n\n" +
            "await bundle.write({\n" +
            "  file: 'dist/bundle.js',\n" +
            "  format: 'es',\n" +
            "});\n\n" +
            "await bundle.close();",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Why Steamroller?"),
      createElement(
        "div",
        { className: "feature-grid" },
        featureCard(
          "TypeScript-Only Input",
          "Source files are TypeScript. Type annotations are stripped, enums and namespaces are compiled.",
        ),
        featureCard(
          "Zstd Single-Stream Delivery",
          "Production output is zstd-compressed and delivered as a single stream at 64 kbps.",
        ),
        featureCard(
          "Safety Guards & Strict Mode",
          "Number guards, array bounds checks, and error handling diagnostics catch bugs at build time.",
        ),
        featureCard(
          "Load Planner & Diagnostics",
          "Prioritized chunk loading with budget enforcement and structured diagnostic output.",
        ),
      ),
    ),
  );
}

function featureCard(
  title: string,
  description: string,
): ReturnType<typeof createElement> {
  return createElement(
    "div",
    { className: "feature-card" },
    createElement("h3", null, title),
    createElement("p", null, description),
  );
}
