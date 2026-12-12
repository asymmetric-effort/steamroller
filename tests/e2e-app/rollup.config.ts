import { defineConfig } from "@asymmetric-effort/steamroller";
import { specifyJsBuiltinPlugin } from "@asymmetric-effort/steamroller";

export default defineConfig({
  input: "src/main.ts",
  output: {
    dir: "dist-steamroller",
    format: "es",
    entryFileNames: "assets/[name]-[hash].js",
    assetFileNames: "assets/[name]-[hash][extname]",
  },
  plugins: [
    specifyJsBuiltinPlugin({
      seo: {
        siteUrl: "http://localhost:4200",
        routes: [
          { path: "/" },
          { path: "/gallery" },
          { path: "/counter" },
          { path: "/data" },
        ],
      },
      noscript: "<h1>SpecifyJS Test App</h1><p>JavaScript is required.</p>",
      version: "1.0.0",
      notFoundPage:
        '<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=/"></head><body>Redirecting...</body></html>',
    }),
  ],
});
