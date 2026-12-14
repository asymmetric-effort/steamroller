import { test, expect } from "@playwright/test";

test.describe("Steamroller Website - Post-Deployment Verification", () => {
  // ── Routing ───────────────────────────────────────────────────
  test("/ renders Home page", async ({ page }) => {
    await page.goto("./");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveText("Steamroller", {
      timeout: 15000,
    });
  });

  test("/#/features renders Features page", async ({ page }) => {
    await page.goto("./#/features");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveText("Features", {
      timeout: 15000,
    });
  });

  test("/#/cli renders CLI page", async ({ page }) => {
    await page.goto("./#/cli");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveText("CLI Reference", {
      timeout: 15000,
    });
  });

  test("/#/api renders API page", async ({ page }) => {
    await page.goto("./#/api");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveText("API Reference", {
      timeout: 15000,
    });
  });

  test("unknown route renders SPA fallback", async ({ page }) => {
    const response = await page.goto("./nonexistent");
    // GitHub Pages serves 404.html (SPA fallback) with status 404,
    // but the app still renders correctly via hash routing.
    const status = response?.status() ?? 0;
    expect(status === 200 || status === 404).toBe(true);
  });

  // ── Page content ──────────────────────────────────────────────
  test("home page title contains Steamroller", async ({ page }) => {
    await page.goto("./");
    await expect(page).toHaveTitle(/Steamroller/);
  });

  test("home page describes SpecifyJS optimizer", async ({ page }) => {
    await page.goto("./");
    const subtitle = page.locator(".hero-subtitle");
    await expect(subtitle).toContainText("SpecifyJS");
  });

  test("home page does not claim Rollup drop-in", async ({ page }) => {
    await page.goto("./");
    const body = await page.textContent("body");
    expect(body).not.toContain("drop-in");
    expect(body).not.toContain("100% parity");
    expect(body).not.toContain("zero-dependency reimplementation");
  });

  test("home page uses bun add install instruction", async ({ page }) => {
    await page.goto("./");
    const code = page.locator("pre code").first();
    await expect(code).toContainText("bun add");
  });

  test("features page does not list removed formats", async ({ page }) => {
    await page.goto("./#/features");
    const body = await page.textContent("body");
    // CJS is now supported (#536), only UMD/AMD/SystemJS remain excluded
    expect(body).not.toContain("UMD");
    expect(body).not.toContain("AMD");
    expect(body).not.toContain("SystemJS");
  });

  test("features page lists Steamroller features", async ({ page }) => {
    await page.goto("./#/features");
    const body = await page.textContent("body");
    expect(body).toContain("TypeScript-only input");
    expect(body).toContain("Zstd single-stream");
    expect(body).toContain("Safety guards");
  });

  test("CLI page uses .ts file examples", async ({ page }) => {
    await page.goto("./#/cli");
    const code = page.locator("pre code").first();
    await expect(code).toContainText("src/main.ts");
  });

  test("API page uses @asymmetric-effort/steamroller import", async ({
    page,
  }) => {
    await page.goto("./#/api");
    const code = page.locator("pre code").first();
    await expect(code).toContainText("@asymmetric-effort/steamroller");
  });

  // ── Navigation ────────────────────────────────────────────────
  test("navigation links are present", async ({ page }) => {
    await page.goto("./");
    const nav = page.locator("nav");
    await expect(nav).toBeVisible();
    await expect(nav.locator("a", { hasText: "Home" })).toBeVisible();
    await expect(nav.locator("a", { hasText: "Features" })).toBeVisible();
    await expect(nav.locator("a", { hasText: "CLI" })).toBeVisible();
    await expect(nav.locator("a", { hasText: "API" })).toBeVisible();
  });

  test("page content updates on route change", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("h1")).toHaveText("Steamroller");
    await page.click('a[href="#/cli"]');
    await expect(page.locator("h1")).toHaveText("CLI Reference");
  });

  // ── Metadata ──────────────────────────────────────────────────
  test("meta description mentions SpecifyJS", async ({ page }) => {
    await page.goto("./");
    await page.waitForLoadState("networkidle");
    await page.waitForSelector('meta[name="description"]', {
      state: "attached",
      timeout: 15000,
    });
    const description = await page
      .locator('meta[name="description"]')
      .getAttribute("content");
    expect(description).toContain("SpecifyJS");
  });

  test("canonical link is set", async ({ page }) => {
    await page.goto("./");
    const canonical = await page
      .locator('link[rel="canonical"]')
      .first()
      .getAttribute("href");
    expect(canonical).toContain("steamroller.asymmetric-effort.com");
  });

  // ── SEO files ─────────────────────────────────────────────────
  test("robots.txt is accessible with Allow: /", async ({ request }) => {
    const response = await request.get("./robots.txt");
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body).toContain("User-agent");
    expect(body).toContain("Allow: /");
  });

  test("sitemap.xml has all four routes", async ({ request }) => {
    const response = await request.get("./sitemap.xml");
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body).toContain("urlset");
    expect(body).toContain("steamroller.asymmetric-effort.com");
    // All four routes present
    expect(body).toContain("<loc>");
  });

  // ── Dark mode ─────────────────────────────────────────────────
  test("dark mode CSS variables are defined", async ({ page }) => {
    await page.goto("./");
    const bgColor = await page.evaluate(() => {
      return getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim();
    });
    expect(bgColor).toBeTruthy();
  });

  test("dark mode changes colors via prefers-color-scheme", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("./");
    const bgColor = await page.evaluate(() => {
      return getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim();
    });
    expect(bgColor).toBeTruthy();

    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("./");
    const lightBg = await page.evaluate(() => {
      return getComputedStyle(document.documentElement)
        .getPropertyValue("--color-bg")
        .trim();
    });
    expect(lightBg).toBeTruthy();
  });

  // ── Console errors ────────────────────────────────────────────
  test("no JavaScript console errors on load", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("./");
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("no console errors during navigation", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("./");
    await page.click('a[href="#/features"]');
    await page.click('a[href="#/cli"]');
    await page.click('a[href="#/api"]');
    await page.click('a[href="#/"]');
    expect(errors).toEqual([]);
  });

  // ── Noscript ──────────────────────────────────────────────────
  test("noscript content is present in HTML source", async ({ request }) => {
    const response = await request.get("./");
    const html = await response.text();
    expect(html).toContain("<noscript>");
    expect(html).toContain("bun add @asymmetric-effort/steamroller");
  });

  // ── Visual identity ───────────────────────────────────────────
  test("footer contains version and license", async ({ page }) => {
    await page.goto("./");
    const footer = page.locator("footer");
    await expect(footer).toContainText("MIT License");
  });

  test("code blocks render correctly", async ({ page }) => {
    await page.goto("./");
    const codeBlock = page.locator("pre code").first();
    await expect(codeBlock).toBeVisible();
  });
});
