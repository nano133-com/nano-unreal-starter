// The body that crosses from the page to the game: the nano133 kit's character as bytes, and its pose as matrices
// (the kit's @nano133/nanoterra/unreal/body; the game's reader is the Nano Page plugin's NanoSkin.cpp). The kit runs here as it runs in
// the page. The proof of the pose is three.js itself: a vertex moved by the kit's matrices is where three.js puts it.

import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createCharacter, diceRecord, HEIGHT, type Character } from "@nano133/nanoterra/character";
import { describe, expect, it } from "vitest";
import { STATE_LIMIT, TOLD_LIMIT } from "@nano133/nanoterra/unreal";
import { BODY_MAGIC, bodyBytes, corners, HEADER_FIELDS, TOON_FLIP, MATRIX_FLOATS, MAX_BONES, MAX_VERTICES, writeMatrix, writePose } from "@nano133/nanoterra/unreal/body";

const OPTIONS = { unitHeight: HEIGHT, inkPixels: 2.6, ink: [0.012, 0.008, 0.03] as const, skipBones: ["shadow"] };
const pad4 = (n: number) => (n + 3) & ~3;

function meshes(c: Character) {
  const found: Record<string, THREE.SkinnedMesh> = {};
  c.object.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) found[o.name] = o as THREE.SkinnedMesh;
  });
  return { toon: found["character-toon"]!, ink: found["character-ink"] ?? null };
}

/** Reads the bytes as NanoSkin.h says. */
function read(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const head = { magic: view.getUint32(0, true), size: view.getUint32(4, true), bones: view.getUint32(8, true), toon: view.getUint32(12, true), ink: view.getUint32(16, true), unitHeight: view.getFloat32(20, true), inkPixels: view.getFloat32(24, true) };
  let at = HEADER_FIELDS * 4;
  const floats = (n: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = view.getFloat32(at + i * 4, true);
    at += n * 4;
    return out;
  };
  const raw = (n: number) => {
    const out = bytes.slice(at, at + n);
    at = pad4(at + n);
    return out;
  };
  const toon = { place: floats(head.toon * 3), normal: floats(head.toon * 3), color: raw(head.toon * 4), bone: raw(head.toon * 2), weight: raw(head.toon) };
  const ink = { place: floats(head.ink * 3), normal: floats(head.ink * 3), bone: raw(head.ink * 2), weight: raw(head.ink) };
  return { head, toon, ink, end: at };
}

/** A vertex in a pose, as the game works it out (NanoSkin.cpp, Pose). */
function posed(part: { place: Float32Array; bone: Uint8Array; weight: Uint8Array }, v: number, pose: Float32Array) {
  const p = [part.place[v * 3]!, part.place[v * 3 + 1]!, part.place[v * 3 + 2]!];
  const first = part.weight[v]! / 255;
  const out = [0, 0, 0];
  for (const [bone, share] of [[part.bone[v * 2]!, first], [part.bone[v * 2 + 1]!, 1 - first]] as const) {
    const m = 1 + bone * MATRIX_FLOATS;
    for (let row = 0; row < 3; row++) out[row]! += share * (pose[m + row * 4]! * p[0]! + pose[m + row * 4 + 1]! * p[1]! + pose[m + row * 4 + 2]! * p[2]! + pose[m + row * 4 + 3]!);
  }
  return out;
}

describe("the body's bytes", () => {
  const c = createCharacter({ quality: "high" });
  const bytes = bodyBytes(meshes(c), OPTIONS);
  const body = read(bytes);

  it("are a header, the toon mesh and the ink hull, with nothing after them", () => {
    expect(body.head.magic).toBe(BODY_MAGIC);
    expect(body.head.size).toBe(bytes.length);
    expect(body.end).toBe(bytes.length);
    expect(body.head.bones).toBe(28);
    expect(body.head.toon % 3).toBe(0);
    expect(body.head.ink % 3).toBe(0);
    expect(body.head.toon).toBeGreaterThan(3000);
    expect(body.head.ink).toBeGreaterThan(3000);
    expect(body.head.unitHeight).toBeCloseTo(229, 3);
  });

  it("stay inside what the game takes", () => {
    expect(body.head.bones).toBeLessThanOrEqual(MAX_BONES);
    expect(body.head.toon).toBeLessThanOrEqual(MAX_VERTICES);
    expect(body.head.ink).toBeLessThanOrEqual(MAX_VERTICES);
    for (const part of [body.toon, body.ink]) for (const bone of part.bone) expect(bone).toBeLessThan(body.head.bones);
    expect(bytes.length).toBeLessThan(4 * 1024 * 1024);
  });

  it("stand in the engine's space: centimetres, Z up, feet at the ground, the kit's height", () => {
    let top = -Infinity;
    let low = Infinity;
    let wide = 0;
    for (let v = 0; v < body.head.toon; v++) {
      top = Math.max(top, body.toon.place[v * 3 + 2]!);
      low = Math.min(low, body.toon.place[v * 3 + 2]!);
      wide = Math.max(wide, Math.abs(body.toon.place[v * 3 + 1]!));
    }
    expect(top).toBeGreaterThan(224);
    expect(top).toBeLessThan(232);
    expect(low).toBeGreaterThan(-3);
    expect(low).toBeLessThan(3);
    // The arms hang at the sides (Y), about 0.6 m from the middle.
    expect(wide).toBeGreaterThan(45);
    expect(wide).toBeLessThan(80);
  });

  it("leave the kit's flat shadow disc out (the engine casts a real shadow)", () => {
    const shadow = meshes(c).toon.skeleton.bones.findIndex((b) => b.name === "shadow");
    expect(shadow).toBeGreaterThan(0);
    for (let v = 0; v < body.head.toon; v++) expect(body.toon.bone[v * 2]).not.toBe(shadow);
    expect(body.head.toon).toBeLessThan(meshes(c).toon.geometry.getAttribute("position").count);
  });

  it("keep every colour as sRGB bytes with 255 after them", () => {
    for (let v = 0; v < body.head.toon; v++) expect(body.toon.color[v * 4 + 3]).toBe(255);
    // The first body's shirt is a strong colour: not every vertex is grey.
    let coloured = 0;
    for (let v = 0; v < body.head.toon; v++) if (Math.abs(body.toon.color[v * 4]! - body.toon.color[v * 4 + 2]!) > 40) coloured++;
    expect(coloured).toBeGreaterThan(100);
  });

  it("refuse a body that the game would refuse", () => {
    const { toon } = meshes(c);
    const many = { ...toon, skeleton: { bones: Array.from({ length: MAX_BONES + 1 }, () => ({ name: "b" })) } } as unknown as THREE.SkinnedMesh;
    expect(() => bodyBytes({ toon: many, ink: null }, OPTIONS)).toThrow(RangeError);
  });
});

describe("a matrix for the engine", () => {
  it("keeps a place: one metre forward (three.js z) is 100 centimetres along X, and left (x) is -Y", () => {
    const out = new Float32Array(12);
    writeMatrix(out, 0, new THREE.Matrix4().makeTranslation(1, 2, 3).elements);
    // (n + 0: a minus zero is a zero here.)
    expect([...out].map((n) => n + 0)).toEqual([1, 0, 0, 300, 0, 1, 0, -100, 0, 0, 1, 200]);
  });

  it("keeps a turn: a turn to the character's left about 'up' is a turn about Z from X to -Y", () => {
    const out = new Float32Array(12);
    // three.js: +90 degrees about y takes forward (z) to left (x).
    writeMatrix(out, 0, new THREE.Matrix4().makeRotationY(Math.PI / 2).elements);
    // The engine: forward (1, 0, 0) goes to the left (0, -1, 0). The first column is where X goes.
    expect(out[0]).toBeCloseTo(0, 6);
    expect(out[4]).toBeCloseTo(-1, 6);
    expect(out[8]).toBeCloseTo(0, 6);
  });
});

describe("a pose", () => {
  // A character of every base, walking: the vertices that this file's numbers give are three.js's own.
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const records = [undefined, diceRecord(rand), diceRecord(rand), diceRecord(rand), diceRecord(rand)];

  it.each(records.map((r, i) => [i, r] as const))("moves each vertex to where three.js draws it (character %i)", (_, record) => {
    const c = createCharacter(record ? { record, quality: "high" } : { quality: "high" });
    for (let step = 0; step < 40; step++) c.update(1 / 60, { speed: 3.5 });
    c.wave();
    c.update(1 / 60, { speed: 3.5 });
    c.object.updateMatrixWorld(true);
    const { toon, ink } = meshes(c);
    const body = read(bodyBytes({ toon, ink }, OPTIONS));
    const pose = writePose(new Float32Array(1 + (toon.skeleton.bones.length + 1) * MATRIX_FLOATS), toon.skeleton, [{ matrix: c.socket("head").matrixWorld.elements }], new THREE.Matrix4());
    expect(pose[0]).toBe(toon.skeleton.bones.length + 1);

    // The game's vertex i is the kit's vertex order[i] (the shadow disc is out).
    const shadow = new Set([toon.skeleton.bones.findIndex((b) => b.name === "shadow")]);
    const order = corners(toon, TOON_FLIP, shadow);
    expect(order.length).toBe(body.head.toon);
    const at = new THREE.Vector3();
    let worst = 0;
    for (let v = 0; v < body.head.toon; v += 5) {
      const mine = posed(body.toon, v, pose);
      // three.js's own answer for that vertex, in the world, then in the engine's space.
      toon.getVertexPosition(order[v]!, at).applyMatrix4(toon.matrixWorld);
      worst = Math.max(worst, Math.hypot(at.z * 100 - mine[0]!, -at.x * 100 - mine[1]!, at.y * 100 - mine[2]!));
    }
    // A weight is one byte (1/255): a vertex between two bones is off by a fraction of a millimetre at most.
    expect(worst).toBeLessThan(0.2);
    c.dispose();
  });
});

describe("the two halves", () => {
  it("agree on the numbers of the format (NanoSkin.h and NanoSkin.cpp)", () => {
    const h = readFileSync("../Plugins/NanoPage/Source/NanoPage/Public/NanoSkin.h", "utf8");
    const cpp = readFileSync("../Plugins/NanoPage/Source/NanoPage/Private/NanoSkin.cpp", "utf8");
    expect(cpp).toContain(`0x${BODY_MAGIC.toString(16)}`);
    expect(cpp).toContain(`HeaderFields = ${HEADER_FIELDS}`);
    expect(h).toContain(`MaxBones = ${MAX_BONES}`);
    expect(h).toContain(`MaxVertices = ${MAX_VERTICES}`);
    expect(h).toContain(`MatrixFloats = ${MATRIX_FLOATS}`);
  });

  it("agree on the length of a line (NanoPage.cpp)", () => {
    const page = readFileSync("../Plugins/NanoPage/Source/NanoPage/Private/NanoPage.cpp", "utf8");
    // The buffer for the page's line holds one byte more: the zero at its end.
    expect(page).toContain(`StateSize = ${STATE_LIMIT + 1}`);
    expect(page).toContain(`MaxLine = ${TOLD_LIMIT}`);
  });
});
