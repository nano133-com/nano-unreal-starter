// The player's body: the nano133 kit's character, built in this page and drawn by the game.
//
// The code is the kit's (`startBody` of @nano133/nanoterra/unreal/body): it builds the shapes with the kit's own
// three.js code, sends them to the game once and a pose each frame, and the engine only draws them. This file holds
// what is this game's own: the two numbers that fit the game's hats to the kit's head.
//
// main.ts loads this file after the game is on the page, so three.js (about 150 kB) never slows the first screen.

import { startBody as startKitBody, type Body, type BodyLook } from "@nano133/nanoterra/unreal/body";

export type { Body, BodyLook };

/** The game's hats are made for a head 68 cm wide; the kit's head socket is the middle of a head 84 cm wide. */
export const HAT_SCALE = 0.42 / 0.34;
/** From the middle of the head up to where a hat's base sits, in the socket's own metres. */
export const HAT_LIFT = 0.3;

/**
 * Starts the body. Null when this game build has no room for one (an older build): the game keeps its own body.
 * `window.nanoPage` must be there (the 'nano-page' event).
 */
export const startBody = (first: BodyLook): Body | null => startKitBody(first, { head: { scale: HAT_SCALE, lift: HAT_LIFT } });
