import { expect, test } from "@playwright/test";

test("health endpoint exposes the stable service identity", async ({ page }) => {
  await page.goto("/health/");

  await expect(page).toHaveTitle("Aiden.dev · Health");
  await expect(page.locator("[data-health='ok']")).toHaveText("ok");
});
