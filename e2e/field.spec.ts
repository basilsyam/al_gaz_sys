import { test, expect } from "@playwright/test";
test.use({
  channel: "msedge",
  baseURL: process.env.TEST_URL,
  viewport: { width: 390, height: 844 },
});
test.skip(!process.env.TEST_URL, "isolated fixture only");
test("offline photo intake, restart, unpaid delivery, collection and confirmed upload", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(12000);
  page.on("pageerror", console.error);
  await page.goto("/login");
  await page.locator("[name=username]").fill("worker1");
  await page.locator("[name=password]").fill("Worker123!");
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await page.locator(".person").first().waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.locator(".person").first().waitFor();
  await context.setOffline(true);
  const open = async () => {
    await page.getByRole("searchbox").fill("0000000004");
    await page.locator(".person").click();
  };
  await open();
  await page
    .getByRole("button", { name: "استلام الجرة الفارغة", exact: true })
    .click();
  const bytes = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1300;
    c.height = 1100;
    const g = c.getContext("2d")!;
    g.fillStyle = "teal";
    g.fillRect(0, 0, 1300, 1100);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  await page.getByLabel("اختيار صورة من الجهاز").setInputFiles({
    name: "fixture.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(bytes, "base64"),
  });
  await page.locator("img.cylinder").waitFor();
  await page.getByText("تأكيد استلام الجرة الفارغة").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.reload();
  await open();
  await page.locator("img.cylinder").waitFor();
  await page
    .getByRole("button", { name: "تسليم الجرة المعبأة", exact: true })
    .click();
  await page.getByText("تأكيد تسليم الجرة معبأة").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await open();
  await page.getByRole("button", { name: "تسجيل دفعة", exact: true }).click();
  await page.locator("[name=amount]").fill("١٥");
  await page.getByText("تأكيد تسجيل دفعة").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(page.locator(".sync")).toContainText("معلّقة 3");
  let dropped = false,
    replayed = false,
    firstKey = "";
  await context.route("**/api/v1/sync/push", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "intake" && !dropped) {
      firstKey = data.key;
      const reply = await route.fetch();
      if (reply.status() === 401) {
        await route.fulfill({ response: reply });
        return;
      }
      expect(reply.status()).toBe(200);
      expect((await reply.json()).accepted).toBe(true);
      dropped = true;
      await route.abort("connectionreset");
      return;
    }
    if (data.key === firstKey) replayed = true;
    await route.continue();
  });
  await context.setOffline(false);
  await expect.poll(() => dropped, { timeout: 15000 }).toBe(true);
  await page.getByRole("button", { name: "مزامنة الآن" }).click();

  await expect(page.locator(".sync")).toContainText("معلّقة 0", {
    timeout: 25000,
  });
  expect(replayed).toBe(true);
  await page.reload();
  await open();
  await expect(page.locator("dialog")).toContainText("45.00");
});
