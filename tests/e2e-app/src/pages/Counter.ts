import {
  createElement,
  useState,
  useHead,
  useEffect,
} from "@asymmetric-effort/specifyjs";

export function Counter(): ReturnType<typeof createElement> {
  useHead({
    title: "Counter \u2014 SpecifyJS Test App",
    description: "Stateful counter demonstrating useState and event handling.",
  });

  const [count, setCount] = useState(0);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    setHistory((prev: string[]) => [...prev, `Count changed to ${count}`]);
  }, [count]);

  const increment = (): void => setCount((c: number) => c + 1);
  const decrement = (): void => setCount((c: number) => c - 1);
  const reset = (): void => setCount(0);

  return createElement(
    "div",
    null,
    createElement("h1", null, "Counter"),
    createElement(
      "p",
      { className: "page-subtitle" },
      "Tests stateful components: useState, event handlers, re-rendering, and useEffect.",
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Interactive Counter"),
      createElement(
        "div",
        { className: "counter-display", "data-testid": "counter-value" },
        String(count),
      ),
      createElement(
        "div",
        { className: "counter-controls" },
        createElement(
          "button",
          {
            className: "btn btn-primary",
            onClick: decrement,
            "data-testid": "btn-decrement",
          },
          "\u2212",
        ),
        createElement(
          "button",
          {
            className: "btn btn-secondary",
            onClick: reset,
            "data-testid": "btn-reset",
          },
          "Reset",
        ),
        createElement(
          "button",
          {
            className: "btn btn-primary",
            onClick: increment,
            "data-testid": "btn-increment",
          },
          "+",
        ),
      ),
    ),

    createElement(
      "section",
      { className: "section" },
      createElement("h2", null, "Effect Log"),
      createElement(
        "ul",
        { className: "feature-list", "data-testid": "effect-log" },
        ...history
          .slice(-5)
          .map((entry: string, i: number) =>
            createElement("li", { key: String(i) }, entry),
          ),
      ),
    ),
  );
}
