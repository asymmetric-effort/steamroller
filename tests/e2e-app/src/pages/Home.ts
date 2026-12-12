import { createElement, useHead } from "@asymmetric-effort/specifyjs";

export function Home(): ReturnType<typeof createElement> {
  useHead({
    title: "Home \u2014 SpecifyJS Test App",
    description: "E2E test application for Steamroller bundler validation.",
  });

  return createElement(
    "div",
    null,
    createElement(
      "section",
      { className: "hero" },
      createElement("h1", null, "SpecifyJS Test App"),
      createElement(
        "p",
        { className: "hero-subtitle" },
        "An end-to-end test application that exercises SpecifyJS components, ",
        "state management, routing, CSS theming, and data imports.",
      ),
      createElement(
        "div",
        { className: "hero-badges" },
        createElement("span", { className: "badge" }, "SpecifyJS"),
        createElement(
          "span",
          { className: "badge badge-primary" },
          "Steamroller",
        ),
        createElement("span", { className: "badge" }, "E2E Tests"),
      ),
    ),
    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Test Coverage"),
      createElement(
        "div",
        { className: "feature-grid" },
        featureCard(
          "Routing",
          "Hash-based routing with 4 pages, active link highlighting, and direct URL access.",
        ),
        featureCard(
          "Components",
          "Gallery page showcases buttons, cards, tables, code blocks, lists, and badges.",
        ),
        featureCard(
          "State",
          "Counter page demonstrates useState, event handlers, and re-rendering.",
        ),
        featureCard(
          "Data",
          "Data page imports JSON, validates build-time constants, and shows environment info.",
        ),
        featureCard(
          "CSS Theming",
          "Light and dark mode via prefers-color-scheme with CSS custom properties.",
        ),
        featureCard(
          "SEO",
          "sitemap.xml, robots.txt, JSON-LD, noscript fallback, and meta tags.",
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
