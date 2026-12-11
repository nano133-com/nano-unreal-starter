// The kit's own rules, run on THIS game's database (its migrations/ on D1): the shop's money rules and the store rules of the
// player's sign-in and of the admin's. The cases are the kit's (@nano133/nanoterra, /shop/conformance, /player-signin/conformance
// and /admin-signin/conformance); this file only gives them the game's tables. No node and no network: a case pays an order in the store, where no person sees a screen.

import { adminSigninStoreConformance } from "@nano133/nanoterra/admin-signin/conformance";
import { createD1AdminSignin } from "@nano133/nanoterra/admin-signin/d1";
import { playerSigninStoreConformance } from "@nano133/nanoterra/player-signin/conformance";
import { createD1PlayerSignin } from "@nano133/nanoterra/player-signin/d1";
import { SHOP_CASE_TIMEOUT_MS, shopStoreConformance } from "@nano133/nanoterra/shop/conformance";
import { createD1Shop } from "@nano133/nanoterra/shop/d1";
import { afterAll, describe, it } from "vitest";
import { dump, makeDb } from "./helpers";

const open: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of open) await close();
});

describe("the shop's money rules, on this game's database", () => {
  // This game sells looks only (no plays.json, no plays migration).
  const cases = shopStoreConformance(
    async () => {
      const { db, close } = await makeDb();
      open.push(close);
      return { store: createD1Shop(db), dump: () => dump(db, ["orders", "owned", "meta"]) };
    },
    { plays: false },
  );
  for (const c of cases) it(c.name, c.run, SHOP_CASE_TIMEOUT_MS);
});

describe("the player sign-in's store rules, on this game's database", () => {
  const cases = playerSigninStoreConformance(async () => {
    const { db, close } = await makeDb();
    open.push(close);
    return { store: createD1PlayerSignin(db), dump: () => dump(db, ["signin_requests", "sessions", "signin_once"]) };
  });
  for (const c of cases) it(c.name, c.run, SHOP_CASE_TIMEOUT_MS);
});

describe("the admin sign-in's store rules, on this game's database", () => {
  // The owner's passkeys are not turned on in this game, but their two tables came with the kit's file (migrations/0004_admin_signin.sql), so their
  // rules run here too: turning them on later needs no new table.
  const cases = adminSigninStoreConformance(
    async () => {
      const { db, close } = await makeDb();
      open.push(close);
      return { store: createD1AdminSignin(db), dump: () => dump(db, ["signin_requests", "sessions", "admin_logins", "admin_passkeys", "admin_once"]) };
    },
    { passkeys: true },
  );
  for (const c of cases) it(c.name, c.run, SHOP_CASE_TIMEOUT_MS);
});
