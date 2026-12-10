import { test, expect } from "@playwright/test";
import { randomUUID as id } from "node:crypto";
test.use({ baseURL: process.env.TEST_URL, channel: "msedge" });
test.skip(!process.env.TEST_URL, "requires isolated fixture");
test("duplicate intakes, replay, private projections, closed debt, expenses and reviewed conflicts", async ({
  request,
  page,
}) => {
  let token = "";
  const call = async (path: string, data?: object) => {
    const r = await request.fetch("/api/v1/" + path, {
      method: data ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token },
      data,
    });
    expect(r.ok(), path + " " + r.status()).toBeTruthy();
    return r.json();
  };
  const login = async (user: string) => {
    token = (
      await call("login", {
        username: user,
        password: user === "admin" ? "Admin123!" : "Worker123!",
      })
    ).access;
  };
  const image = await page.evaluate(() =>
    document.createElement("canvas").toDataURL("image/jpeg"),
  );
  await login("worker1");
  const initial = await call("sync/pull?cursor=-1"),
    person = initial.rows.find(
      (r: { person: { batch: string; id: string } }) =>
        r.person.batch === "2" && r.person.id === "000000004",
    ).person;
  expect(
    initial.rows.some(
      (r: { person: { batch: string; id: string; key: string } }) =>
        r.person.batch === "1" &&
        r.person.id === person.id &&
        r.person.key !== person.key,
    ),
  ).toBe(true);
  const device = id(),
    at = new Date().toISOString(),
    base = {
      device,
      actor: "1",
      branch: "1",
      batch: "2",
      member: person.key,
      operation: id(),
      at,
    };
  const payment = {
    id: id(),
    amount: 1200,
    method: "CASH",
    sender: "",
    date: at,
  };
  const intake = {
    ...base,
    key: id(),
    action: "intake",
    base: 0,
    weight: 8,
    price: 8000,
    config: 1,
    image,
    photo: id(),
    payment,
    info: {
      name: person.name,
      national: person.id,
      relation: "صاحب الجرة نفسه",
      phone: person.phone,
      arrival: at,
      notes: "private",
    },
  };
  const result = await call("sync/push", intake);
  expect(result.accepted).toBe(true);
  expect(await call("sync/push", intake)).toEqual(result);
  await login("worker2");
  const duplicate = {
    ...intake,
    key: id(),
    photo: id(),
    actor: "2",
    branch: "2",
    operation: id(),
  };
  expect((await call("sync/push", duplicate)).accepted).toBe(false);
  const delta = await call("sync/pull?cursor=" + initial.cursor);
  expect(JSON.stringify(delta)).not.toMatch(/"cost"|profit|expense|private/);
  expect(
    delta.rows.find(
      (r: { person: { key: string } }) => r.person.key === person.key,
    ).op,
  ).toBeUndefined();
  expect(
    (
      await request.get("/api/v1/photo?id=" + intake.photo, {
        headers: { Authorization: "Bearer " + token },
      })
    ).status(),
  ).toBe(403);
  await login("admin");
  const summary = () => call("admin/summary?batch=2");
  expect((await summary()).money[0]).toBe(12);
  await call("admin/resolve", {
    key: id(),
    device,
    id: duplicate.key,
    note: "مراجعة تجريبية",
  });
  const toggle = (version: number) =>
    call("admin/change", {
      key: id(),
      device,
      kind: "batches",
      id: "2",
      version,
      action: "toggle",
    });
  await toggle(1);
  await login("worker1");
  const pay = {
    ...base,
    key: id(),
    base: 1,
    action: "pay",
    payment: {
      ...payment,
      id: id(),
      method: "BANK_TRANSFER",
      sender: "اختبار",
      amount: 500,
    },
  };
  expect((await call("sync/push", pay)).accepted).toBe(true);
  expect((await call("sync/push", { ...pay, key: id() })).accepted).toBe(false);
  expect(
    (
      await call("sync/push", {
        ...base,
        key: id(),
        base: 2,
        action: "edit",
        payment: { ...pay.payment, amount: 600 },
      })
    ).accepted,
  ).toBe(true);
  expect(
    (
      await call("sync/push", {
        ...base,
        key: id(),
        base: 3,
        action: "cancel",
        target: payment.id,
      })
    ).accepted,
  ).toBe(true);
  await login("admin");
  await toggle(2);
  const expense = {
    id: id(),
    batch: "2",
    branch: "",
    name: "نقل",
    amount: 250,
    date: "2026-12-09",
    version: 0,
    canceled: false,
  };
  await call("admin/expense", { device, key: id(), data: expense });
  const m = (await summary()).money;
  expect(m.slice(0, 3)).toEqual([6, 0, 6]);
  expect(m[5]).toBe(2.5);
  expect(m[6]).toBe(6 - m[4] - 2.5);
  await call("admin/expense", {
    device,
    key: id(),
    data: { ...expense, version: 1, canceled: true },
  });
  expect((await summary()).money[5]).toBe(0);
  const logs = await call("admin/list?kind=audit&size=25");
  expect(JSON.stringify(logs)).toContain("إلغاء دفعة");
  expect((await call("admin/ledger?batch=2&size=25")).rows).toHaveLength(25);
});
