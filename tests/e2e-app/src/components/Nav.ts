import { createElement, Link } from "@asymmetric-effort/specifyjs";

export function Nav(): ReturnType<typeof createElement> {
  return createElement(
    "nav",
    { className: "nav" },
    createElement(
      "div",
      { className: "nav-inner" },
      createElement(
        Link,
        { to: "/", className: "nav-brand" },
        createElement("span", { className: "nav-logo" }, "\u2699"),
        "Test App",
      ),
      createElement(
        "div",
        { className: "nav-links" },
        createElement(
          Link,
          { to: "/", exact: true, activeClassName: "active" },
          "Home",
        ),
        createElement(
          Link,
          { to: "/gallery", activeClassName: "active" },
          "Gallery",
        ),
        createElement(
          Link,
          { to: "/counter", activeClassName: "active" },
          "Counter",
        ),
        createElement(Link, { to: "/data", activeClassName: "active" }, "Data"),
      ),
    ),
  );
}
