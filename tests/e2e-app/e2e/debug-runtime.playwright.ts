/**
 * Debug test: loads the Steamroller bundle and captures all runtime errors.
 */
import { test, expect } from "@playwright/test";

test("capture all runtime errors from steamroller bundle", async ({ page }) => {
  const errors: string[] = [];
  const logs: string[] = [];

  page.on("pageerror", (e) => errors.push(e.message + "\n" + e.stack));
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") {
      logs.push(`${m.type()}: ${m.text()}`);
    }
  });

  await page.goto("http://localhost:4201");
  await page.waitForTimeout(3000);

  const title = await page.title();
  const bodyHTML = await page.locator("body").innerHTML();
  const h1 = await page
    .locator("h1")
    .first()
    .textContent()
    .catch(() => null);

  console.log("=== Page Title ===");
  console.log(title);
  console.log("=== H1 ===");
  console.log(h1 ?? "(no h1 found)");
  console.log("=== Body length ===");
  console.log(bodyHTML.length);
  console.log("=== Body preview ===");
  console.log(bodyHTML.substring(0, 500));
  console.log("=== Console errors/warnings ===");
  for (const l of logs) console.log(l);
  console.log("=== Page errors ===");
  for (const e of errors) console.log(e);
  console.log("=== Total errors:", errors.length, "===");

  // This test is for diagnostics — we want to see what fails
  if (errors.length > 0) {
    console.log("\nFIRST ERROR DETAIL:");
    console.log(errors[0]);
  }
});
