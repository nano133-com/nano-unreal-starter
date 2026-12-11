// The page's half of the bridge to the game (the game's half: the Nano Page plugin, Plugins/NanoPage, NanoPage.h).
//
// One line each way, never a command.
//
// The page tells the game ONE line of state: the look that the player wears, and whether a sheet of the page is open.
// The newest line wins, a line sent twice changes nothing, and nothing in it can change a rule or a score. The game puts
// `window.nanoPage` on the page when it starts, which is seconds after this script runs, so the line waits here until
// then.
//
// The game tells the page lines too: a name, then words of key=value, as "round result=1 seconds=12.5 crates=0". Each
// one arrives as a 'nano-game' window event. A line is a fact that already happened in the game, for the page to show.
// Never give a sale, a prize or a score on a line alone: a player can make any event in the browser's console.

import { readLine } from "../shared/line";

type NanoPage = { set(state: string): void };
/** "worn": the look that the game shows now. Colours are six hex digits, or null for none; hat is its word, "none" for no hat. */
export type Worn = { body: string | null; hat: string; hatColor: string | null; sheet: boolean };
/** "body": the game shows the page's body (ok 1) with these counts, or its own body (ok 0). */
export type BodyShown = { ok: number; toon: number; ink: number; bones: number };
/** "round": 1 won, 2 fell in, 3 tipped. */
export type Round = { result: number; seconds: number; crates: number };

const page = () => (window as unknown as { nanoPage?: NanoPage }).nanoPage;

let line: string | null = null;

/** Tells the game the state. Safe before the game has started: the game gets the newest line when it does. */
export function tellGame(state: string): void {
  line = state;
  page()?.set(state);
}

// The game is there now: give it the line that waited.
window.addEventListener("nano-page", () => {
  if (line !== null) page()?.set(line);
});

/**
 * Calls `heard` for each line of the game with this name. The newest one is also on <html data-game-NAME>, as JSON of
 * what `read` made of it, for a test to read.
 */
export function onGame<T>(name: string, read: (words: Record<string, string>) => T, heard: (told: T) => void): void {
  window.addEventListener("nano-game", (e) => {
    const detail = (e as CustomEvent<unknown>).detail;
    if (typeof detail !== "string") return;
    const told = readLine(detail);
    if (told.name !== name) return;
    const value = read(told.words);
    document.documentElement.dataset[`game${name.charAt(0).toUpperCase()}${name.slice(1)}`] = JSON.stringify(value);
    heard(value);
  });
}

const whole = (text: string | undefined) => (text !== undefined && /^-?\d+$/.test(text) ? Number(text) : 0);
const colour = (text: string | undefined) => (text !== undefined && /^[0-9a-f]{6}$/.test(text) ? text : null);

/** Calls `heard` each time the game says what it shows. */
export function onWorn(heard: (worn: Worn) => void): void {
  onGame("worn", (w) => ({ body: colour(w.body), hat: w.hat ?? "none", hatColor: colour(w.hatcolor), sheet: w.sheet === "1" }), heard);
}

/** Calls `heard` at the end of each round. A round's result is for the screen only: never give a prize or a sale on it. */
export function onRound(heard: (round: Round) => void): void {
  onGame("round", (w) => ({ result: whole(w.result), seconds: Number(w.seconds) || 0, crates: whole(w.crates) }), heard);
}

/** Calls `heard` each time the game took or refused a body. */
export function onBody(heard: (body: BodyShown) => void): void {
  onGame("body", (w) => ({ ok: whole(w.ok), toon: whole(w.toon), ink: whole(w.ink), bones: whole(w.bones) }), heard);
}

/** Calls `ready` once the game has put `window.nanoPage` on the page (at once, when it is there already). */
export function whenGameIsThere(ready: () => void): void {
  if (page()) ready();
  else window.addEventListener("nano-page", () => ready(), { once: true });
}

/**
 * The engine holds the pointer while the player looks around (pointer lock). A sheet needs it back. `wanted` is the
 * engine page's own switch (its PageContract.md, "Page hooks a game may use"): false says that a menu is open, so a
 * click in the canvas does not take the pointer again.
 */
export function holdPointer(sheetOpen: boolean): void {
  const hook = (window as unknown as { Module?: { ueWebPage?: { wanted?: boolean } } }).Module?.ueWebPage;
  if (hook) hook.wanted = !sheetOpen;
  if (sheetOpen && document.pointerLockElement) document.exitPointerLock();
}
