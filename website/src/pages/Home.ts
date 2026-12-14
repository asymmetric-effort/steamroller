import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Home(): ReturnType<typeof createElement> {
  useHead({
    title: "Steamroller \u2014 TypeScript Optimizer for SpecifyJS",
    description:
      "A zero-dependency TypeScript-only optimizer and bundler for SpecifyJS with esbuild/Rollup/Vite parity, source maps, syntax downleveling, and dev server.",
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
        " with esbuild/Rollup/Vite parity, source maps, syntax downleveling, and zero dependencies.",
      ),
      createElement(
        "div",
        { className: "hero-badges" },
        createElement("span", { className: "badge" }, "TypeScript-Only"),
        createElement(
          "span",
          { className: "badge badge-primary" },
          "Zero Dependencies",
        ),
        createElement("span", { className: "badge" }, "Source Maps"),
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
          "import { build } from '@asymmetric-effort/steamroller';\n\n" +
            "await build({\n" +
            "  entryPoints: ['src/main.ts'],\n" +
            "  outdir: 'dist',\n" +
            "  format: 'esm',\n" +
            "  sourcemap: true,\n" +
            "});",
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
          "Parses TypeScript and TSX directly. Type annotations stripped, enums and namespaces compiled.",
        ),
        featureCard(
          "ES, IIFE & CJS Output",
          "Three output formats: ES modules, IIFE for bootstrap scripts, and CommonJS for npm packages.",
        ),
        featureCard(
          "Source Maps & Downleveling",
          "Full source maps (separate, inline, hidden). Optional syntax downleveling to es2020/es2021/es2022.",
        ),
        featureCard(
          "Dev Server & HMR",
          "Built-in dev server with HTTPS, hot module replacement, watch mode, and preview server.",
        ),
        featureCard(
          "Tree-Shaking & Splitting",
          "Statement-level dead code elimination with multi-pass analysis. Code splitting via dynamic imports.",
        ),
        featureCard(
          "Zero Dependencies",
          "The entire bundler is self-contained TypeScript. No runtime dependencies to audit or update.",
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
