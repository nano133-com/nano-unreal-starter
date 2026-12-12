// The listing file (/nano-game.json) and its two pictures: what Nanoterra's "Launch my game" reads before it lists a game.
// The rules held here are Nanoterra's (its launch document): the fields, no key that names a sale, no price in words,
// the pictures' kind and size. And one rule of this game: a real address in the file never turns test mode off.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import looks from "../looks.json";
import { GAME } from "../src/shared/game";
import type { Env } from "../src/worker/env";
import worker, { listing } from "../src/worker/index";
import { shopOf } from "../src/worker/player";
import { Browser, createSession, makeDb } from "./helpers";

// A real-shaped address whose key came from a public text: nobody's wallet. Here it stands for the creator's own.
const CREATOR = "nano_3z35f1d93rfdd3yhzr38ghkd3owdep8c1be8mewh6jfz7aunm6eoh4ixtmfm";
const EXAMPLE = "nano_1111111111111111111111111111111111111111111111111111hifc8npp";
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
// Nanoterra's two patterns (its app/launch/gameFile.ts, SALE_KEY and PRICE_TEXT).
const SALE_KEY = /look|price|item|shop|store|sku|cost|sale|offer|product|skin|cosmetic|buy|pay|cart|checkout|amount|usd|xno/i;
const PRICE_TEXT = /([$€£¥Ӿ]\s?\d)|(\d+(?:[.,]\d+)?\s?(?:xno|nano|usd|eur|gbp|dollars?|euros?)\b)/i;

let env: Env;
let close: () => Promise<void>;

beforeAll(async () => {
  const made = await makeDb();
  close = made.close;
  env = { DB: made.db, GAME: undefined as unknown as R2Bucket, RECEIVE_ADDRESS: CREATOR, TEST_MODE: "on", TURNSTILE_SITE_KEY: "none", NANO_NODES: "http://127.0.0.1:9", NANOTERRA_CLIENT_ID: "none" };
});
afterAll(() => close());

const keysOf = (value: unknown): string[] => (value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => [k, ...keysOf(v)]) : []);

/** The width and height of a JPEG, from its first frame header. */
function jpegSize(bytes: Uint8Array): { width: number; height: number } {
  expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xff, 0xd8, 0xff]);
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes[at + 1]!;
    const length = (bytes[at + 2]! << 8) | bytes[at + 3]!;
    // A start-of-frame marker (not the tables DHT, JPG and DAC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: (bytes[at + 5]! << 8) | bytes[at + 6]!, width: (bytes[at + 7]! << 8) | bytes[at + 8]! };
    at += 2 + length;
  }
  throw new Error("no frame header");
}

describe("the listing file", () => {
  it("is served as JSON at /nano-game.json, small, with the security headers", async () => {
    const res = await worker.fetch(new Request("https://game.test/nano-game.json"), env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const text = await res.text();
    expect(text.length).toBeLessThan(16 * 1024);
    expect(JSON.parse(text)).toEqual(listing(env, new Request("https://game.test/nano-game.json")));
  });

  it("names the game, its play address and pictures on its own origin, and the creator's whole address", () => {
    const file = listing(env, new Request("https://game.test/nano-game.json?x=1"));
    expect(file).toMatchObject({
      nanoGame: 1,
      name: GAME.name,
      play: "https://game.test/",
      art: { wide: "https://game.test/art/wide.jpg", tall: "https://game.test/art/tall.jpg" },
      creator: { nano: CREATOR },
      multiplayer: false,
      ages: "18+",
      signin: "exchange",
    });
    expect(file.name.length).toBeLessThanOrEqual(60);
    expect(file.line.length).toBeLessThanOrEqual(140);
    expect(file.creator.name.length).toBeGreaterThan(0);
    expect(file.regions.length).toBeGreaterThan(0);
  });

  it("names no sale: no key of a look or a price at any depth, and no price in words", () => {
    const file = listing(env, new Request("https://game.test/nano-game.json"));
    for (const key of keysOf(file)) expect(key).not.toMatch(SALE_KEY);
    for (const text of [file.name, file.line, file.creator.name]) expect(text).not.toMatch(PRICE_TEXT);
  });

  it("has no address while the game keeps the example address (Nanoterra's check then fails, and says so)", () => {
    expect(listing({ ...env, RECEIVE_ADDRESS: EXAMPLE }, new Request("https://game.test/nano-game.json")).creator.nano).toBeNull();
  });
});

describe("the two pictures", () => {
  const wide = new Uint8Array(readFileSync("public/art/wide.jpg"));
  const tall = new Uint8Array(readFileSync("public/art/tall.jpg"));

  it("are JPEGs under 1 MB: a wide one of 960 x 540 or more, a tall one of 540 x 720 or more", () => {
    expect(wide.length).toBeLessThan(1024 * 1024);
    expect(tall.length).toBeLessThan(1024 * 1024);
    const w = jpegSize(wide);
    const t = jpegSize(tall);
    expect(w.width).toBeGreaterThan(w.height);
    expect(w.width).toBeGreaterThanOrEqual(960);
    expect(w.height).toBeGreaterThanOrEqual(540);
    expect(t.height).toBeGreaterThan(t.width);
    expect(t.width).toBeGreaterThanOrEqual(540);
    expect(t.height).toBeGreaterThanOrEqual(720);
  });
});

describe("a real address with test mode on", () => {
  it("keeps every pay view in test mode: no address and no link to pay", async () => {
    const config = await new Browser().call(env, "/api/config");
    expect(config.body.testMode).toBe(true);

    // One dollar a XNO in the store, so the shop asks no price feed.
    await shopOf(env, NOW).store.saveRate({ usd: 1, sources: ["test"], at: NOW });
    const browser = new Browser();
    browser.jar.set("session", await createSession(env.DB, CREATOR, NOW));
    const order = await browser.call(env, "/api/orders", { body: { lookId: looks.find((l) => l.priceUsd > 0)!.id }, now: NOW });
    expect(order.status).toBe(201);
    expect(order.body.test).toBe(true);
    expect(order.body).not.toHaveProperty("address");
    expect(order.body).not.toHaveProperty("uri");
  });
});
