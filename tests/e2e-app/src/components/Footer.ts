import { createElement } from "@asymmetric-effort/specifyjs";

export function Footer(): ReturnType<typeof createElement> {
  return createElement(
    "footer",
    { className: "footer" },
    createElement(
      "div",
      { className: "footer-inner" },
      createElement("span", null, "E2E Test App v1.0.0"),
      createElement("span", null, " \u2022 "),
      createElement("span", null, "Built with SpecifyJS + Steamroller"),
    ),
  );
}
