// The game's API, on a real D1 database: what a visitor, a signed-in player and another site get. No network: the XNO
// price is put in the store first, and the one payment is settled in the store (the kit's README, "The paid state: in
// your tests only"), where no person sees a pay screen.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import looks from "../looks.json";
import { GAME } from "../src/shared/game";
import type { Env } from "../src/worker/env";
import { shopOf } from "../src/worker/player";
import { Browser, createSession, makeDb } from "./helpers";

// A real-shaped address whose key came from a public text (the starter's warm-up vector): nobody's wallet. It is the
// PLAYER here, never a payee: this file keeps the example payee, so every pay view is in test mode.
const PLAYER = "nano_3z35f1d93rfdd3yhzr38ghkd3owdep8c1be8mewh6jfz7aunm6eoh4ixtmfm";
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
// The tests name no look and no game: they take this game's own from looks.json and game.ts, so they hold for any game.
const FREE = looks.find((l) => l.priceUsd === 0)!;
const PAID = looks.find((l) => l.priceUsd > 0)!;
// A price as whole cents, with no floating-point step after this line.
const CENTS = BigInt(Math.round(PAID.priceUsd * 100));

let env: Env;
let close: () => Promise<void>;

beforeAll(async () => {
  const made = await makeDb();
  close = made.close;
  env = {
    DB: made.db,
    GAME: undefined as unknown as R2Bucket,
    RECEIVE_ADDRESS: "nano_1111111111111111111111111111111111111111111111111111hifc8npp",
    TEST_MODE: "on",
    TURNSTILE_SITE_KEY: "none",
    // No node may be asked: an address that answers nothing.
    NANO_NODES: "http://127.0.0.1:9",
  };
  // One dollar a XNO, so a look of $0.25 is 0.25 XNO: the shop then asks no price feed.
  await shopOf(env, NOW).store.saveRate({ usd: 1, sources: ["test"], at: NOW });
});
afterAll(() => close());

describe("a visitor", () => {
  it("reads the config: test mode, and no person check", async () => {
    const r = await new Browser().call(env, "/api/config");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ name: GAME.name, testMode: true, turnstileSiteKey: null, nanoterraAdmin: false });
  });

  it("is nobody, and owns nothing", async () => {
    const r = await new Browser().call(env, "/api/me");
    expect(r.body).toEqual({ address: null, owned: [], admin: false });
  });

  it("cannot order: sign in first", async () => {
    const r = await new Browser().call(env, "/api/orders", { body: { lookId: PAID.id }, now: NOW });
    expect(r.status).toBe(401);
  });

  it("gets no route outside the list", async () => {
    expect((await new Browser().call(env, "/api/nope")).status).toBe(404);
    // Every path under /api/admin is the admin's, and the kit's guard answers it before any route is looked up. This file runs with the example
    // address, so the admin is closed to everyone: a path that is a route and a path that is not get the same refusal. (test/admin.test.ts has the rest.)
    for (const path of ["/api/admin", "/api/admin/summary", "/api/admin/nope"]) {
      const r = await new Browser().call(env, path);
      expect(r.status, path).toBe(403);
      expect(r.body.reason, path).toBe("no_address");
    }
  });
});

describe("another site", () => {
  it("cannot post in a visitor's name", async () => {
    const r = await new Browser().call(env, "/api/orders", { body: { lookId: PAID.id }, origin: "https://evil.example", now: NOW });
    expect(r.status).toBe(403);
  });
});

describe("a signed-in player", () => {
  const browser = new Browser();
  let order: Record<string, any>;

  beforeAll(async () => {
    browser.jar.set("session", await createSession(env.DB, PLAYER, NOW));
  });

  it("is that address, with no look yet", async () => {
    const r = await browser.call(env, "/api/me", { now: NOW });
    expect(r.body).toMatchObject({ address: PLAYER, owned: [], via: "wallet" });
  });

  it("orders a look: the server sets the price, and in test mode the pay view has no address and no link", async () => {
    const r = await browser.call(env, "/api/orders", { body: { lookId: PAID.id, usd: "0.00" }, now: NOW });
    expect(r.status).toBe(201);
    order = r.body;
    expect(order.lookId).toBe(PAID.id);
    expect(order.usd).toBe(`${CENTS / 100n}.${String(CENTS % 100n).padStart(2, "0")}`);
    expect(order.test).toBe(true);
    expect(order.status).toBe("open");
    expect(order).not.toHaveProperty("address");
    expect(order).not.toHaveProperty("uri");
    // Text and BigInt, never a float: at one dollar a XNO, one cent is 10^28 raw.
    expect(typeof order.amount).toBe("string");
    expect(BigInt(order.amount)).toBe(CENTS * 10n ** 28n);
  });

  it("cannot order a free look, or a look that is not in looks.json", async () => {
    expect((await browser.call(env, "/api/orders", { body: { lookId: FREE.id }, now: NOW })).status).toBe(400);
    expect((await browser.call(env, "/api/orders", { body: { lookId: "admin-hat" }, now: NOW })).status).toBe(400);
  });

  it("owns the look once its order is paid, and only then", async () => {
    const shop = shopOf(env, NOW);
    const open = await shop.store.order(order.id);
    expect(open).not.toBeNull();
    const done = await shop.store.settle(open!, { hash: "A".repeat(64), payer: PLAYER, seenMs: NOW + 1000 }, NOW + 2000);
    expect(done).toBe("paid");
    const me = await browser.call(env, "/api/me", { now: NOW + 3000 });
    expect(me.body.owned).toEqual([PAID.id]);
    // The same look again: the shop refuses a second sale of it.
    expect((await browser.call(env, "/api/orders", { body: { lookId: PAID.id }, now: NOW + 4000 })).status).toBe(409);
  });

  it("signs out: the session is gone", async () => {
    expect((await browser.call(env, "/api/signout", { body: {}, now: NOW + 5000 })).status).toBe(200);
    expect((await browser.call(env, "/api/me", { now: NOW + 6000 })).body.address).toBeNull();
  });
});

describe("looks.json", () => {
  it("has one free look, and every other look has a price of a cent or more", () => {
    expect(looks.filter((l) => l.priceUsd === 0)).toHaveLength(1);
    for (const l of looks) expect(l.priceUsd === 0 || l.priceUsd >= 0.01, l.id).toBe(true);
  });
});
