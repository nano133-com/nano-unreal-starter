// The game's own lines. The bridge itself is the nano133 kit's (@nano133/nanoterra/engine; the game's half: the Nano Page
// plugin, Plugins/NanoPage, NanoPage.h): one line each way, never a command.
//
// This file reads the one line that only this game tells the page: "round result=1 seconds=12.5 crates=0". A line is a
// fact that already happened in the game, for the page to show. Never give a sale, a prize or a score on a line alone: a
// player can make any event in the browser's console.

import { onGame, readWhole } from "@nano133/nanoterra/engine";

/** "round": 1 won, 2 fell in, 3 tipped. */
export type Round = { result: number; seconds: number; crates: number };

/** Calls `heard` at the end of each round. A round's result is for the screen only: never give a prize or a sale on it. */
export function onRound(heard: (round: Round) => void): void {
  onGame("round", (w) => ({ result: readWhole(w.result), seconds: Number(w.seconds) || 0, crates: readWhole(w.crates) }), heard);
}
