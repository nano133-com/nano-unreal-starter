// The shop on the Unreal Engine page. The Worker adds this script to the engine's own page (src/worker/game.ts); the game
// itself is the engine's canvas, and nothing here draws in it.
//
// The parts are the nano133 kit's, mounted as the nano133 game starter mounts them (its src/client/main.ts): the Looks sheet
// and the pay sheet (`mountShop`) and the player's sign-in sheet (`mountPlayerSignin`). This file gives them what is this
// game's: what the player owns and wears, and the line of state that shows a look on the character in the engine (looks.ts; the bridge is the kit's).

import "@nano133/nanoterra/shop/style.css";
import "@nano133/nanoterra/player-signin/style.css";
import "@nano133/nanoterra/input/style.css";
import "./style.css";
import { gameWaits, onGameWaits, onSheets, sheetOpened, sheetsOpen } from "@nano133/nanoterra/input";
import { mountPlayerSignin } from "@nano133/nanoterra/player-signin/panel";
import { mountShop, qrSvg } from "@nano133/nanoterra/shop/panel";
import { GAME } from "../shared/game";
import { FREE_LOOK, isOutfit, LOOKS, outfitById, stateLine, type Outfit } from "../shared/looks";
import { get, post, type Config, type Me } from "./api";
import { unpackRecord, type LookRecord } from "@nano133/nanoterra/character/record";
import type { Body } from "./body";
import { holdPointer, onBody, onWorn, tellGame, whenGameIsThere } from "@nano133/nanoterra/engine";
import { onRound } from "./bridge";
import { mountPad } from "./pad";
import { personCheck } from "./turnstile";

const WORN_KEY = "worn.v1";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
const shortAddress = (a: string) => `${a.slice(0, 10)}…${a.slice(-6)}`;

// ---- the page's own parts: a bar with two keys, over the engine's canvas ----

const testFlag = el("span", { class: "shop-pill", hidden: "" }, "Test mode");
const shopKey = el("button", { class: "shop-key", type: "button" }, "Shop");
const accountKey = el("button", { class: "shop-key", type: "button", "aria-haspopup": "true" }, "Sign in");
const menuAddress = el("p", { class: "shop-menu-address" });
const signOutKey = el("button", { class: "shop-key shop-key-wide", type: "button" }, "Sign out");
const menu = el("div", { class: "shop-menu", role: "group", "aria-label": "Your account", hidden: "" }, el("p", {}, "Signed in as"), menuAddress, signOutKey);
const bar = el("div", { class: "shop-bar" }, testFlag, shopKey, accountKey);
/** The sheets' parent. The kit's colour tokens are set on it (style.css). */
const root = el("div", { id: "shop-ui", class: "shop-ui" }, bar, menu);
document.body.append(root);

let config: Config = { name: GAME.name, testMode: true, turnstileSiteKey: null };
let me: Me = { address: null, owned: [], admin: false };

// Named as the page starts: a browser shows a controller to a page only after a press, and the first press counts.
const closeBar = mountPad({ bar, first: shopKey, closed: () => showMenu(false) });

// ---- the look ----

const owns = (look: Outfit) => look.priceUsd === 0 || me.owned.includes(look.id);

/** The look that the player wears: the one they chose, while they own it; else the free one. */
function wornLook(): Outfit {
  let id: string | null = null;
  try {
    id = localStorage.getItem(WORN_KEY);
  } catch {
    // Storage may be off (a private window).
  }
  const look = outfitById(id);
  return look && owns(look) ? look : FREE_LOOK;
}

// ---- the body ----
// The player's body is the nano133 kit's character: the one that a player has on Nanoterra (a record), or the kit's first
// body. The kit builds it in this page and the game draws it (body.ts). A look paints its shirt and gives it a hat.

let body: Body | null = null;
/** A character named in the address, in test mode (see recordFromAddress). */
let demoRecord: LookRecord | null = null;

/**
 * The player's Nanoterra character: the one that Nanoterra sent when the player signed in from there (`/api/me`). The
 * kit reads the two numbers with care (`unpackRecord`): anything that is not on its closed lists is no character.
 */
function playerRecord(): LookRecord | null {
  const k = me.via === "nanoterra" ? me.record?.k : null;
  return (Array.isArray(k) ? unpackRecord(k[0], k[1]) : null) ?? demoRecord;
}
/** What the body shows now, so that the same look is not built twice. */
let bodyShows = "";

function showBody() {
  if (!body) return;
  // A player's own Nanoterra character keeps its own shirt under the free look: a look that they chose paints over it.
  const record = playerRecord();
  const look = wornLook();
  const shirt = record && look === FREE_LOOK ? null : (look.change.body ?? null);
  const key = JSON.stringify([record, shirt]);
  if (key === bodyShows) return;
  if (body.set({ record, shirt })) bodyShows = key;
}

/**
 * For a test or a demo, in test mode only: `#record=2359296,1642` in the address shows that Nanoterra character. The two
 * numbers are the kit's packed record. The kit takes only whole numbers on its closed lists, so this can name a body and
 * nothing else.
 */
function recordFromAddress(): LookRecord | null {
  const m = /[#&]record=(\d{1,10}),(\d{1,10})(?:&|$)/.exec(location.hash);
  return m ? unpackRecord(Number(m[1]), Number(m[2])) : null;
}

/**
 * Tells the game what to show: the worn look, and that it waits while a sheet is open. The kit counts the sheets, its own and the page's: a screen that you
 * add over the game calls `sheetOpened` when it shows, and the function that it got when it goes. Then the game waits, and a controller moves in it.
 */
function showInGame() {
  holdPointer(gameWaits());
  tellGame(stateLine(wornLook(), gameWaits()));
  showBody();
}
// The engine reads the same controller as the page, so the kit's `gameWaits` stays true after a sheet closes, until that press is over.
onGameWaits(showInGame);
// A second sheet changes no wait, but the page still tells the game.
onSheets(showInGame);

function wear(look: Outfit) {
  try {
    localStorage.setItem(WORN_KEY, look.id);
  } catch {
    // The look then lasts for this visit only.
  }
  showInGame();
}

/** Reads the player again (`/api/me`): a payment may have been found while the shop was closed (the scan runs every 10 minutes too). */
async function refreshMe() {
  if (!me.address) return;
  const fresh = await get<Me>("/api/me").catch(() => null);
  if (!fresh) return;
  const changed = fresh.owned.join() !== me.owned.join() || fresh.address !== me.address;
  me = fresh;
  if (changed) {
    renderAccount();
    shop.refresh();
    showInGame();
  }
}

// ---- the shop: the kit's Looks sheet and pay sheet ----
// The server decides every price. In test mode the pay sheet says "TEST MODE: DO NOT PAY", with no QR code and the wallet key off.

const shop = mountShop(root, {
  looks: LOOKS,
  key: false,
  owned: () => me.owned,
  signedIn: () => Boolean(me.address),
  // Buy when nobody is signed in: the sign-in sheet first. The shop's sheet is a modal dialog, so it closes while the sign-in sheet is open.
  signIn: async () => {
    shop.close();
    return signIn();
  },
  worn: (look) => wornLook().id === look.id,
  wear: (look) => {
    if (isOutfit(look)) wear(look);
  },
  // A paid order gave this look: it is the player's now, and they wear it.
  onOwned: (lookId, look) => {
    if (!me.owned.includes(lookId)) me = { ...me, owned: [...me.owned, lookId] };
    if (isOutfit(look)) wear(look);
    void refreshMe();
  },
  personCheck: (box) => personCheck(config.turnstileSiteKey, box),
  // The server refused an order with 401: the session ended. The player is signed out here too.
  onSessionEnd: () => {
    me = { address: null, owned: [], admin: false };
    renderAccount();
    showInGame();
  },
  onOpen: () => void refreshMe(),
});

// ---- the account ----

function renderAccount() {
  // A player who came from Nanoterra sees the name that Nanoterra sent (as text, never as HTML).
  accountKey.textContent = me.address ? (me.username ?? shortAddress(me.address)) : "Sign in";
  accountKey.setAttribute("aria-label", me.address ? `Signed in as ${me.username ?? me.address}` : "Sign in with Nano");
  menuAddress.textContent = me.address ?? "";
  if (!me.address) showMenu(false);
}

/** The account menu is a sheet while it shows: a controller moves in it, B closes it, and the game waits. */
let menuDone: (() => void) | null = null;
function showMenu(open: boolean) {
  menu.hidden = !open;
  const done = menuDone;
  menuDone = open ? sheetOpened({ root: menu, back: closeMenu }) : null;
  if (!open) done?.();
}
/** Escape, or B on a controller: the focus goes back to the key that opened the menu. */
function closeMenu() {
  showMenu(false);
  accountKey.focus();
}

// The player's sign-in: the kit's sheet, with Berry Wallet and Nautilus. No passkey for now.
const signinSheet = mountPlayerSignin(root, {
  name: GAME.name,
  passkey: false,
  qr: (text) => el("div", { class: "shop-qr" }, qrSvg(text, "QR code to sign in with your wallet")),
  personCheck: (box) => personCheck(config.turnstileSiteKey, box),
});

/** Opens the sign-in sheet. True when a player is signed in after it (the page has read them again). */
async function signIn(): Promise<boolean> {
  const player = await signinSheet.open();
  if (!player) return false;
  me = await get<Me>("/api/me").catch(() => ({ address: player.address, owned: [], admin: false, via: player.via }));
  renderAccount();
  showInGame();
  return Boolean(me.address);
}

shopKey.addEventListener("click", () => {
  showMenu(false);
  shop.open();
});
accountKey.addEventListener("click", () => {
  if (!me.address) return void signIn();
  showMenu(menu.hidden);
});
signOutKey.addEventListener("click", async () => {
  await post("/api/signout").catch(() => null);
  me = { address: null, owned: [], admin: false };
  renderAccount();
  shop.refresh();
  showInGame();
});
// Before the sheets hear it: an Escape that closes the sign-in must not close the keys under it too.
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Escape") return;
    if (!menu.hidden) closeMenu();
    else if (sheetsOpen() === 1) closeBar();
  },
  true,
);

// ---- what the game says back ----

onWorn(() => {});
onBody(() => {});
onRound((round) => {
  // A round ended while a payment may have come in: read the player again, so a look found by the scan shows next round.
  void refreshMe();
  if (round.result === 1) body?.wave();
});

// The game is on the page: build the body, when the game shows the kit's character (GAME.character). three.js and the
// kit's character load now, not with the first screen; a game with its own character never loads them.
whenGameIsThere(() => {
  if (GAME.character !== "nanoterra") return;
  void import("./body")
    .then(({ startBody }) => {
      // The kit's first body first (the game shows a body at once); showBody then gives it the player's own.
      body = startBody({ record: null, shirt: FREE_LOOK.change.body ?? null });
      if (body) bodyShows = JSON.stringify([null, FREE_LOOK.change.body ?? null]);
      showBody();
    })
    .catch(() => {
      // The game keeps its own grey-box body.
    });
});

// ---- start ----

renderAccount();
showInGame();
(async () => {
  try {
    [config, me] = await Promise.all([get<Config>("/api/config"), get<Me>("/api/me")]);
  } catch {
    // The game still plays without the server; buying waits until it answers.
  }
  testFlag.hidden = !config.testMode;
  if (config.testMode) demoRecord = recordFromAddress();
  renderAccount();
  shop.refresh();
  showInGame();
})();
