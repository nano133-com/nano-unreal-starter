// Test helpers. No real network and no real money: a real D1 database (SQLite in workerd, through Miniflare) with this
// game's own migrations, a small fake browser that keeps cookies, a mock Nano node on 127.0.0.1, and keys made in each test run (never a real wallet).
// The shape is the nano133 game starter's test/helpers.ts.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { ed25519 } from "@noble/curves/ed25519.js";
import { eddsa } from "@noble/curves/abstract/edwards.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import * as nanoNs from "nanocurrency-web";
import { ADMIN_SESSION_MS, adminKey } from "@nano133/nanoterra/admin-signin";
import { SESSION_DAYS } from "@nano133/nanoterra/player-signin";
import type { Env } from "../src/worker/env";
import { handleApi } from "../src/worker/index";

/** Runs files of migrations/ on a database, in the order given. */
export async function migrate(db: D1Database, files: string[]): Promise<void> {
  for (const file of files) {
    const sql = readFileSync(`migrations/${file}`, "utf8").replace(/--[^\n]*/g, "");
    for (const stmt of sql.split(";")) if (stmt.trim()) await db.prepare(stmt).run();
  }
}

/** A fresh D1 database with the game's tables: every file of migrations/, in order (or only the files given). */
export async function makeDb(files: string[] = readdirSync("migrations").sort()): Promise<{ db: D1Database; close: () => Promise<void> }> {
  // Miniflare 5 (the one in wrangler 4.149) reads its older option form through convertV4MiniflareOptions.
  const mf = new Miniflare(
    convertV4MiniflareOptions({ modules: true, compatibilityDate: "2026-10-01", script: "export default { fetch() { return new Response('') } }", d1Databases: { DB: `test-${randomUUID()}` } }),
  );
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  await migrate(db, files);
  return { db, close: () => mf.dispose() };
}

/** Every row of the named tables as one text (the kit's conformance suites read it to prove what a store keeps). */
export async function dump(db: D1Database, tables: string[]): Promise<string> {
  const out: string[] = [];
  for (const table of tables) out.push(table, JSON.stringify((await db.prepare(`SELECT * FROM ${table}`).all()).results));
  return out.join("\n");
}

/**
 * A session row as the kit's two sign-ins write it, and the cookie's token: the player's (scope "play": the token's plain SHA-256, 30 days) or the
 * admin's (scope "admin": the SHA-256 of "admin:" and the token, one day). `via` is written as given (a test may write a word the game never writes).
 */
export async function createSession(db: D1Database, address: string, now: number, via = "wallet", scope: "play" | "admin" = "play"): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const key = scope === "admin" ? await adminKey(token) : createHash("sha256").update(token).digest("hex");
  const life = scope === "admin" ? ADMIN_SESSION_MS : SESSION_DAYS * 86_400_000;
  await db.prepare("INSERT INTO sessions (id_hash, address, created_at, expires_at, via, scope) VALUES (?, ?, ?, ?, ?, ?)").bind(key, address, now, now + life, via, scope).run();
  return token;
}

// ---- keys: made fresh in the test, never a real wallet ----

const nanoWeb = ((nanoNs as unknown as { default?: typeof nanoNs }).default ?? nanoNs) as typeof nanoNs;

export type Account = { address: string; privateKey: string };

/** A new random Nano account for this test run only. */
export function testAccount(): Account {
  const a = nanoWeb.wallet.legacyAccounts(randomBytes(32).toString("hex"), 0, 0)[0]!;
  return { address: a.address, privateKey: a.privateKey };
}

const clamp = (b: Uint8Array) => {
  b[0]! &= 248;
  b[31]! &= 127;
  b[31]! |= 64;
  return b;
};
const nanoEd = eddsa(ed25519.Point, (m: Uint8Array) => blake2b(m, { dkLen: 64 }), { adjustScalarBytes: clamp });

/** Signs bytes as a Nano wallet signs a block hash (Ed25519 with BLAKE2b), the way Berry Wallet signs its sign-in. */
export function signBytes(privateKey: string, bytes: Uint8Array): string {
  return Buffer.from(nanoEd.sign(bytes, Buffer.from(privateKey, "hex"))).toString("hex").toUpperCase();
}

/** What Berry Wallet posts for a request it read: the exact text, signed over its SHA-256. */
export function berryAnswer(request: Record<string, string>, account: Account, message: string) {
  const digest = new Uint8Array(createHash("sha256").update(message, "utf8").digest());
  return { protocol: "nano-signin-v1", requestId: request.requestId, address: account.address, signatureType: "nano-ed25519-blake2b-sha256", message, signature: signBytes(account.privateKey, digest) };
}

/** The JSON inside a nanoauth: link: what Nautilus reads (its label, the site's address, where to post). */
export const nanoauthItem = (link: string): { label: string; message: string; account: string; method: { type: string; url: string } } =>
  JSON.parse(Buffer.from(link.replace(/^nanoauth:/, ""), "base64url").toString("utf8"));

/** What Nautilus posts: "<seconds>:<label>:<site address>", signed over its UTF-8 bytes as a block hash is signed. */
export function nautilusAnswer(item: { label: string; account: string }, account: Account, nowMs = Date.now()) {
  const formatted = `${Math.floor(nowMs / 1000)}:${item.label}:${item.account}`;
  const bytes = new Uint8Array(Buffer.from(formatted, "utf8"));
  return { account: account.address, signature: signBytes(account.privateKey, bytes), signed: Buffer.from(formatted, "utf8").toString("hex"), formatted, message: "x", label: item.label };
}

export const ORIGIN = "http://game.test";

/** A small fake browser: it keeps cookies and sends the Origin of the game's own page. */
export class Browser {
  jar = new Map<string, string>();
  /** The page's origin: http by default, https to see the `__Host-` cookies. `headers`: more headers on every call of this browser (a country, a browser text). */
  constructor(
    public base: string = ORIGIN,
    public headers: Record<string, string> = {},
  ) {}

  async call(env: Env, path: string, o: { method?: string; body?: unknown; origin?: string | null; now?: number } = {}) {
    const headers = new Headers({ "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.7", ...this.headers });
    const origin = o.origin === undefined ? this.base : o.origin;
    if (origin) headers.set("Origin", origin);
    if (this.jar.size) headers.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "));
    const method = o.method ?? (o.body === undefined ? "GET" : "POST");
    const req = new Request(`${this.base}${path}`, { method, headers, body: method === "GET" ? undefined : JSON.stringify(o.body ?? {}) });
    const res = await handleApi(req, env, o.now ?? Date.now());
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair!.indexOf("=");
      const name = pair!.slice(0, i);
      const value = decodeURIComponent(pair!.slice(i + 1));
      if (/Max-Age=0/.test(c) || !value) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, res };
  }
}

// ---- a mock Nano node ----

export type Send = { hash: string; from: string; to: string; amount: string; seenMs: number; confirmed: boolean };

export const hash64 = () => randomBytes(32).toString("hex").toUpperCase();

/** A Nano node on 127.0.0.1 where every payment of `sends` still waits to be received. It answers receivable, account_history and block_info. */
export class MockNode {
  url = "";
  sends: Send[] = [];
  private server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(this.answer(JSON.parse(body || "{}"))));
    });
  });

  async start() {
    await new Promise<void>((ok) => this.server.listen(0, "127.0.0.1", ok));
    const addr = this.server.address();
    this.url = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
    return this;
  }

  stop() {
    return new Promise<void>((ok) => this.server.close(() => ok()));
  }

  private answer(call: Record<string, string>): unknown {
    if (call.action === "receivable") {
      const list = this.sends.filter((s) => s.to === call.account);
      return { blocks: list.length ? Object.fromEntries(list.map((s) => [s.hash, { amount: s.amount, source: s.from }])) : "" };
    }
    // Nothing was received yet, so the address has no history.
    if (call.action === "account_history") return { error: "Account not found" };
    const s = this.sends.find((x) => x.hash === call.hash);
    if (!s) return { error: "Block not found" };
    return { block_account: s.from, amount: s.amount, local_timestamp: String(Math.floor(s.seenMs / 1000)), confirmed: String(s.confirmed), subtype: "send", contents: { link_as_account: s.to } };
  }
}
