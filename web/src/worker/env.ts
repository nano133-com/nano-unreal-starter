// What the Worker gets from Cloudflare: the database, the game's bucket, the settings (wrangler.jsonc "vars") and the secrets.

import { validAddress } from "@nano133/signin/verify";

export interface Env {
  DB: D1Database;
  /** The Unreal Engine web build, one folder a build. */
  GAME: R2Bucket;
  /** The folder of the build that the Worker serves. */
  GAME_BUILD?: string;
  /** The creator's own Nano address: payments go here. */
  RECEIVE_ADDRESS?: string;
  /** "on" keeps test mode even with a real address. */
  TEST_MODE?: string;
  TURNSTILE_SITE_KEY?: string;
  /** Secret. */
  TURNSTILE_SECRET?: string;
  /** Secret: a free Nanswap Nodes API key. Payments are checked there first. */
  NODE_API_KEY?: string;
  /** Optional: public Nano node addresses, separated by commas, instead of the built-in list. */
  NANO_NODES?: string;
  /** The client id that Nanoterra gives the game on its launch page (`ng_` and 20 hex digits). `none` means not set. */
  NANOTERRA_CLIENT_ID?: string;
  /** Secret: the client secret that Nanoterra showed once. With none, the four /nanoterra/ routes answer "not set up". */
  NANOTERRA_SECRET?: string;
  /** Leave it out: the sign-in goes to https://nanoterra.party. A test names a stand-in on this computer. */
  NANOTERRA_ORIGIN?: string;
}

/** The address that belongs to nobody (its key is all zeros): the example in wrangler.jsonc. */
export const EXAMPLE_ADDRESS = "nano_1111111111111111111111111111111111111111111111111111hifc8npp";

/** The creator's address when it is a real one, else null. (The shop checks it the same way: without one, every pay screen is in test mode.) */
export function receiveAddress(env: Env): string | null {
  const a = (env.RECEIVE_ADDRESS ?? "").trim().toLowerCase().replace(/^xrb_/, "nano_");
  if (!a || a === EXAMPLE_ADDRESS) return null;
  // validAddress checks the shape and the checksum (from @nano133/signin).
  return validAddress(a) ? a : null;
}

/** The folder of the live build in the bucket: letters, digits, "-", "_" and "." only, so a setting can never name another path. */
export function gameBuild(env: Env): string {
  const b = (env.GAME_BUILD ?? "").trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(b) ? b : "dev";
}
