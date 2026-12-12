// The creator's admin page (/admin): the kit's panel (@nano133/nanoterra/admin/panel), drawn into #admin-panel. The panel shows the game's numbers,
// the Looks, the sales, the players and the settings; only the game's receive address can read any of it (the Worker checks it on every call). It
// draws the page's header too: the game's name on a sign and "Back to the game". The wallet sign-in for the ADMIN login and the sign-out of it are the
// kit's too (@nano133/nanoterra/admin-signin/panel, on the Worker's /api/admin-signin). The shape is the nano133 game starter's src/client/admin.ts.
//
// This file gives the panel what only this game has: its name, its looks and its person check. It gives no picture of its own for the Looks: the game's
// character is drawn by the engine, in the game's page, and its hats are the engine's shapes. So the Looks show the kit's flat picture of each look
// (the body's colour, and the hat in its colour), which is true to looks.json. No part of three.js loads here.

import "@nano133/nanoterra/admin/style.css";
import "./admin.css";
import { mountAdmin } from "@nano133/nanoterra/admin/panel";
import { adminSignIn, adminSignOut } from "@nano133/nanoterra/admin-signin/panel";
import { GAME } from "../shared/game";
import { LOOKS } from "../shared/looks";
import { get, type Config } from "./api";
import { personCheck } from "./turnstile";

/** The game's settings, read once: Turnstile's site key (or null) for the person check before a sign-in starts. */
let config: Promise<Config> | null = null;
const configOf = () => (config ??= get<Config>("/api/config").catch((): Config => ({ name: "", testMode: true, turnstileSiteKey: null })));

mountAdmin(document.getElementById("admin-panel")!, {
  // The page's header: the game's name on the panel's sign, and "Back to the game" to "/" (the kit's default).
  header: { name: GAME.name },
  looks: LOOKS,
  noAddressHelp: "Set RECEIVE_ADDRESS in web/wrangler.jsonc to your own Nano address, then deploy again.",
  // The kit's link to looks.json on GitHub is for a file at the top of a repository. This game's file is in its web folder, so the Looks say where.
  repoHelp: "Your looks are the file web/looks.json in the game's repository.",
  // The wallet sign-in of the ADMIN (its own cookie, `admin`): Berry Wallet or Nautilus. Only a wallet signature that was started from /admin makes
  // an admin login. NanChat is not offered (its text cannot name the admin), and the owner's passkeys are not turned on.
  signIn: adminSignIn({ personCheck: async (box) => personCheck((await configOf()).turnstileSiteKey, box) }),
  // Only the admin login: a player's login in the game (another person's, perhaps) stays.
  signOut: adminSignOut(),
});
