// The player's body: the nano133 kit's character, built in this page and drawn by the game.
//
// It is the body that a player has on Nanoterra (a `record`: the kit's whole character as small whole numbers on closed
// lists). A visitor with no record gets the kit's first body. The kit's own code builds the shapes and moves the bones
// here, exactly as in a three.js game; the engine only draws them (src/shared/body-bytes.ts says how they cross over).
//
// main.ts loads this file after the game is on the page, so three.js (about 150 kB) never slows the first screen.

import * as THREE from "three";
import { createCharacter, DEFAULT_RECORD, HEIGHT, recordProblem, type Character, type LookRecord } from "@nano133/nanoterra/character";
import { bodyBytes, MATRIX_FLOATS, writePose } from "../shared/body-bytes";

/** What the game puts on the page for a body (the Nano Page plugin, NanoPage.cpp). */
type NanoBodyPage = {
  body(bytes: Uint8Array): boolean;
  pose(floats: Float32Array): boolean;
  /** Metres a second over the ground, 1 in the air, metres a second up: for a body of the kit's own size. */
  motion(): Float32Array;
  bodyLimit: number;
  poseLimit: number;
};
const page = () => (window as unknown as { nanoPage?: Partial<NanoBodyPage> }).nanoPage;

/** The kit's ink colour (its toon.ts, INK), linear. */
const INK = new THREE.Color("#1d1530");
/** The ink line's width in CSS pixels (the kit's toon.ts, INK_WIDTH). */
const INK_WIDTH = 2.6;
/**
 * The engine's pixels in one CSS pixel. The engine chooses its own canvas size (on this build it is the CSS size, not
 * the screen's), so the width that the game gets is counted in the canvas's own pixels.
 */
function canvasScale(): number {
  const canvas = document.querySelector("canvas");
  const wide = canvas?.clientWidth ?? 0;
  return canvas && wide > 0 ? Math.min(Math.max(canvas.width / wide, 0.5), 4) : 1;
}

/** The game's hats are made for a head 68 cm wide; the kit's head socket is the middle of a head 84 cm wide. */
const HAT_SCALE = 0.42 / 0.34;
/** From the middle of the head up to where a hat's base sits, in the socket's own metres. */
const HAT_LIFT = 0.3;

export type BodyLook = {
  /** The player's Nanoterra character, or none: the kit's first body. */
  record: LookRecord | null;
  /** The shirt's colour, "#rrggbb": the worn look's body colour. */
  shirt: string | null;
};

export type Body = {
  /** Shows another body or another colour. A record that is not whole changes nothing and answers false. */
  set(look: BodyLook): boolean;
  /** Waves the left arm (the kit's wave). */
  wave(): void;
  /** Takes the body away: the game shows its own grey-box body again. */
  stop(): void;
};

/**
 * Starts the body. Null when this game build has no room for one (an older build): the game keeps its own body.
 * `window.nanoPage` must be there (the 'nano-page' event).
 */
export function startBody(first: BodyLook): Body | null {
  const game = page();
  if (!game?.body || !game.pose || !game.motion || !game.poseLimit) return null;
  const send = game as NanoBodyPage;

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let character: Character | null = null;
  let look: BodyLook = { record: null, shirt: null };
  let stopped = false;
  let last = performance.now();
  const pose = new Float32Array(send.poseLimit);
  const scratch = new THREE.Matrix4();
  const hat = new THREE.Matrix4();
  const lift = new THREE.Matrix4().makeTranslation(0, HAT_LIFT, 0);

  const meshes = (c: Character) => {
    let toon: THREE.SkinnedMesh | null = null;
    let ink: THREE.SkinnedMesh | null = null;
    c.object.traverse((o) => {
      if (o.name === "character-toon") toon = o as THREE.SkinnedMesh;
      if (o.name === "character-ink") ink = o as THREE.SkinnedMesh;
    });
    return { toon: toon as THREE.SkinnedMesh | null, ink: ink as THREE.SkinnedMesh | null };
  };

  /** Sends the shapes. The game answers with a "body" line (bridge.ts, onBody). */
  function sendShapes(): boolean {
    if (!character) return false;
    const { toon, ink } = meshes(character);
    if (!toon) return false;
    character.object.updateMatrixWorld(true);
    try {
      const bytes = bodyBytes(
        { toon, ink },
        { unitHeight: HEIGHT, inkPixels: INK_WIDTH * canvasScale(), ink: [INK.r, INK.g, INK.b], skipBones: ["shadow"] },
      );
      return bytes.length <= send.bodyLimit && send.body(bytes);
    } catch {
      return false;
    }
  }

  function set(next: BodyLook): boolean {
    if (stopped) return false;
    if (next.record && recordProblem(next.record)) return false;
    const colors = next.shirt ? { shirt: next.shirt } : null;
    try {
      if (!character) character = createCharacter({ ...(next.record ? { record: next.record } : {}), ...(colors ? { colors } : {}), quality: "high" });
      else {
        // The kit builds new shapes for another base, hair or clothes, and only paints for a colour. The game needs the
        // shapes again in both cases: the colours are in them.
        if (JSON.stringify(next.record) !== JSON.stringify(look.record)) character.setLook(next.record ?? DEFAULT_RECORD);
        character.setColors(colors);
      }
    } catch {
      return false;
    }
    look = next;
    return sendShapes();
  }

  function frame(now: number) {
    if (stopped) return;
    requestAnimationFrame(frame);
    if (!character) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const motion = send.motion();
    character.reducedMotion = Boolean(reduce?.matches);
    character.update(dt, { speed: motion[0] ?? 0, airborne: (motion[1] ?? 0) > 0.5, verticalSpeed: motion[2] ?? 0 });
    character.object.updateMatrixWorld(true);
    const { toon } = meshes(character);
    if (!toon) return;
    // The hat's frame: the kit's head socket, lifted to the top of the head.
    hat.multiplyMatrices(character.socket("head").matrixWorld, lift);
    const count = toon.skeleton.bones.length + 1;
    if (1 + count * MATRIX_FLOATS > pose.length) return;
    writePose(pose, toon.skeleton, [{ matrix: hat.elements, scale: HAT_SCALE }], scratch);
    send.pose(pose.subarray(0, 1 + count * MATRIX_FLOATS));
  }

  const ok = set(first);
  if (!ok && !character) return null;
  requestAnimationFrame(frame);

  return {
    set,
    wave: () => character?.wave(),
    stop: () => {
      stopped = true;
      send.body(new Uint8Array(0));
      character?.dispose();
      character = null;
    },
  };
}
