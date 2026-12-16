// The creator's admin (/admin): the kit's handler (@nano133/nanoterra/admin) and the kit's admin sign-in (@nano133/nanoterra/admin-signin, on its one
// fixed route /api/admin-signin), on this game's own D1 tables and the shop's status. Only the creator's own address (RECEIVE_ADDRESS), signed in with a
// wallet less than a day ago, can read or change anything here. The shape is the nano133 game starter's src/worker/admin.ts, without what this game
// does not have: plays, a friends list and a settings file.
//
// The guard is the kit's `adminAccess`, and the sign-in that makes an admin login is the kit's too: never copy either into this file, and never loosen
// them. What this file must get right is the part that is the game's own: the owner (receiveAddress), the session (the admin cookie only), the limits
// and the person check. test/admin.test.ts runs the kit's conformance suites against exactly that chain.

import { createAdminHandler, type AdminHandler, type AdminStatus, type AdminStore, type StoreSummary } from "@nano133/nanoterra/admin";
import { createD1Store } from "@nano133/nanoterra/admin/d1";
import { createAdminSignin, type AdminSignin } from "@nano133/nanoterra/admin-signin";
import { createD1AdminSignin } from "@nano133/nanoterra/admin-signin/d1";
import { d1Limit, visitorKey } from "@nano133/nanoterra/shop/d1";
import { turnstileCheck } from "@nano133/nanoterra/shop/worker";
import { GAME } from "../shared/game";
import { LOOKS } from "../shared/looks";
import { receiveAddress, type Env } from "./env";
import { shopOf } from "./player";
import { memoryLimit } from "./ratelimit";

/**
 * The ADMIN's sign-in: Berry Wallet or Nautilus on /api/admin-signin (`/start`, `/nano/:id`, `/nautilus?id=`, `/check`, `/signout`), with the admin
 * cookie `admin` (one day). Only RECEIVE_ADDRESS makes an admin login (null while the example address is set: then nobody does). Its rows are in the
 * player sign-in's two tables with scope 'admin', and in `admin_logins` (migrations/0004_admin_signin.sql). NanChat stays off (the kit's default: its
 * text cannot name the admin). The starts count with the player's in D1 (20 in 10 minutes for a visitor), after the
 * person check (Turnstile, when the game has its keys).
 *
 * The owner's passkeys are on (`passkeys: true`): the owner's WALLET login links one, and then it opens /admin with no wallet. It cannot move money.
 * "Continue with Nanoterra" (`nanoterra`, kit 0.27.0) is on while the game has its client id and secret: Nanoterra says that the person in this browser is
 * this game's creator there and that RECEIVE_ADDRESS is theirs. It trusts Nanoterra with /admin, never with money: an owner who does not want that takes the
 * line away. A PLAYER's sign-in
 * from Nanoterra never opens /admin. It answers /nanoterra/callback too, so index.ts asks it before the player's connect.
 */
export function adminSigninOf(env: Env, now = Date.now()): AdminSignin {
  return createAdminSignin({
    store: createD1AdminSignin(env.DB),
    owner: receiveAddress(env),
    limit: (key, limit, windowMs, at) => d1Limit(env.DB, key, limit, windowMs, at),
    visitor: (req) => visitorKey(env.DB, req),
    personCheck: (token, req) => turnstileCheck(env, token, req.headers.get("CF-Connecting-IP")),
    passkeys: true,
    nanoterra: { clientId: env.NANOTERRA_CLIENT_ID, secret: env.NANOTERRA_SECRET, site: env.NANOTERRA_ORIGIN },
    now: () => now,
    onError: (e) => console.error("admin sign-in failed", e instanceof Error ? e.message : String(e)),
  });
}

/**
 * What the admin's Game switches (Settings, "Set once"; the Game card before the kit's 0.21.0) are until /admin sets them. This game has no settings file, so these words say what the game does: the player's
 * body is the word of src/shared/game.ts (`character`), a Nanoterra player signs in by the code exchange, and the game has no friends list and no Nanoterra emotes (the
 * kit's own defaults for those two are "nanoterra" and "on", which would not be true here). Free play is left out: the kit's default ("on") is true.
 *
 * The game reads none of the five yet: a press in Game switches is kept in the database and changes nothing for a player.
 */
export const gameDefaults = { character: GAME.character, signin: "exchange", friends: "off", emotes: "off" } as const;

/**
 * The admin's store: this game's D1 tables (meta, orders, owned). The sign-in list (`recentLogins`, the table admin_logins) and "Sign out everywhere"
 * (`signOutEverywhere`: it deletes every admin session and no player's, and ends every admin request that was not delivered) are the admin sign-in's
 * own, on the same tables.
 */
export function gameStore(env: Env): AdminStore {
  const signin = createD1AdminSignin(env.DB);
  return { ...createD1Store(env.DB), recentLogins: (limit) => signin.recentLogins(limit), signOutEverywhere: () => signin.signOutEverywhere() };
}

/** What only this game knows: its address, test mode, the nodes and what is still off (the shop's status). The counts come from the store. */
function adminStatus(env: Env, s: StoreSummary): AdminStatus {
  const shop = shopOf(env).status();
  const warnings = [...shop.warnings];
  if (s.counts.paid_late === 1) warnings.push('1 payment came late. Send it back by hand from your wallet (see "Paid late").');
  if (s.counts.paid_late > 1) warnings.push(`${s.counts.paid_late} payments came late. Send each one back by hand from your wallet (see "Paid late").`);
  return { address: shop.address, testMode: shop.testMode, turnstile: shop.turnstile, nodes: shop.nodes, warnings };
}

/** The admin routes (GET summary, GET and POST game, POST check, POST unmatched, POST signout-all) behind the kit's guard. `ip` keeps the limit of presses for a visitor. */
export function adminHandler(env: Env, now: number, ip: string): AdminHandler {
  return createAdminHandler({
    store: gameStore(env),
    defaults: gameDefaults,
    owner: receiveAddress(env),
    // Only the ADMIN login (its own cookie, made by a wallet signature that was started from /admin): a login made for the game, even the owner's
    // own, is not one.
    session: (req, at) => adminSigninOf(env, now).session(req, at),
    status: (_at, s) => adminStatus(env, s),
    lookName: (id) => LOOKS.find((l) => l.id === id)?.name,
    // "Check payments" in the Sales tab ("Check payments now" before the kit's 0.21.0): the shop's own scan, for the owner who does not want to wait for the timed job (every 10 minutes: wrangler.jsonc).
    check: (at) => shopOf(env, now).scan(at),
    // "Payment with no sale" in the Sales tab ("Unmatched payments" before the kit's 0.21.0): the receives on the address that no order recorded (one history call on the nodes). It shows a payment that came
    // after its order ended.
    unmatched: (at, since) => shopOf(env, now).unmatched(at, since),
    limit: (key, limit, windowMs, at) => memoryLimit(`${key}|${ip}`, limit, windowMs, at),
    now: () => now,
    onError: (e) => console.error("admin failed", e instanceof Error ? e.message : String(e)),
  });
}
