# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pdv.playwright.ts >> Component Gallery >> renders code block with syntax
- Location: e2e/pdv.playwright.ts:105:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('[data-testid="gallery-code"]').locator('pre code')
Timeout: 5000ms
- Expected substring  - 1
+ Received string     + 8

- @asymmetric-effort/steamroller
+
+
+ const bundle = await rollup({
+   input: "src/main.ts",
+   strict: true,
+ });
+
+ await bundle.write({ dir: "dist", format: "es" });

Call log:
  - Expect "toContainText" locator('[data-testid="gallery-code"]').locator('pre code') with timeout 5000ms
  - waiting for locator('[data-testid="gallery-code"]').locator('pre code')
    14 × locator resolved to <code>↵↵const bundle = await rollup({↵  input: "src/mai…</code>
       - unexpected value "

const bundle = await rollup({
  input: "src/main.ts",
  strict: true,
});

await bundle.write({ dir: "dist", format: "es" });"

```

```yaml
- code: "const bundle = await rollup({ input: \"src/main.ts\", strict: true, }); await bundle.write({ dir: \"dist\", format: \"es\" });"
```

# Test source

```ts
  8   |  *   # Against Vite build:
  9   |  *   cd tests/e2e-app && bun run build:vite && bun run preview:vite &
  10  |  *   BASE_URL=http://localhost:4200 bun run test:pdv
  11  |  *
  12  |  *   # Against Steamroller build:
  13  |  *   cd tests/e2e-app && bun run build:steamroller && bun run preview:steamroller &
  14  |  *   BASE_URL=http://localhost:4200 bun run test:pdv
  15  |  */
  16  | 
  17  | import { test, expect } from "@playwright/test";
  18  | 
  19  | const BASE = process.env.BASE_URL ?? "http://localhost:4200";
  20  | 
  21  | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  22  | // 1. Routing
  23  | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  24  | 
  25  | test.describe("Routing", () => {
  26  |   test("/ renders Home page with correct heading", async ({ page }) => {
  27  |     await page.goto(BASE);
  28  |     await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");
  29  |   });
  30  | 
  31  |   test("/#/gallery renders Gallery page", async ({ page }) => {
  32  |     await page.goto(`${BASE}/#/gallery`);
  33  |     await expect(page.locator("h1")).toHaveText("Component Gallery");
  34  |   });
  35  | 
  36  |   test("/#/counter renders Counter page", async ({ page }) => {
  37  |     await page.goto(`${BASE}/#/counter`);
  38  |     await expect(page.locator("h1")).toHaveText("Counter");
  39  |   });
  40  | 
  41  |   test("/#/data renders Data page", async ({ page }) => {
  42  |     await page.goto(`${BASE}/#/data`);
  43  |     await expect(page.locator("h1")).toHaveText("Data & Environment");
  44  |   });
  45  | 
  46  |   test("navigation links update page content", async ({ page }) => {
  47  |     await page.goto(BASE);
  48  |     await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");
  49  | 
  50  |     await page.click('a[href="#/gallery"]');
  51  |     await expect(page.locator("h1")).toHaveText("Component Gallery");
  52  | 
  53  |     await page.click('a[href="#/counter"]');
  54  |     await expect(page.locator("h1")).toHaveText("Counter");
  55  | 
  56  |     await page.click('a[href="#/data"]');
  57  |     await expect(page.locator("h1")).toHaveText("Data & Environment");
  58  | 
  59  |     await page.click('a[href="#/"]');
  60  |     await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");
  61  |   });
  62  | 
  63  |   test("active nav link has .active class", async ({ page }) => {
  64  |     await page.goto(`${BASE}/#/gallery`);
  65  |     const galleryLink = page.locator('a[href="#/gallery"]');
  66  |     await expect(galleryLink).toHaveClass(/active/);
  67  |   });
  68  | });
  69  | 
  70  | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  71  | // 2. Component Gallery
  72  | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  73  | 
  74  | test.describe("Component Gallery", () => {
  75  |   test.beforeEach(async ({ page }) => {
  76  |     await page.goto(`${BASE}/#/gallery`);
  77  |   });
  78  | 
  79  |   test("renders buttons section with 3 buttons", async ({ page }) => {
  80  |     const section = page.locator('[data-testid="gallery-buttons"]');
  81  |     await expect(section).toBeVisible();
  82  |     const buttons = section.locator("button");
  83  |     await expect(buttons).toHaveCount(3);
  84  |     await expect(buttons.nth(0)).toHaveText("Primary");
  85  |     await expect(buttons.nth(1)).toHaveText("Secondary");
  86  |     await expect(buttons.nth(2)).toHaveText("Disabled");
  87  |     await expect(buttons.nth(2)).toBeDisabled();
  88  |   });
  89  | 
  90  |   test("renders cards section with 3 cards", async ({ page }) => {
  91  |     const section = page.locator('[data-testid="gallery-cards"]');
  92  |     await expect(section).toBeVisible();
  93  |     const cards = section.locator(".feature-card");
  94  |     await expect(cards).toHaveCount(3);
  95  |     await expect(cards.nth(0).locator("h3")).toHaveText("Card Title");
  96  |   });
  97  | 
  98  |   test("renders table with 5 rows", async ({ page }) => {
  99  |     const section = page.locator('[data-testid="gallery-table"]');
  100 |     const rows = section.locator("tbody tr");
  101 |     await expect(rows).toHaveCount(5);
  102 |     await expect(rows.nth(0).locator("td").first()).toHaveText("Routing");
  103 |   });
  104 | 
  105 |   test("renders code block with syntax", async ({ page }) => {
  106 |     const section = page.locator('[data-testid="gallery-code"]');
  107 |     const code = section.locator("pre code");
> 108 |     await expect(code).toContainText("@asymmetric-effort/steamroller");
      |                        ^ Error: expect(locator).toContainText(expected) failed
  109 |   });
  110 | 
  111 |   test("renders feature list with 5 items", async ({ page }) => {
  112 |     const section = page.locator('[data-testid="gallery-list"]');
  113 |     const items = section.locator("li");
  114 |     await expect(items).toHaveCount(5);
  115 |   });
  116 | 
  117 |   test("renders 5 badge variants", async ({ page }) => {
  118 |     const section = page.locator('[data-testid="gallery-badges"]');
  119 |     const badges = section.locator(".badge");
  120 |     await expect(badges).toHaveCount(5);
  121 |   });
  122 | });
  123 | 
  124 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  125 | // 3. Stateful Counter
  126 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  127 | 
  128 | test.describe("Counter (stateful)", () => {
  129 |   test.beforeEach(async ({ page }) => {
  130 |     await page.goto(`${BASE}/#/counter`);
  131 |   });
  132 | 
  133 |   test("initial count is 0", async ({ page }) => {
  134 |     const display = page.locator('[data-testid="counter-value"]');
  135 |     await expect(display).toHaveText("0");
  136 |   });
  137 | 
  138 |   test("increment button increases count", async ({ page }) => {
  139 |     await page.click('[data-testid="btn-increment"]');
  140 |     await expect(page.locator('[data-testid="counter-value"]')).toHaveText("1");
  141 |     await page.click('[data-testid="btn-increment"]');
  142 |     await expect(page.locator('[data-testid="counter-value"]')).toHaveText("2");
  143 |   });
  144 | 
  145 |   test("decrement button decreases count", async ({ page }) => {
  146 |     await page.click('[data-testid="btn-increment"]');
  147 |     await page.click('[data-testid="btn-increment"]');
  148 |     await page.click('[data-testid="btn-decrement"]');
  149 |     await expect(page.locator('[data-testid="counter-value"]')).toHaveText("1");
  150 |   });
  151 | 
  152 |   test("reset button returns to 0", async ({ page }) => {
  153 |     await page.click('[data-testid="btn-increment"]');
  154 |     await page.click('[data-testid="btn-increment"]');
  155 |     await page.click('[data-testid="btn-reset"]');
  156 |     await expect(page.locator('[data-testid="counter-value"]')).toHaveText("0");
  157 |   });
  158 | 
  159 |   test("effect log updates on count change", async ({ page }) => {
  160 |     await page.click('[data-testid="btn-increment"]');
  161 |     const log = page.locator('[data-testid="effect-log"]');
  162 |     await expect(log.locator("li").last()).toContainText("Count changed to 1");
  163 |   });
  164 | });
  165 | 
  166 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  167 | // 4. Data Imports & Environment
  168 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  169 | 
  170 | test.describe("Data & Environment", () => {
  171 |   test.beforeEach(async ({ page }) => {
  172 |     await page.goto(`${BASE}/#/data`);
  173 |   });
  174 | 
  175 |   test("JSON import: app name is correct", async ({ page }) => {
  176 |     const cell = page.locator('[data-testid="data-name"]');
  177 |     await expect(cell).toHaveText("specifyjs-test-app");
  178 |   });
  179 | 
  180 |   test("JSON import: version is correct", async ({ page }) => {
  181 |     const cell = page.locator('[data-testid="data-version"]');
  182 |     await expect(cell).toHaveText("1.0.0");
  183 |   });
  184 | 
  185 |   test("JSON import: features count is 6", async ({ page }) => {
  186 |     const cell = page.locator('[data-testid="data-features-count"]');
  187 |     await expect(cell).toHaveText("6");
  188 |   });
  189 | });
  190 | 
  191 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  192 | // 5. CSS Theming
  193 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  194 | 
  195 | test.describe("CSS Theming", () => {
  196 |   test("light mode has light background", async ({ page }) => {
  197 |     await page.emulateMedia({ colorScheme: "light" });
  198 |     await page.goto(BASE);
  199 |     const bg = await page.evaluate(() =>
  200 |       getComputedStyle(document.documentElement)
  201 |         .getPropertyValue("--color-bg")
  202 |         .trim(),
  203 |     );
  204 |     // Vite may minify #ffffff to #fff — accept both
  205 |     expect(bg === "#ffffff" || bg === "#fff").toBe(true);
  206 |   });
  207 | 
  208 |   test("dark mode has dark background", async ({ page }) => {
```