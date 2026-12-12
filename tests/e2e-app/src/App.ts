import { createElement, Router, Route } from "@asymmetric-effort/specifyjs";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";
import { Home } from "./pages/Home";
import { Gallery } from "./pages/Gallery";
import { Counter } from "./pages/Counter";
import { DataPage } from "./pages/DataPage";

export function App(): ReturnType<typeof createElement> {
  return createElement(
    "div",
    null,
    createElement(Nav, null),
    createElement(
      "main",
      { className: "main" },
      createElement(
        Router,
        null,
        createElement(Route, { path: "/", component: Home, exact: true }),
        createElement(Route, {
          path: "/gallery",
          component: Gallery,
          exact: true,
        }),
        createElement(Route, {
          path: "/counter",
          component: Counter,
          exact: true,
        }),
        createElement(Route, {
          path: "/data",
          component: DataPage,
          exact: true,
        }),
      ),
    ),
    createElement(Footer, null),
  );
}
