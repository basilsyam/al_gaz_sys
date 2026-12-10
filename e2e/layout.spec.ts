import { test, expect } from "@playwright/test";
test.use({
  channel: "msedge",
  baseURL: process.env.TEST_URL || "http://localhost:4173",
});
test("layouts, search, batch isolation and offline reload", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  page.on("pageerror", console.error);
  for (const route of ["/admin/dashboard", "/worker/home"]) {
    await page.goto("/login");
    if (route.includes("worker")) {
      await page.locator("summary").click();
      await page.getByText("تسجيل الخروج").click();
    }
    await page
      .locator("[name=username]")
      .fill(route.includes("admin") ? "admin" : "worker1");
    await page
      .locator("[name=password]")
      .fill(route.includes("admin") ? "Admin123!" : "Worker123!");
    await page.getByRole("button", { name: "تسجيل الدخول" }).click();
    await page.waitForURL("**" + route);
    await page
      .locator(route.includes("admin") ? ".ring" : ".person")
      .first()
      .waitFor({ timeout: 15000 });
    for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route + width,
      ).toBeLessThanOrEqual(width);
    }
  }
  await page.getByRole("searchbox").fill("٠٠٠٠٠٠٠٠٠٠");
  await expect(page.locator(".person")).toHaveCount(1);
  await page.getByLabel("الكشف الحكومي").selectOption("2");
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.locator(".person").first().waitFor();
  await page
    .getByText(/آخر مزامنة/)
    .first()
    .waitFor();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".person").first()).toBeVisible();
});
