# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pdv.playwright.ts >> Data & Environment >> JSON import: app name is correct
- Location: e2e/pdv.playwright.ts:175:3

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator: locator('[data-testid="data-name"]')
Expected: "specifyjs-test-app"
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toHaveText" locator('[data-testid="data-name"]') with timeout 5000ms
  - waiting for locator('[data-testid="data-name"]')

```

# Test source

```ts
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
  108 |     await expect(code).toContainText("@asymmetric-effort/steamroller");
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
> 177 |     await expect(cell).toHaveText("specifyjs-test-app");
      |                        ^ Error: expect(locator).toHaveText(expected) failed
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
  209 |     await page.emulateMedia({ colorScheme: "dark" });
  210 |     await page.goto(BASE);
  211 |     const bg = await page.evaluate(() =>
  212 |       getComputedStyle(document.documentElement)
  213 |         .getPropertyValue("--color-bg")
  214 |         .trim(),
  215 |     );
  216 |     expect(bg).toBe("#0d1117");
  217 |   });
  218 | 
  219 |   test("nav is sticky with surface background", async ({ page }) => {
  220 |     await page.goto(BASE);
  221 |     const nav = page.locator("nav");
  222 |     await expect(nav).toBeVisible();
  223 |     const position = await nav.evaluate((el) =>
  224 |       getComputedStyle(el).getPropertyValue("position"),
  225 |     );
  226 |     expect(position).toBe("sticky");
  227 |   });
  228 | });
  229 | 
  230 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  231 | // 6. Console Errors (must be zero)
  232 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  233 | 
  234 | test.describe("Console Errors", () => {
  235 |   test("no JS errors on home page load", async ({ page }) => {
  236 |     const errors: string[] = [];
  237 |     page.on("pageerror", (e) => errors.push(e.message));
  238 |     await page.goto(BASE);
  239 |     await page.waitForLoadState("networkidle");
  240 |     expect(errors).toEqual([]);
  241 |   });
  242 | 
  243 |   test("no JS errors during full navigation", async ({ page }) => {
  244 |     const errors: string[] = [];
  245 |     page.on("pageerror", (e) => errors.push(e.message));
  246 |     await page.goto(BASE);
  247 |     await page.click('a[href="#/gallery"]');
  248 |     await page.click('a[href="#/counter"]');
  249 |     await page.click('a[href="#/data"]');
  250 |     await page.click('a[href="#/"]');
  251 |     expect(errors).toEqual([]);
  252 |   });
  253 | });
  254 | 
  255 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  256 | // 7. Structural Integrity
  257 | // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  258 | 
  259 | test.describe("Structural Integrity", () => {
  260 |   test("page has nav, main, and footer", async ({ page }) => {
  261 |     await page.goto(BASE);
  262 |     await expect(page.locator("nav")).toBeVisible();
  263 |     await expect(page.locator("main")).toBeVisible();
  264 |     await expect(page.locator("footer")).toBeVisible();
  265 |   });
  266 | 
  267 |   test("nav has 4 links", async ({ page }) => {
  268 |     await page.goto(BASE);
  269 |     const links = page.locator(".nav-links a");
  270 |     await expect(links).toHaveCount(4);
  271 |   });
  272 | 
  273 |   test("footer contains version info", async ({ page }) => {
  274 |     await page.goto(BASE);
  275 |     await expect(page.locator("footer")).toContainText("v1.0.0");
  276 |   });
  277 | 
```