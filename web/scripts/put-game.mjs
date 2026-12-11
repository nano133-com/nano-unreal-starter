// Puts an Unreal Engine web build into the game's bucket.
//
//   npm run game                                  # ../Packaged/Wasm, as the build "dev", into the bucket ON THIS COMPUTER
//   npm run game -- --from <folder> --build b2    # another folder, another build name
//   npm run game -- --remote --build b2           # into the bucket on Cloudflare (it asks nothing: run it only when you mean it)
//
// The folder is the "Wasm" folder that the engine's packaging step archives (index.html at its top). Every file goes in
// as it is, the .br copies too: the Worker picks between a file and its .br copy (src/worker/game.ts).
// It calls wrangler for each file, so the files land exactly where `npm run dev` (or the live Worker) reads them.

import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const BUCKET = "nano-unreal-starter-game";
const has = (name) => process.argv.includes(name);
const arg = (name, fallback) => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};
const from = arg("--from", "../Packaged/Wasm");
const build = arg("--build", "dev");
const where = has("--remote") ? "--remote" : "--local";
if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(build)) throw new Error("--build is letters, digits, '.', '-' and '_' only");

async function* files(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (entry.isFile() && entry.name !== ".DS_Store") yield path;
  }
}

await stat(join(from, "index.html")).catch(() => {
  throw new Error(`${from} has no index.html: give the packaged "Wasm" folder with --from`);
});

const wrangler = (...args) => run(process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], { maxBuffer: 16 * 1024 * 1024 });

// The keys of the last put of this build, so a file that the new build no longer has does not stay in the bucket.
const listFile = `.wrangler/put-game-${where.slice(2)}-${build}.json`;
const before = JSON.parse(await readFile(listFile, "utf8").catch(() => "[]"));

const keys = [];
let bytes = 0;
const started = Date.now();
for await (const path of files(from)) {
  const key = `${build}/${relative(from, path).split(sep).join("/")}`;
  await wrangler("r2", "object", "put", `${BUCKET}/${key}`, "--file", path, where);
  keys.push(key);
  bytes += (await stat(path)).size;
}
let removed = 0;
for (const key of before) {
  if (keys.includes(key)) continue;
  await wrangler("r2", "object", "delete", `${BUCKET}/${key}`, where).catch(() => null);
  removed += 1;
}
await mkdir(".wrangler", { recursive: true });
await writeFile(listFile, JSON.stringify(keys));
console.log(`build "${build}" (${where.slice(2)}): ${keys.length} files, ${(bytes / 1e6).toFixed(1)} MB, ${removed} old files removed, ${((Date.now() - started) / 1000).toFixed(0)} s`);
