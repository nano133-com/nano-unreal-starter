// Sign in from Nanoterra: the kit's part, @nano133/nanoterra/connect (its README, "Nanoterra connect"). A player who is
// signed in at nanoterra.party presses Play there and arrives here signed in, with the character that they made there.
//
// Every check of the flow is the kit's: the state and its cookie, the code exchange with NANOTERRA_SECRET, "Sign in as
// <name>?", the press, "Switch to <name>?", Continue and Not me. This file gives the kit only what is this game's own: the
// player's session (the kit's player sign-in, with the word "nanoterra"), the session here for a press, the row of what
// Nanoterra said, and the screens' stylesheets. The shape is the nano133 game starter's src/worker/nanoterra.ts.
//
// The secret stays in the Worker: never put it in a page, a log or a message. It is not set in this repository at all:
// until the owner connects the game, the four routes answer "not set up". The owner connects it with "Connect my game"
// on nanoterra.party (the game then keeps the secret in D1), or sets the two settings by hand. index.ts reads the pair
// with withNanoterraPair before anything reads those two.

import { packedOf, type Connect, type Look, type PackedRecord, type Player } from "@nano133/nanoterra/connect";
import { createWorkerConnect, createWorkerConnectGame } from "@nano133/nanoterra/connect/worker";
import { receiveAddress, type Env } from "./env";
import { playerSignin } from "./player";

/** The screens' look: the kit's stylesheet (the build copies it: vite.config.ts), then the game's own colours (public/nanoterra.css). */
export const NANOTERRA_STYLESHEETS = ["/nanoterra-kit.css", "/nanoterra.css"];

/**
 * "Connect my game" (GET /nanoterra/connect, which Nanoterra calls after the creator's press): `handle(request)` gives
 * null for any other path. `address` is the one that the listing file names.
 */
export function nanoterraConnectGame(env: Env, o: { fetch?: typeof fetch } = {}) {
  return createWorkerConnectGame(env, { address: receiveAddress(env), fetch: o.fetch });
}

/** The four routes (/nanoterra/start, /callback, /confirm, /cancel): `handle(request)` answers them and gives null for any other path. */
export function nanoterraConnect(env: Env, o: { now?: number; fetch?: typeof fetch } = {}): Connect {
  const now = o.now ?? Date.now();
  return createWorkerConnect(env, {
    now: () => now,
    fetch: o.fetch,
    // The player's session: the kit's sign-in makes it (the cookie `session`, 30 days), with the word "nanoterra".
    signIn: (req, player) => playerSignin(env, now).signIn(req, player.address, "nanoterra"),
    // The session here, for a press: its address, and the name of a Nanoterra session.
    session: async (req) => {
      const here = await playerSignin(env, now).session(req);
      if (!here) return null;
      const known = here.via === "nanoterra" ? await playerOf(env.DB, here.address) : null;
      return { address: here.address, name: known?.username };
    },
    // What Nanoterra says about this address is kept now (it is that address's own data, and the exchange proved the code and the secret).
    keep: async (player: Player) => {
      await env.DB.prepare(
        "INSERT INTO nanoterra_players (address, username, look, record, items, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(address) DO UPDATE SET username = excluded.username, look = excluded.look, record = excluded.record, items = excluded.items, updated_at = excluded.updated_at",
      )
        .bind(player.address, player.username, JSON.stringify(player.look), player.record ? JSON.stringify(player.record) : null, JSON.stringify(player.items), now)
        .run();
    },
    screens: { stylesheets: NANOTERRA_STYLESHEETS },
  });
}

/** The name and the character kept from the player's last Nanoterra sign-in, for the game's own screens and its body (`/api/me`). */
export async function playerOf(db: D1Database, address: string): Promise<{ username: string; look: Look; record: PackedRecord | null; items: string[] } | null> {
  const row = await db.prepare("SELECT username, look, record, items FROM nanoterra_players WHERE address = ?").bind(address).first<{ username: string; look: string; record: string | null; items: string }>();
  if (!row) return null;
  try {
    // Read again with the same care as at the sign-in: a stored value that is not whole is left out.
    const k = row.record ? (JSON.parse(row.record) as unknown) : null;
    return { username: row.username, look: JSON.parse(row.look) as Look, record: Array.isArray(k) ? packedOf({ v: 2, k }) : null, items: JSON.parse(row.items) as string[] };
  } catch {
    return null;
  }
}
