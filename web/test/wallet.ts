// The wallet apps of a test: Berry Wallet and Nautilus, played by a key that the test made. They sign a sign-in request that a fake browser started,
// on the player's sign-in (/api/signin) or on the admin's (/api/admin-signin), through the game's own routes. The shape is the nano133 game starter's
// test/api.ts.

import { nanoSigninMessage } from "@nano133/signin";
import type { Env } from "../src/worker/env";
import { handleApi } from "../src/worker/index";
import { berryAnswer, Browser, nanoauthItem, nautilusAnswer, ORIGIN, type Account } from "./helpers";

export type Way = "berry" | "nautilus";

/** Where the wallet app's calls come from. A test that makes many sign-ins moves it, so the wallet route's limit (kept in memory, for a visitor) does not stop it. */
export const walletFrom: { ip: string; n?: number } = { ip: "198.51.100.9" };

/** The wallet app: no cookies, no Origin. */
export async function walletCall(env: Env, path: string, body?: unknown, now = Date.now()) {
  const req = new Request(`${ORIGIN}${path}`, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": walletFrom.ip }, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await handleApi(req, env, now);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** The two sign-ins' routes: the player's and the ADMIN's (the kit's admin sign-in, on its own fixed route). */
export const SIGNIN = { play: "/api/signin", admin: "/api/admin-signin" } as const;

/** Berry Wallet's route for a request: the path of the `request_uri` in the start's link (the player's or the admin's sign-in). */
export const berryPath = (start: Record<string, any>): string => new URL(new URL(start.link).searchParams.get("request_uri")!).pathname;

/** Plays wallet app `way` for a request the browser started (`start`, from either sign-in): reads it, signs it as `account`, posts the answer. */
export async function walletAnswer(env: Env, way: Way, start: Record<string, any>, account: Account, now = Date.now()) {
  if (way === "nautilus") {
    const item = nanoauthItem(start.link);
    return walletCall(env, item.method.url.slice(ORIGIN.length), nautilusAnswer(item, account, now), now);
  }
  const path = berryPath(start);
  const request = (await walletCall(env, path, undefined, now)).body;
  return walletCall(env, path, berryAnswer(request, account, nanoSigninMessage(request, account.address)), now);
}

/**
 * A new browser, signed in as `account` by wallet app `way`, through the game's own routes. `scope` "admin" makes the /admin login (its own cookie) on
 * the admin's sign-in, /api/admin-signin; "play" the player's, on /api/signin.
 */
export async function signedInWith(env: Env, way: Way, account: Account, scope: "play" | "admin" = "play", browser = new Browser()) {
  const start = await browser.call(env, `${SIGNIN[scope]}/start`, { body: { way } });
  if (start.status !== 200) throw new Error(`start: ${start.status} ${JSON.stringify(start.body)}`);
  await walletAnswer(env, way, start.body, account);
  const check = await browser.call(env, `${SIGNIN[scope]}/check`, { body: { id: start.body.id, way } });
  if (check.body?.status !== "signedin") throw new Error(`check: ${JSON.stringify(check.body)}`);
  return browser;
}
