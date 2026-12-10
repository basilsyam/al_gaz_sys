import { test, expect } from "@playwright/test";
import Excel from "exceljs";
import { randomUUID } from "node:crypto";
test.use({
  channel: "msedge",
  baseURL: process.env.TEST_URL || "http://localhost:4173",
});
test.skip(
  !process.env.TEST_URL,
  "Run mutations against an isolated fixture only",
);
test("import, close, reopen and worker isolation", async ({ page }) => {
  test.setTimeout(120000);
  page.on("pageerror", console.error);
  await page.goto("/login");
  await page.locator("[name=username]").fill("admin");
  await page.locator("[name=password]").fill("Admin123!");
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await page.waitForURL("**/admin/dashboard");
  await page.goto("/admin/batches/new");
  for (const [k, v] of Object.entries({
    name: "كشف اختبار",
    date: "2026-11-12",
    weight: "٦",
    cost: "٤٠",
    price: "٦٠٫٥٠",
  }))
    await page.locator("[name=" + k + "]").fill(v);
  await page.getByRole("button", { name: "التالي" }).click();
  const book = new Excel.Workbook();
  book.addWorksheet("تعليمات").addRow(["ملاحظات"]);
  const sheet = book.addWorksheet("الكشف");
  sheet.addRow(["الإسم", "رقم الجوال", "الرمز", "رقم   الهوية"]);
  sheet.addRow(["اسم اختباري", "0590000001", "A 1", "٠٠١٢٣٤٥٦٧"]);
  const upload = async () =>
    page.locator("[type=file]").setInputFiles({
      name: "test.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(await book.xlsx.writeBuffer()),
    });
  sheet.addRow(["مكرر", "0590000002", "B", "001234567"]);
  await upload();
  await page.getByText("معاينة الكشف").click();
  await expect(page.getByText("تأكيد رفع الكشف")).toBeDisabled();
  await page.getByText("رجوع").click();
  sheet.spliceRows(3, 1);
  await upload();
  await page.getByText("معاينة الكشف").click();
  await page.getByText("تأكيد رفع الكشف").click();
  await page.getByText("إغلاق الكشف", { exact: true }).click();
  await page.getByRole("button", { name: "تأكيد", exact: true }).click();
  await page.getByText("إعادة فتح الكشف", { exact: true }).click();
  await page.getByRole("button", { name: "تأكيد", exact: true }).click();
  await page.getByText("المواطنون", { exact: true }).first().click();
  await expect(page.getByText("001234567")).toBeVisible();
  await page.locator("summary").click();
  await page.getByText("تسجيل الخروج").click();
  await page.locator("[name=username]").fill("worker1");
  await page.locator("[name=password]").fill("Worker123!");
  await page.getByRole("button", { name: "تسجيل الدخول" }).click();
  await page.waitForURL("**/worker/home");
  await page.goto("/admin/employees");
  await expect(page.getByText(/غير مصرح/)).toBeVisible();
});
test("service authorization, branch lifecycle, session revocation and audit", async ({
  request,
}) => {
  const login = async (username: string, password: string) =>
    (
      await (
        await request.post("/api/v1/login", { data: { username, password } })
      ).json()
    ).access;
  let token = await login("admin", "Admin123!");
  const headers = () => ({ Authorization: "Bearer " + token });
  const get = (path: string) =>
    request.get("/api/v1/" + path, { headers: headers() });
  const post = async (data: object) => {
    const r = await request.post("/api/v1/admin/change", {
      headers: headers(),
      data: { key: randomUUID(), ...data },
    });
    expect(r.ok()).toBeTruthy();
    return (await r.json()).id;
  };
  const branch = await post({
    kind: "branches",
    action: "save",
    data: { name: "فرع اختبار", address: "غزة", phone: "", active: true },
  });
  const id = await post({
    kind: "employees",
    action: "save",
    data: {
      name: "موظف",
      username: "tester",
      password: "temporary",
      phone: "",
      branch,
      active: true,
    },
  });
  token = await login("tester", "temporary");
  expect((await get("admin/list?kind=employees")).status()).toBe(403);
  expect(JSON.stringify(await (await get("catalog")).json())).not.toContain(
    "cost",
  );
  const rows = (await (await get("beneficiaries?batch=1&size=100")).json())
    .rows;
  const other = rows.find(
    (r: { availability: string }) =>
      r.availability === "UNAVAILABLE_OTHER_BRANCH",
  );
  expect(other.status).toBeUndefined();
  expect(other.branch).toBe("");
  token = await login("admin", "Admin123!");
  await post({
    kind: "employees",
    id,
    version: 1,
    action: "save",
    data: {
      name: "موظف",
      username: "tester",
      phone: "",
      branch: "1",
      active: true,
    },
  });
  await post({
    kind: "employees",
    id,
    version: 2,
    action: "reset",
    data: { password: "replacement" },
  });
  await post({ kind: "branches", id: branch, version: 1, action: "toggle" });
  const audit = JSON.stringify(
    await (await get("admin/list?kind=audit")).json(),
  );
  expect(audit).not.toContain("replacement");
  expect(audit).toContain("نقل موظف");
  expect(await login("tester", "temporary")).toBeUndefined();
  expect(await login("tester", "replacement")).toBeTruthy();
});
