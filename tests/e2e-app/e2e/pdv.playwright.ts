/**
 * Post-Deployment Verification (PDV) tests for the SpecifyJS test app.
 *
 * These tests run against both the Vite-built and Steamroller-built versions
 * of the test app. Both builds must produce behaviorally identical results.
 *
 * Usage:
 *   # Against Vite build:
 *   cd tests/e2e-app && bun run build:vite && bun run preview:vite &
 *   BASE_URL=http://localhost:4200 bun run test:pdv
 *
 *   # Against Steamroller build:
 *   cd tests/e2e-app && bun run build:steamroller && bun run preview:steamroller &
 *   BASE_URL=http://localhost:4200 bun run test:pdv
 */

import { test, expect } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:4200";

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 1. Routing
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Routing", () => {
  test("/ renders Home page with correct heading", async ({ page }) => {
    await page.goto(BASE);
    await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");
  });

  test("/#/gallery renders Gallery page", async ({ page }) => {
    await page.goto(`${BASE}/#/gallery`);
    await expect(page.locator("h1")).toHaveText("Component Gallery");
  });

  test("/#/counter renders Counter page", async ({ page }) => {
    await page.goto(`${BASE}/#/counter`);
    await expect(page.locator("h1")).toHaveText("Counter");
  });

  test("/#/data renders Data page", async ({ page }) => {
    await page.goto(`${BASE}/#/data`);
    await expect(page.locator("h1")).toHaveText("Data & Environment");
  });

  test("navigation links update page content", async ({ page }) => {
    await page.goto(BASE);
    await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");

    await page.click('a[href="#/gallery"]');
    await expect(page.locator("h1")).toHaveText("Component Gallery");

    await page.click('a[href="#/counter"]');
    await expect(page.locator("h1")).toHaveText("Counter");

    await page.click('a[href="#/data"]');
    await expect(page.locator("h1")).toHaveText("Data & Environment");

    await page.click('a[href="#/"]');
    await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");
  });

  test("active nav link has .active class", async ({ page }) => {
    await page.goto(`${BASE}/#/gallery`);
    const galleryLink = page.locator('a[href="#/gallery"]');
    await expect(galleryLink).toHaveClass(/active/);
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 2. Component Gallery
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Component Gallery", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/#/gallery`);
  });

  test("renders buttons section with 3 buttons", async ({ page }) => {
    const section = page.locator('[data-testid="gallery-buttons"]');
    await expect(section).toBeVisible();
    const buttons = section.locator("button");
    await expect(buttons).toHaveCount(3);
    await expect(buttons.nth(0)).toHaveText("Primary");
    await expect(buttons.nth(1)).toHaveText("Secondary");
    await expect(buttons.nth(2)).toHaveText("Disabled");
    await expect(buttons.nth(2)).toBeDisabled();
  });

  test("renders cards section with 3 cards", async ({ page }) => {
    const section = page.locator('[data-testid="gallery-cards"]');
    await expect(section).toBeVisible();
    const cards = section.locator(".feature-card");
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0).locator("h3")).toHaveText("Card Title");
  });

  test("renders table with 5 rows", async ({ page }) => {
    const section = page.locator('[data-testid="gallery-table"]');
    const rows = section.locator("tbody tr");
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0).locator("td").first()).toHaveText("Routing");
  });

  test("renders code block with syntax", async ({ page }) => {
    const section = page.locator('[data-testid="gallery-code"]');
    const code = section.locator("pre code");
    await expect(code).toContainText("@asymmetric-effort/steamroller");
  });

  test("renders feature list with 5 items", async ({ page }) => {
    const section = page.locator('[data-testid="gallery-list"]');
    const items = section.locator("li");
    await expect(items).toHaveCount(5);
  });

  test("renders 5 badge variants", async ({ page }) => {
    const section = page.locator('[data-testid="gallery-badges"]');
    const badges = section.locator(".badge");
    await expect(badges).toHaveCount(5);
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 3. Stateful Counter
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Counter (stateful)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/#/counter`);
  });

  test("initial count is 0", async ({ page }) => {
    const display = page.locator('[data-testid="counter-value"]');
    await expect(display).toHaveText("0");
  });

  test("increment button increases count", async ({ page }) => {
    await page.click('[data-testid="btn-increment"]');
    await expect(page.locator('[data-testid="counter-value"]')).toHaveText("1");
    await page.click('[data-testid="btn-increment"]');
    await expect(page.locator('[data-testid="counter-value"]')).toHaveText("2");
  });

  test("decrement button decreases count", async ({ page }) => {
    await page.click('[data-testid="btn-increment"]');
    await page.click('[data-testid="btn-increment"]');
    await page.click('[data-testid="btn-decrement"]');
    await expect(page.locator('[data-testid="counter-value"]')).toHaveText("1");
  });

  test("reset button returns to 0", async ({ page }) => {
    await page.click('[data-testid="btn-increment"]');
    await page.click('[data-testid="btn-increment"]');
    await page.click('[data-testid="btn-reset"]');
    await expect(page.locator('[data-testid="counter-value"]')).toHaveText("0");
  });

  test("effect log updates on count change", async ({ page }) => {
    await page.click('[data-testid="btn-increment"]');
    const log = page.locator('[data-testid="effect-log"]');
    await expect(log.locator("li").last()).toContainText("Count changed to 1");
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 4. Data Imports & Environment
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Data & Environment", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/#/data`);
  });

  test("JSON import: app name is correct", async ({ page }) => {
    const cell = page.locator('[data-testid="data-name"]');
    await expect(cell).toHaveText("specifyjs-test-app");
  });

  test("JSON import: version is correct", async ({ page }) => {
    const cell = page.locator('[data-testid="data-version"]');
    await expect(cell).toHaveText("1.0.0");
  });

  test("JSON import: features count is 6", async ({ page }) => {
    const cell = page.locator('[data-testid="data-features-count"]');
    await expect(cell).toHaveText("6");
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 5. CSS Theming
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("CSS Theming", () => {
  test("light mode has light background", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(BASE);
    const bg = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim(),
    );
    // Vite may minify #ffffff to #fff — accept both
    expect(bg === "#ffffff" || bg === "#fff").toBe(true);
  });

  test("dark mode has dark background", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(BASE);
    const bg = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim(),
    );
    expect(bg).toBe("#0d1117");
  });

  test("nav is sticky with surface background", async ({ page }) => {
    await page.goto(BASE);
    const nav = page.locator("nav");
    await expect(nav).toBeVisible();
    const position = await nav.evaluate((el) =>
      getComputedStyle(el).getPropertyValue("position"),
    );
    expect(position).toBe("sticky");
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 6. Console Errors (must be zero)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Console Errors", () => {
  test("no JS errors on home page load", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE);
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("no JS errors during full navigation", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE);
    await page.click('a[href="#/gallery"]');
    await page.click('a[href="#/counter"]');
    await page.click('a[href="#/data"]');
    await page.click('a[href="#/"]');
    expect(errors).toEqual([]);
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 7. Structural Integrity
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Structural Integrity", () => {
  test("page has nav, main, and footer", async ({ page }) => {
    await page.goto(BASE);
    await expect(page.locator("nav")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
  });

  test("nav has 4 links", async ({ page }) => {
    await page.goto(BASE);
    const links = page.locator(".nav-links a");
    await expect(links).toHaveCount(4);
  });

  test("footer contains version info", async ({ page }) => {
    await page.goto(BASE);
    await expect(page.locator("footer")).toContainText("v1.0.0");
  });

  test("home page has 6 feature cards", async ({ page }) => {
    await page.goto(BASE);
    const cards = page.locator(".feature-card");
    await expect(cards).toHaveCount(6);
  });

  test("home page has 3 badges", async ({ page }) => {
    await page.goto(BASE);
    const badges = page.locator(".hero-badges .badge");
    await expect(badges).toHaveCount(3);
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 8. Syntax downleveling (es2020 target)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

test.describe("Syntax downleveling (es2020)", () => {
  test("es2020 build loads without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(BASE);
    await page.waitForTimeout(1000);
    expect(errors.length).toBe(0);
  });

  test("es2020 build renders home page", async ({ page }) => {
    await page.goto(BASE);
    await expect(page.locator("h1")).toHaveText("SpecifyJS Test App");
  });

  test("es2020 build routing works", async ({ page }) => {
    await page.goto(BASE);
    await page.locator('a[href="#/counter"]').click();
    await expect(page.locator("h2")).toContainText("Counter");
  });

  test("es2020 build counter state management works", async ({ page }) => {
    await page.goto(`${BASE}#/counter`);
    await page.waitForSelector("[data-testid='count']");
    const initial = await page.locator("[data-testid='count']").textContent();
    await page.locator("[data-testid='increment']").click();
    const after = await page.locator("[data-testid='count']").textContent();
    const initialNum = parseInt(initial ?? "0", 10);
    const afterNum = parseInt(after ?? "0", 10);
    expect(afterNum).toBe(initialNum + 1);
  });

  test("es2020 build output contains no logical assignment operators", async ({
    page,
  }) => {
    // Fetch the bundle JS and verify no ??= ||= &&= remain
    const response = await page.goto(`${BASE}/bundle.js`);
    const text = await response?.text();
    expect(text).toBeDefined();
    expect(text).not.toContain("??=");
    expect(text).not.toContain("||=");
    expect(text).not.toContain("&&=");
  });

  test("es2020 build output contains no numeric separators", async ({
    page,
  }) => {
    const response = await page.goto(`${BASE}/bundle.js`);
    const text = await response?.text();
    expect(text).toBeDefined();
    // Check for digit_digit pattern that indicates numeric separators
    const numSepPattern = /\d_\d/;
    expect(numSepPattern.test(text ?? "")).toBe(false);
  });
});
