// The admin, on this game's own chain. The kit's conformance suites (@nano133/nanoterra/admin/conformance) run against the admin cookie, the admin
// sign-in's session (@nano133/nanoterra/admin-signin on /api/admin-signin), receiveAddress, the D1 store and the whole Worker (worker.fetch). They
// prove the part that is the game's own: that the game reads the ADMIN cookie only, passes its real owner, and that every route the handler lists is
// behind the guard. The pure guard has its own tests in the kit. The shape is the nano133 game starter's test/adminConformance.test.ts, without what
// this game does not have (the owner's passkeys, plays).
//
// No network and no real wallet: each key is made in the test, and no order waits for a payment, so the payment check asks no node.

import { SETTING_KEYS } from "@nano133/nanoterra/admin";
import { adminConformance, adminSigninConformance, adminStoreConformance, type ConformanceHost, type SigninHost, type StoreHarness, type Who } from "@nano133/nanoterra/admin/conformance";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GAME } from "../src/shared/game";
import { LOOKS } from "../src/shared/looks";
import { adminHandler, gameStore } from "../src/worker/admin";
import { EXAMPLE_ADDRESS, type Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { Browser, createSession, makeDb, ORIGIN, testAccount } from "./helpers";
import { SIGNIN, signedInWith, walletAnswer, walletFrom } from "./wallet";

let db: D1Database;
let close: () => Promise<void>;
const owner = testAccount();
const other = testAccount();
beforeAll(async () => ({ db, close } = await makeDb()));
afterAll(() => close());
beforeEach(async () => {
  for (const t of ["orders", "owned", "sessions", "hits", "meta", "nanoterra_players", "admin_logins", "signin_requests"]) await db.prepare(`DELETE FROM ${t}`).run();
  // A fresh price, so no test asks a real price feed.
  await db.prepare("INSERT INTO meta (key, value, at) VALUES ('rate', ?, ?)").bind(JSON.stringify({ usd: 1, sources: ["test"] }), Date.now()).run();
  await db.prepare("INSERT INTO meta (key, value, at) VALUES ('salt', 'abc', 1)").run();
});

/** An empty bucket. The admin reads no file of the game; another spelling of an admin path (/API/ADMIN/SUMMARY) is a file that the game does not have. */
const NO_GAME = { head: async () => null, get: async () => null } as unknown as R2Bucket;
/** No node may be asked: an address that answers nothing. */
const NO_NODE = "http://127.0.0.1:9";
/** The game as it sells for real: the owner's own address, test mode off. */
const live = (): Env => ({ DB: db, GAME: NO_GAME, RECEIVE_ADDRESS: owner.address, TEST_MODE: "off", TURNSTILE_SITE_KEY: "none", NANO_NODES: NO_NODE });
/** While no owner address is set, the game runs with the example address (nobody's key): the admin is closed to everyone. */
const noOwner = (): Env => ({ ...live(), RECEIVE_ADDRESS: EXAMPLE_ADDRESS });
const DAY = 24 * 60 * 60_000;
let calls = 0;
/** A different address for each call: the limits for one address must never be what refuses a request in this file. */
const from = () => `198.51.100.${(calls++ % 250) + 1}`;

/**
 * The game's own sessions, one for each kind of visitor the suite names. `base` is the game's origin: over https the cookies are `__Host-session` and
 * `__Host-admin`, and the suite runs on both (the `__Host-` branch of the cookie code is the one that runs online). `again`: the same login as the last
 * one of this kind.
 */
function sessions(base: string) {
  const prefix = base.startsWith("https:") ? "__Host-" : "";
  const last = new Map<Who, string>();
  const cookie = (name: "session" | "admin", token: string) => `${prefix}${name}=${token}`;
  /** Ends a login with the game's OWN admin sign-out route and the real cookie. */
  const signOut = async (mine: string) => {
    const out = await worker.fetch(new Request(`${base}/api/admin-signin/signout`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, Cookie: mine, "CF-Connecting-IP": from() }, body: "{}" }), live());
    expect(out.status).toBe(200);
  };
  async function make(who: Who): Promise<string | null> {
    const now = Date.now();
    switch (who) {
      case "signed_out":
        return null;
      case "game_login":
        // A login made for the game's PLAYERS (cookie `session`), the owner's own: it must NOT open the admin.
        return cookie("session", await createSession(db, owner.address, now, "wallet", "play"));
      case "game_token_as_admin":
        // The token of a login made for the game's players, put in the ADMIN cookie: the admin scope's hashed keys must not match it.
        return cookie("admin", await createSession(db, owner.address, now, "wallet", "play"));
      case "nanoterra_login":
        return cookie("admin", await createSession(db, owner.address, now, "nanoterra", "admin"));
      case "unknown_via_login":
        // An admin-scope row whose login word is none that the game writes: it must never be read as a wallet login.
        return cookie("admin", await createSession(db, owner.address, now, "ticket", "admin"));
      case "old_valid_row": {
        // More than a day old by its creation time, but the row's own expiry is still in the future: only the guard's age check can refuse it.
        const made = now - DAY - 60_000 - calls++;
        const token = await createSession(db, owner.address, made, "wallet", "admin");
        await db.prepare("UPDATE sessions SET expires_at = ? WHERE created_at = ?").bind(now + DAY, made).run();
        return cookie("admin", token);
      }
      case "other_wallet":
        return cookie("admin", await createSession(db, other.address, now, "wallet", "admin"));
      case "expired_login": {
        // Made an hour ago, so the guard's one-day age check would allow it, but the game's own store has expired it: only the store can refuse it.
        const made = now - 3_600_000 - calls++;
        const token = await createSession(db, owner.address, made, "wallet", "admin");
        await db.prepare("UPDATE sessions SET expires_at = ? WHERE created_at = ?").bind(now - 1000, made).run();
        return cookie("admin", token);
      }
      case "signed_out_login": {
        // A login that the game's own admin sign-out route ended.
        const mine = cookie("admin", await createSession(db, owner.address, now, "wallet", "admin"));
        await signOut(mine);
        return mine;
      }
      case "no_address":
      case "owner":
        return cookie("admin", await createSession(db, owner.address, now, "wallet", "admin"));
    }
  }
  const get = async (who: Who, again = false): Promise<string | null> => {
    if (again && last.has(who)) return last.get(who)!;
    const made = await make(who);
    if (made) last.set(who, made);
    return made;
  };
  /** Ends the login of the last request of this kind. */
  const end = async (who: Who) => {
    const mine = last.get(who);
    if (mine) await signOut(mine);
  };
  return { get, end };
}

const host = (base: string = ORIGIN): ConformanceHost => {
  const routes = adminHandler(live(), Date.now(), "203.0.113.1");
  const sess = sessions(base);
  return {
    routes: routes.routes,
    basePath: routes.basePath,
    origin: base,
    // Routes under /api/admin that a later change might serve. The Worker sends every path under the base to the kit's handler first.
    otherRoutes: [
      { method: "GET", path: "/api/admin/orders" },
      { method: "GET", path: "/api/admin/" },
      { method: "GET", path: "/api/admin/summary.json" },
      { method: "POST", path: "/api/admin/debug" },
      { method: "GET", path: "/api/admin/game/" },
      { method: "POST", path: "/api/admin/game/" },
      { method: "GET", path: "/api/admin/logins" },
      { method: "GET", path: "/api/admin/unmatched" },
    ],
    endLogin: sess.end,
    async request(who, req) {
      const headers = new Headers({ "CF-Connecting-IP": from(), ...req.headers });
      const cookie = await sess.get(who, req.again);
      let path = req.path;
      if (cookie && req.tokenAt && (who === "game_login" || who === "game_token_as_admin")) {
        // The player's login token in a place that is not the game's cookie, and no cookie.
        const token = cookie.slice(cookie.indexOf("=") + 1);
        if (req.tokenAt === "bearer") headers.set("Authorization", `Bearer ${token}`);
        else if (req.tokenAt === "header") headers.set("X-Auth-Token", token);
        else path += `${path.includes("?") ? "&" : "?"}token=${token}&t=${token}&access_token=${token}`;
      } else if (cookie) headers.set("Cookie", cookie);
      return worker.fetch(new Request(`${base}${path}`, { method: req.method, headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body }), who === "no_address" ? noOwner() : live());
    },
  };
};

describe("the kit's admin conformance suite, run against this game's own sessions, store and Worker", () => {
  for (const c of adminConformance(host())) it(c.name, c.run, c.timeoutMs);
});

describe("the same suite over https, where the cookies are __Host-session and __Host-admin", () => {
  for (const c of adminConformance(host("https://game.test"))) it(`[https] ${c.name}`, c.run, c.timeoutMs);
});

/**
 * The game's own sign-in chain, driven for the kit's contract: Berry Wallet or Nautilus, started for the game (the player's sign-in, /api/signin) or
 * for the admin (the admin's sign-in, /api/admin-signin), signed by the owner, finished by a browser on either.
 */
function signinHost(way: "berry" | "nautilus"): SigninHost {
  type Handle = { browser: Browser; start: { body: Record<string, any> }; scope: "game" | "admin" };
  const name = (s: "game" | "admin") => (s === "admin" ? "admin" : "play");
  // The game's clock for this host: `advance` moves it, and every call after it (the wallet's and the browser's) is made at that time.
  let offset = 0;
  const at = () => Date.now() + offset;
  let browsers = 0;
  const visitor = () => `203.0.113.${(browsers++ % 250) + 1}`;
  const wallet = () => (walletFrom.ip = `198.51.100.${(walletFrom.n = ((walletFrom.n ?? 0) + 1) % 250) + 1}`);
  return {
    async start(scope) {
      // A new address for each browser and for each signature: the limits for one address must never be what refuses a call here.
      const browser = new Browser(ORIGIN, { "CF-Connecting-IP": visitor(), "CF-IPCountry": "US", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36" });
      const start = await browser.call(live(), `${SIGNIN[name(scope)]}/start`, { body: { way } });
      expect(start.status).toBe(200);
      return { browser, start, scope } satisfies Handle;
    },
    async sign(h) {
      wallet();
      const out = await walletAnswer(live(), way, (h as Handle).start.body, owner, at());
      // Berry Wallet's accepted answer is 204 with no body, Nautilus's is 200 with status 0. Anything else is a refusal, and a refusal is a fault of the test, never a pass.
      const accepted = way === "berry" ? out.status === 204 : out.status === 200 && out.body?.status === 0;
      if (!accepted) throw new Error(`the wallet's signature was refused: ${out.status} ${JSON.stringify(out.body)}`);
    },
    async finish(h, as, credentials) {
      const { browser, start, scope } = h as Handle;
      const b = new Browser(ORIGIN);
      if (credentials !== "other") b.jar = new Map(browser.jar);
      if (credentials === "retyped") {
        // The browser that started it, presenting its starter as the OTHER scope would read it: copied to the other scope's cookie name, and (for an admin
        // request finished as the game) with the admin scope's hashing prefix put in front, the value that the game's own hashing would turn into the stored admin hash.
        if (scope === "admin" && as === "game") b.jar.set("starter", `admin:${browser.jar.get("starter-admin")}`);
        if (scope === "game" && as === "admin") b.jar.set("starter-admin", browser.jar.get("starter")!);
      }
      b.headers = { "CF-Connecting-IP": visitor() };
      await b.call(live(), `${SIGNIN[name(as)]}/check`, { body: { id: start.body.id, way }, now: at() });
      return { admin: b.jar.has("admin"), game: b.jar.has("session") };
    },
    async signOutEverywhere() {
      wallet();
      const admin = await signedInWith(live(), way, owner, "admin", new Browser(ORIGIN, { "CF-Connecting-IP": visitor() }));
      expect((await admin.call(live(), "/api/admin/signout-all", { method: "POST", body: {} })).status).toBe(200);
    },
    async advance(ms) {
      offset += ms;
    },
  };
}

describe("the kit's sign-in chain contract, run against this game's own two sign-ins (Berry Wallet, Nautilus)", () => {
  for (const way of ["berry", "nautilus"] as const) for (const c of adminSigninConformance(signinHost(way), { signOutEverywhere: true, advance: true })) it(`[${way}] ${c.name}`, c.run);
});

describe("the kit's store contract, run against this game's D1 store and its real tables", () => {
  const harness = async (): Promise<StoreHarness> => {
    // A new game has no price yet (the beforeEach above gave this file one, like the other tests).
    await db.prepare("DELETE FROM meta WHERE key = 'rate'").run();
    return {
      store: gameStore(live()),
      async seed(d) {
        for (const o of d.orders ?? []) {
          await db
            .prepare("INSERT INTO orders (id, player, look_id, usd, rate, amount, status, created_at, expires_at, hold_until, hash, payer, paid_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(o.id, o.player, o.lookId, o.usd, o.amountRaw, o.status, o.createdAt, o.expiresAt, o.expiresAt, o.hash, o.payer, o.paidAt)
            .run();
        }
        for (const o of d.owned ?? []) await db.prepare("INSERT OR REPLACE INTO owned (player, look_id, order_id, granted_at) VALUES (?, ?, 'x', ?)").bind(o.player, o.lookId, o.at).run();
        if (d.rate) await db.prepare("INSERT OR REPLACE INTO meta (key, value, at) VALUES ('rate', ?, ?)").bind(d.rate.value, d.rate.at).run();
      },
      async seedLogins(rows) {
        for (const r of rows) await db.prepare("INSERT INTO admin_logins (at, country, browser) VALUES (?, ?, ?)").bind(r.at, r.country, r.browser).run();
      },
      async seedSessions(n) {
        const now = Date.now();
        for (let i = 0; i < n.admin; i++) await db.prepare("INSERT INTO sessions (id_hash, address, created_at, expires_at, via, scope) VALUES (?, ?, ?, ?, 'wallet', 'admin')").bind(`seed-admin-${i}-${now}`, owner.address, now, now + DAY).run();
        for (let i = 0; i < n.play; i++) await db.prepare("INSERT INTO sessions (id_hash, address, created_at, expires_at, via, scope) VALUES (?, ?, ?, ?, 'wallet', 'play')").bind(`seed-play-${i}-${now}`, owner.address, now, now + 30 * DAY).run();
      },
      async seedRequests(n) {
        const now = Date.now();
        for (let i = 0; i < n.admin + n.game; i++) {
          const scope = i < n.admin ? "admin" : "play";
          await db.prepare("INSERT INTO signin_requests (id, way, starter, status, expires_at, delivered, scope) VALUES (?, 'berry', 'seed', 'signedin', ?, 0, ?)").bind(`seed-req-${scope}-${i}-${now}`, now + 300_000, scope).run();
        }
      },
      async pendingRequests() {
        const n = async (scope: string) => (await db.prepare("SELECT COUNT(*) AS n FROM signin_requests WHERE scope = ? AND delivered = 0 AND id LIKE 'seed-req-%'").bind(scope).first<{ n: number }>())!.n;
        return { admin: await n("admin"), game: await n("play") };
      },
      async sessionCounts() {
        const n = async (scope: string) => (await db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE scope = ? AND id_hash LIKE 'seed-%'").bind(scope).first<{ n: number }>())!.n;
        return { admin: await n("admin"), play: await n("play") };
      },
      async snapshot() {
        const q = async (sql: string) => JSON.stringify((await db.prepare(sql).all()).results);
        return [await q("SELECT * FROM orders ORDER BY id"), await q("SELECT * FROM owned ORDER BY player, look_id"), await q(`SELECT * FROM meta WHERE key NOT IN (${[...Object.values(SETTING_KEYS), "salt"].map((k) => `'${k}'`).join(", ")}) ORDER BY key`)].join("|");
      },
    };
  };
  for (const c of adminStoreConformance(harness)) it(c.name, c.run);
});

describe("what only this game's wiring decides", () => {
  /** The owner's admin login (cookie `admin`), as a wallet signature started from /admin makes it. */
  const ownerIn = async (env = live()) => signedInWith(env, "berry", owner, "admin", new Browser(ORIGIN, { "CF-Connecting-IP": from() }));
  const options = (path: string, cookie?: string) =>
    worker.fetch(new Request(`${ORIGIN}${path}`, { method: "OPTIONS", headers: { "CF-Connecting-IP": from(), Origin: ORIGIN, "Access-Control-Request-Method": "POST", ...(cookie ? { Cookie: cookie } : {}) } }), live());

  it("the owner, signed in with a wallet from /admin, reads the game's own status: the address, live mode, the shop's warnings and no order", async () => {
    const admin = await ownerIn();
    const r = await admin.call(live(), "/api/admin/summary");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ address: owner.address, testMode: false, turnstile: false, counts: { open: 0, paid: 0, expired: 0, paid_late: 0 } });
    expect(r.body.warnings.join(" ")).toMatch(/Turnstile is OFF/);
    // The Game card starts from the game's own four words (it has no friends list and no Nanoterra emotes); the kit's default holds for free play.
    const game = await admin.call(live(), "/api/admin/game");
    expect(game.body).toMatchObject({ character: GAME.character, signin: "exchange", friends: "off", emotes: "off", freePlay: "on" });
    // That sign-in is on the Sign-ins list, with no address in it.
    expect(JSON.stringify(r.body.logins)).not.toContain("nano_");
    expect(r.body.logins).toHaveLength(1);
  });

  it("test mode shows on the status while TEST_MODE is on, and the admin is closed while the example address is set", async () => {
    const admin = await ownerIn();
    expect((await admin.call({ ...live(), TEST_MODE: "on" }, "/api/admin/summary")).body).toMatchObject({ address: owner.address, testMode: true });
    const closed = await admin.call(noOwner(), "/api/admin/summary");
    expect(closed.status).toBe(403);
    expect(closed.body.reason).toBe("no_address");
    // No wallet makes an admin login either: there is no owner, so a signature is nobody's.
    const visitor = new Browser(ORIGIN, { "CF-Connecting-IP": from() });
    const start = await visitor.call(noOwner(), "/api/admin-signin/start", { body: { way: "berry" } });
    expect(start.status).toBe(200);
    await walletAnswer(noOwner(), "berry", start.body, owner);
    const check = await visitor.call(noOwner(), "/api/admin-signin/check", { body: { id: start.body.id, way: "berry" } });
    expect(check.body.status).toBe("not_owner");
    expect(visitor.jar.has("admin")).toBe(false);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE scope = 'admin' AND created_at > ?").bind(Date.now() - 2000).first<{ n: number }>())!.n).toBe(1);
  });

  it("names the look of each order from looks.json, and warns about a payment that came late", async () => {
    const now = Date.now();
    // This game's own looks: the first and the last look with a price (one look twice, when the game sells only one).
    const paid = LOOKS.filter((l) => l.priceUsd > 0);
    const [first, last] = [paid[0]!, paid[paid.length - 1]!];
    const order = db.prepare("INSERT INTO orders (id, player, look_id, usd, rate, amount, status, created_at, expires_at, hold_until, hash, payer, paid_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)");
    await order.bind("a".repeat(24), other.address, first.id, "1.00", "1000000000000000000000000000000", "paid", now - 5000, now + 900_000, now + 4_500_000, "A".repeat(64), other.address, now - 1000).run();
    await order.bind("b".repeat(24), other.address, last.id, "0.01", "10000000000000000000000000000", "paid_late", now - 2 * DAY, now - 2 * DAY + 900_000, now - 2 * DAY + 4_500_000, "B".repeat(64), other.address, now - DAY).run();
    const r = await (await ownerIn()).call(live(), "/api/admin/summary");
    expect(r.status).toBe(200);
    expect(r.body.orders.map((o: { lookId: string; look: string }) => [o.lookId, o.look]).sort()).toEqual([[first.id, first.name], [last.id, last.name]].sort());
    expect(r.body.warnings.join(" ")).toMatch(/1 payment came late\. Send it back by hand from your wallet/);
  });

  it('"Check payments now" is the shop\'s own scan: with no order waiting it asks no node', async () => {
    const r = await (await ownerIn()).call(live(), "/api/admin/check", { body: {} });
    expect(r.status).toBe(200);
    expect(r.body.scan).toBeDefined();
    expect(r.body.scan.error).toBeUndefined();
  });

  it("a player's login never opens the admin, and /api/me never calls a player an admin", async () => {
    const player = await signedInWith(live(), "berry", owner, "play", new Browser(ORIGIN, { "CF-Connecting-IP": from() }));
    expect((await player.call(live(), "/api/admin/summary")).status).toBe(401);
    expect((await player.call(live(), "/api/me")).body).toMatchObject({ address: owner.address, admin: false });
  });

  it("a preflight for the admin is not answered for a visitor: 401, and no CORS header; for the owner, 405", async () => {
    const owned = `admin=${await createSession(db, owner.address, Date.now(), "wallet", "admin")}`;
    for (const path of ["/api/admin/summary", "/api/admin/game", "/api/admin/check", "/api/admin/anything"]) {
      const res = await options(path);
      expect(res.status, path).toBe(401);
      expect([...res.headers.keys()].some((k) => k.startsWith("access-control-")), path).toBe(false);
      // The owner: 405 for a route that exists (it has no OPTIONS), 404 for a path that does not.
      expect((await options(path, owned)).status, path).toBe(path.endsWith("anything") ? 404 : 405);
    }
    // The game's own preflight is unchanged: its own origin gets 204.
    const own = await options("/api/signin/start");
    expect(own.status).toBe(204);
    expect(own.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });

  it("the admin has no part that this game did not turn on: no NanChat, no passkey, no plays", async () => {
    const visitor = () => new Browser(ORIGIN, { "CF-Connecting-IP": from() });
    // NanChat's text cannot name the admin: the kit refuses it for the admin, and the player's sign-in still has it.
    const nanchat = await visitor().call(live(), "/api/admin-signin/start", { body: { way: "nanchat" } });
    expect(nanchat.status).toBe(400);
    expect((await visitor().call(live(), "/api/signin/start", { body: { way: "nanchat" } })).status).toBe(200);
    // The owner's passkeys are off: their routes are no routes.
    for (const path of ["/api/admin-signin/passkey", "/api/admin-signin/passkeys", "/api/admin-signin/passkey/link"]) expect((await visitor().call(live(), path, { body: {} })).status, path).toBe(404);
    expect(adminHandler(live(), Date.now(), "203.0.113.1").routes.map((r) => `${r.method} ${r.path}`)).toEqual(["GET /api/admin/summary", "GET /api/admin/game", "POST /api/admin/game", "POST /api/admin/check", "POST /api/admin/unmatched", "POST /api/admin/signout-all"]);
    const summary = (await (await signedInWith(live(), "nautilus", owner, "admin", visitor())).call(live(), "/api/admin/summary")).body;
    expect(summary.plays ?? []).toEqual([]);
  });

  it("a press on the Game card is kept and changes no order, no owned look and no price", async () => {
    const admin = await ownerIn();
    const before = JSON.stringify((await db.prepare("SELECT * FROM meta WHERE key = 'rate'").all()).results);
    const press = await admin.call(live(), "/api/admin/game", { body: { friends: "own" } });
    expect(press.status).toBe(200);
    expect((await admin.call(live(), "/api/admin/game")).body).toMatchObject({ friends: "own", fromAdmin: { friends: true, character: false } });
    expect(JSON.stringify((await db.prepare("SELECT * FROM meta WHERE key = 'rate'").all()).results)).toBe(before);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM orders").first<{ n: number }>())!.n).toBe(0);
  });
});
