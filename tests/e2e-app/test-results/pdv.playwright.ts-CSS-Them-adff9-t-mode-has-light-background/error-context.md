# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pdv.playwright.ts >> CSS Theming >> light mode has light background
- Location: e2e/pdv.playwright.ts:196:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - navigation [ref=e4]:
    - generic [ref=e5]:
      - link "⚙Test App" [ref=e6] [cursor=pointer]:
        - /url: "#/"
      - generic [ref=e7]:
        - link "Home" [ref=e8] [cursor=pointer]:
          - /url: "#/"
        - link "Gallery" [ref=e9] [cursor=pointer]:
          - /url: "#/gallery"
        - link "Counter" [ref=e10] [cursor=pointer]:
          - /url: "#/counter"
        - link "Data" [ref=e11] [cursor=pointer]:
          - /url: "#/data"
  - main [ref=e12]:
    - generic [ref=e13]:
      - generic [ref=e14]:
        - heading "SpecifyJS Test App" [level=1] [ref=e15]
        - paragraph [ref=e16]: An end-to-end test application that exercises SpecifyJS components, state management, routing, CSS theming, and data imports.
        - generic [ref=e17]: SpecifyJSSteamrollerE2E Tests
      - generic [ref=e18]:
        - heading "Test Coverage" [level=2] [ref=e19]
        - generic [ref=e20]:
          - generic [ref=e21]:
            - heading "Routing" [level=3] [ref=e22]
            - paragraph [ref=e23]: Hash-based routing with 4 pages, active link highlighting, and direct URL access.
          - generic [ref=e24]:
            - heading "Components" [level=3] [ref=e25]
            - paragraph [ref=e26]: Gallery page showcases buttons, cards, tables, code blocks, lists, and badges.
          - generic [ref=e27]:
            - heading "State" [level=3] [ref=e28]
            - paragraph [ref=e29]: Counter page demonstrates useState, event handlers, and re-rendering.
          - generic [ref=e30]:
            - heading "Data" [level=3] [ref=e31]
            - paragraph [ref=e32]: Data page imports JSON, validates build-time constants, and shows environment info.
          - generic [ref=e33]:
            - heading "CSS Theming" [level=3] [ref=e34]
            - paragraph [ref=e35]: Light and dark mode via prefers-color-scheme with CSS custom properties.
          - generic [ref=e36]:
            - heading "SEO" [level=3] [ref=e37]
            - paragraph [ref=e38]: sitemap.xml, robots.txt, JSON-LD, noscript fallback, and meta tags.
  - contentinfo [ref=e39]:
    - generic [ref=e40]: E2E Test App v1.0.0 • Built with SpecifyJS + Steamroller
```

# Test source

```ts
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
> 205 |     expect(bg === "#ffffff" || bg === "#fff").toBe(true);
      |                                               ^ Error: expect(received).toBe(expected) // Object.is equality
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
  278 |   test("home page has 6 feature cards", async ({ page }) => {
  279 |     await page.goto(BASE);
  280 |     const cards = page.locator(".feature-card");
  281 |     await expect(cards).toHaveCount(6);
  282 |   });
  283 | 
  284 |   test("home page has 3 badges", async ({ page }) => {
  285 |     await page.goto(BASE);
  286 |     const badges = page.locator(".hero-badges .badge");
  287 |     await expect(badges).toHaveCount(3);
  288 |   });
  289 | });
  290 | 
```