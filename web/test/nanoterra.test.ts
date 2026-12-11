// Sign in from Nanoterra (src/worker/nanoterra.ts, on the kit's @nano133/nanoterra/connect): a player who is signed in at
// nanoterra.party arrives here signed in, and the game learns the character that they made there.
//
// Two things are held here. The kit's own conformance suite (the rules of Nanoterra's protocol) runs on THIS game's Worker
// as it is mounted, so a route mounted wrong fails a case. And this game's own part: what it keeps, and what /api/me gives
// the page (the record that the page turns into the body in the engine). Nanoterra itself is a stand-in (a fake fetch):
// no request leaves this computer. The shape is the nano133 game starter's two tests of the same names.

import { baseRecord, packRecord, unpackRecord } from "@nano133/nanoterra/character/record";
import { connectConformance, connectTestSecret, type ConnectHarness } from "@nano133/nanoterra/connect/conformance";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { nanoterraConnect, playerOf } from "../src/worker/nanoterra";
import { playerSignin } from "../src/worker/player";
import { Browser, makeDb } from "./helpers";

const CLIENT_ID = "ng_00000000000000000002";
// A test secret of Nanoterra's shape, new at each run: never a real one.
const SECRET = connectTestSecret();
// Real-shaped addresses whose keys came from public texts: nobody's wallets.
const PLAYER = "nano_3z35f1d93rfdd3yhzr38ghkd3owdep8c1be8mewh6jfz7aunm6eoh4ixtmfm";
const LOOK = { skin: "#f2c29b", hair: "#3a2a1e", shirt: "#2a9df4", pants: "#1e2a4a", shoes: "#ffffff" };
/** A bucket with no file: the game's files are not this test's subject. */
const NO_GAME = { head: async () => null, get: async () => null } as unknown as R2Bucket;

let env: Env;
let close: () => Promise<void>;

beforeAll(async () => {
  const made = await makeDb();
  close = made.close;
  env = { DB: made.db, GAME: NO_GAME, RECEIVE_ADDRESS: "nano_1111111111111111111111111111111111111111111111111111hifc8npp", TEST_MODE: "on", TURNSTILE_SITE_KEY: "none", NANOTERRA_CLIENT_ID: CLIENT_ID, NANOTERRA_SECRET: SECRET };
});
afterAll(() => close());

describe("the kit's conformance suite, on this game's mounted Worker", () => {
  const site = new Request("https://game.test/");
  for (const c of connectConformance(async (token) => {
    const harness: ConnectHarness = {
      clientId: CLIENT_ID,
      secret: SECRET,
      handle: async (req) => {
        const saved = globalThis.fetch;
        globalThis.fetch = token;
        try {
          return await worker.fetch(req, env);
        } finally {
          globalThis.fetch = saved;
        }
      },
      // The game's own session reader (the cookie `session`): the address a Cookie header is signed in as, or null.
      signedIn: async (cookie) => (await playerSignin(env).session(new Request("https://game.test/", { headers: { Cookie: cookie } })))?.address ?? null,
      // A wallet session of the game for an address (the press's "same account" and "Switch to <name>?" cases).
      sessionFor: async (address) => (await playerSignin(env).signIn(site, address, "wallet")).split(";")[0]!,
    };
    return harness;
  }))
    it(`${c.rule} ${c.name}`, c.run);
});

describe("the character that a player brings", () => {
  // A local dev server (plain http on this computer): the flow's cookies have no `__Host-` prefix there.
  const ORIGIN = "http://127.0.0.1:8787";
  const STATE = "s".repeat(32);
  const CODE = "A".repeat(43);
  const bee = baseRecord("bee");
  const claim = { v: 2, k: packRecord(bee) };
  const answer = (character: Record<string, unknown>) => ({ username: "Ann", address: PLAYER, playerId: PLAYER, character: { v: 1, look: LOOK, items: [], ...character } });
  /** A stand-in for Nanoterra's token route. */
  const nanoterra = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
  const pairOf = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? null;

  /** The whole sign-in as a browser does it: the callback (the "Sign in as Ann?" screen), then Continue. */
  async function signIn(body: unknown, ip: string) {
    const shown = await nanoterraConnect(env, { fetch: nanoterra(body) }).callback(
      new Request(`${ORIGIN}/nanoterra/callback?code=${CODE}&state=${STATE}`, { headers: { "CF-Connecting-IP": ip, Cookie: `nanoterra-state=${STATE}` } }),
    );
    const html = await shown.text();
    const bind = /name="bind" value="([0-9a-f]{32})"/.exec(html)?.[1] ?? "";
    const done = await nanoterraConnect(env).confirm(
      new Request(`${ORIGIN}/nanoterra/confirm`, { method: "POST", headers: { "CF-Connecting-IP": ip, Origin: ORIGIN, Cookie: pairOf(shown, "nanoterra-pending") ?? "" }, body: new URLSearchParams({ bind }) }),
    );
    return { html, done };
  }

  it("asks first, then signs the player in as a Nanoterra player, and /api/me gives the name and the whole character", async () => {
    const { html, done } = await signIn(answer({ record: claim }), "203.0.113.21");
    expect(html).toContain("Sign in as Ann?");
    expect(done.status).toBe(303);
    expect(done.headers.get("Location")).toBe("/");

    const browser = new Browser();
    browser.jar.set("session", decodeURIComponent(pairOf(done, "session")!.slice("session=".length)));
    const me = await browser.call(env, "/api/me");
    expect(me.body).toMatchObject({ address: PLAYER, via: "nanoterra", username: "Ann", look: LOOK, record: claim, admin: false, owned: [] });
    // The page reads the two numbers with the kit: they are the Bee that the player made on Nanoterra.
    expect(unpackRecord(...(me.body.record.k as [number, number]))).toEqual(bee);
  });

  it("gives no record for a player whose Nanoterra sent none: the page then draws the kit's first body", async () => {
    const { done } = await signIn(answer({}), "203.0.113.22");
    const browser = new Browser();
    browser.jar.set("session", decodeURIComponent(pairOf(done, "session")!.slice("session=".length)));
    const me = await browser.call(env, "/api/me");
    expect(me.body.username).toBe("Ann");
    expect(me.body.record).toBeUndefined();
  });

  it("never gives out a stored record that is not whole", async () => {
    await env.DB.prepare("UPDATE nanoterra_players SET record = ? WHERE address = ?").bind(JSON.stringify([2 ** 29, 7]), PLAYER).run();
    expect((await playerOf(env.DB, PLAYER))!.record).toBeNull();
  });

  it("a wallet session of the same address shows no Nanoterra name or character", async () => {
    const cookie = (await playerSignin(env).signIn(new Request(`${ORIGIN}/`), PLAYER, "wallet")).split(";")[0]!;
    const browser = new Browser();
    browser.jar.set("session", decodeURIComponent(cookie.slice("session=".length)));
    const me = await browser.call(env, "/api/me");
    expect(me.body.via).toBe("wallet");
    expect(me.body.username).toBeUndefined();
    expect(me.body.record).toBeUndefined();
  });

  it("answers 'not set up' while the game has no client id and no secret (as this repository has none)", async () => {
    const bare: Env = { ...env, NANOTERRA_CLIENT_ID: "none", NANOTERRA_SECRET: undefined };
    const res = await worker.fetch(new Request("https://game.test/nanoterra/start"), bare);
    expect(res.status).toBe(503);
  });
});
