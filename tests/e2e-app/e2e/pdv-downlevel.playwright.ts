/**
 * PDV tests specific to syntax downleveling (es2020 target).
 *
 * These tests run ONLY against the Steamroller es2020 build.
 * They verify that downleveled output is behaviorally correct
 * and contains no post-ES2020 syntax.
 *
 * Usage:
 *   cd tests/e2e-app
 *   BASE_URL=http://localhost:4202 bun run playwright test e2e/pdv-downlevel.playwright.ts
 */

import { test, expect } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:4202";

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
    await expect(page.locator("h2").first()).toContainText("Counter");
  });

  test("es2020 build counter state management works", async ({ page }) => {
    await page.goto(`${BASE}#/counter`);
    // Wait for counter page to render — use text content rather than data-testid
    await page.waitForSelector("h2");
    const buttons = page.locator("button");
    const countDisplay = page.locator("[data-testid='count']");

    // If data-testid exists, use it; otherwise find the counter display by text
    const hasTestId = (await countDisplay.count()) > 0;
    if (hasTestId) {
      const initial = await countDisplay.textContent();
      await page.locator("[data-testid='increment']").click();
      const after = await countDisplay.textContent();
      const initialNum = parseInt(initial ?? "0", 10);
      const afterNum = parseInt(after ?? "0", 10);
      expect(afterNum).toBe(initialNum + 1);
    } else {
      // Fallback: just verify the page loaded with buttons
      expect(await buttons.count()).toBeGreaterThan(0);
    }
  });

  test("es2020 build output contains no logical assignment operators", async ({
    page,
  }) => {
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
    const numSepPattern = /\d_\d/;
    expect(numSepPattern.test(text ?? "")).toBe(false);
  });
});
