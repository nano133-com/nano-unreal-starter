// What the Unreal Engine page needs from this Worker: the two isolation headers, a policy that lets the engine run and
// nothing more, the right answer for each kind of file read, and a line of state that the game's C++ can read. And the
// admin's page (/admin): the Worker's own answer, with a policy of its own that allows none of what the engine needs.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readLine } from "@nano133/nanoterra/unreal";
import { OUTFITS, stateLine } from "../src/shared/looks";
import { GAME } from "../src/shared/game";
import { adminContentSecurityPolicy, contentSecurityPolicy, ENGINE_STYLE_HASH, headersFile, securityHeaders } from "../src/shared/security";
import { ADMIN_HTML } from "../src/worker/admin-page";
import type { Env } from "../src/worker/env";
import { gamePath, serveGame, takesBrotli } from "../src/worker/game";
import worker from "../src/worker/index";

const rules = (policy: string) => new Map(policy.split("; ").map((r) => [r.split(" ")[0]!, r.split(" ").slice(1)]));

describe("the headers", () => {
  it("make the page cross-origin isolated (the engine's threads need it)", () => {
    const h = securityHeaders("n");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(h["Cross-Origin-Embedder-Policy"]).toBe("require-corp");
    expect(headersFile()).toContain("  Cross-Origin-Embedder-Policy: require-corp\n");
  });

  it("allow what the engine's page does, and nothing more", () => {
    const p = rules(contentSecurityPolicy("abc"));
    expect(p.get("default-src")).toEqual(["'none'"]);
    // The page's own inline blocks by nonce, the game's script from a blob, WebAssembly; never 'unsafe-inline' or 'unsafe-eval'.
    expect(p.get("script-src")).toEqual(["'self'", "'nonce-abc'", "blob:", "'wasm-unsafe-eval'", "https://challenges.cloudflare.com"]);
    expect(p.get("style-src")).toEqual(["'self'", "'nonce-abc'", `'${ENGINE_STYLE_HASH}'`]);
    expect(p.get("worker-src")).toEqual(["'self'", "blob:"]);
    expect(p.get("connect-src")).toEqual(["'self'"]);
    expect(p.get("frame-ancestors")).toEqual(["'none'"]);
    expect(contentSecurityPolicy("abc")).not.toMatch(/unsafe-inline|'unsafe-eval'/);
  });

  it("name the engine's one inline style rule by its real hash", () => {
    const rule = "canvas.ue-lock-refused{cursor:default !important}";
    expect(ENGINE_STYLE_HASH).toBe(`sha256-${createHash("sha256").update(rule).digest("base64")}`);
  });

  it("give the shop's own files (no nonce) a policy with no inline script at all", () => {
    expect(rules(contentSecurityPolicy(null)).get("script-src")).toEqual(["'self'", "blob:", "'wasm-unsafe-eval'", "https://challenges.cloudflare.com"]);
  });
});

describe("a game file's address", () => {
  it("is the path in the build, with the engine's double slash made one", () => {
    expect(gamePath("/")).toBe("index.html");
    expect(gamePath("/index.html")).toBe("index.html");
    expect(gamePath("/NanoStarter/Content/Paks//global.utoc")).toBe("NanoStarter/Content/Paks/global.utoc");
  });

  it("is never a .br copy, the _headers note, a folder, or a path that climbs", () => {
    for (const p of ["/index.html.br", "/_headers", "/NanoStarter/", "/../secret", "/a/..%2f..%2fb", "/%E0%A4%A"]) expect(gamePath(p), p).toBeNull();
  });
});

describe("Brotli", () => {
  const req = (encoding: string | null, cf?: string) => Object.assign(new Request("http://game.test/x", { headers: encoding === null ? {} : { "Accept-Encoding": encoding } }), cf ? { cf: { clientAcceptEncoding: cf } } : {});
  it("goes only to a browser that takes it", () => {
    expect(takesBrotli(req("gzip, deflate, br, zstd"))).toBe(true);
    expect(takesBrotli(req("gzip"))).toBe(false);
    expect(takesBrotli(req("br;q=0"))).toBe(false);
    expect(takesBrotli(req(null))).toBe(false);
  });
  it("follows the browser's own header where Cloudflare changed the request's", () => {
    expect(takesBrotli(req("gzip", "gzip, br"))).toBe(true);
    expect(takesBrotli(req("gzip, br", "gzip"))).toBe(false);
  });
});

/** A bucket of three objects in memory, with the parts of R2's answers that the Worker reads. */
function bucket(files: Record<string, string>): R2Bucket {
  const object = (key: string, range?: { offset: number; length: number }) => {
    const all = new TextEncoder().encode(files[key]!);
    const bytes = range ? all.slice(range.offset, range.offset + range.length) : all;
    return { key, size: all.length, httpEtag: `"${key.length}-${all.length}"`, body: new Blob([bytes]).stream(), ...(range ? { range } : {}) };
  };
  return {
    async head(key: string) {
      return key in files ? object(key) : null;
    },
    async get(key: string, options: { range?: Headers } = {}) {
      if (!(key in files)) return null;
      const m = /^bytes=(\d+)-(\d+)$/.exec(options.range?.get("Range") ?? "");
      return m ? object(key, { offset: Number(m[1]), length: Number(m[2]) - Number(m[1]) + 1 }) : object(key);
    },
  } as unknown as R2Bucket;
}

describe("a game file's answer", () => {
  const env = { GAME_BUILD: "b1", GAME: bucket({ "b1/game.wasm": "RAW-WASM-BYTES", "b1/game.wasm.br": "BR", "b1/data.ucas": "0123456789", "other/secret.js": "no" }) } as unknown as Env;
  const get = (path: string, headers: Record<string, string> = {}, method = "GET") => serveGame(new Request(`http://game.test${path}`, { method, headers }), env);

  it("has the isolation headers, the file's type, and no-cache", async () => {
    const r = await get("/game.wasm");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/wasm");
    expect(r.headers.get("Cross-Origin-Embedder-Policy")).toBe("require-corp");
    expect(r.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(r.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(r.headers.get("Cache-Control")).toBe("no-cache, no-transform");
    expect(await r.text()).toBe("RAW-WASM-BYTES");
  });

  it("is the .br copy for a whole file, when the browser takes Brotli", async () => {
    const r = await get("/game.wasm", { "Accept-Encoding": "gzip, br" });
    expect(r.headers.get("Content-Encoding")).toBe("br");
    expect(r.headers.get("Vary")).toBe("Accept-Encoding");
    expect(await r.text()).toBe("BR");
  });

  it("is 206 and the raw bytes for a range, never a packed body", async () => {
    const r = await get("/data.ucas", { Range: "bytes=2-5", "Accept-Encoding": "gzip, br" });
    expect(r.status).toBe(206);
    expect(r.headers.get("Content-Range")).toBe("bytes 2-5/10");
    expect(r.headers.get("Content-Encoding")).toBeNull();
    expect(await r.text()).toBe("2345");
  });

  it("is the unpacked file's size for a HEAD (the engine asks a container's size this way)", async () => {
    const r = await get("/data.ucas", {}, "HEAD");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Length")).toBe("10");
  });

  it("is 404 outside the live build, and 405 for anything but a read", async () => {
    expect((await get("/nope.js")).status).toBe(404);
    expect((await get("/../other/secret.js")).status).toBe(404);
    expect((await get("/game.wasm.br")).status).toBe(404);
    expect((await get("/game.wasm", {}, "POST")).status).toBe(405);
  });
});

// The game's own C++, whatever its files are named: every .cpp and .h file under ../Source, as one text. The tests
// below name no file of the game, so they hold for a game that copied this folder.
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sourceFiles(`${dir}/${e.name}`) : /\.(cpp|h)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const gameCpp = () => sourceFiles("../Source").map((f) => readFileSync(f, "utf8")).join("\n");
const pluginCpp = () => sourceFiles("../Plugins/NanoPage/Source").map((f) => readFileSync(f, "utf8")).join("\n");

describe("the line of state for the game", () => {
  // The game's reader (the starter's: Source/NanoStarter/RaftLook.cpp) takes these words, and the plugin's buffer holds 255 characters.
  const line = /^body=[0-9a-f]{6} hat=(none|cap|beanie|crown|tophat)( hatcolor=[0-9a-f]{6})? sheet=[01]$/;
  it("is one short ASCII line for every look of looks.json", () => {
    for (const look of OUTFITS)
      for (const open of [true, false]) {
        const text = stateLine(look, open);
        expect(text, look.id).toMatch(line);
        expect(text.length).toBeLessThan(255);
      }
  });
  it("says a look as a colour, a hat word and its colour, in lower case with no '#'", () => {
    expect(stateLine({ id: "a", name: "A", priceUsd: 0, change: { body: "#4AA8FF" } }, false)).toBe("body=4aa8ff hat=none sheet=0");
    expect(stateLine({ id: "b", name: "B", priceUsd: 1, change: { body: "#3ddc97", hat: "cap", hatColor: "#1C6E4F" } }, true)).toBe("body=3ddc97 hat=cap hatcolor=1c6e4f sheet=1");
  });
  it("names only the words that the game's C++ reads", () => {
    const cpp = gameCpp();
    for (const word of ['TEXT("body")', 'TEXT("hat")', 'TEXT("hatcolor")', 'TEXT("sheet")', '"cap"', '"beanie"', '"crown"', '"tophat"']) expect(cpp, word).toContain(word);
  });
});

describe("the lines that the game tells the page", () => {
  it("are read as a name and words", () => {
    expect(readLine("round result=1 seconds=12.50 crates=0")).toEqual({ name: "round", words: { result: "1", seconds: "12.50", crates: "0" } });
    expect(readLine("  worn body=none hat=cap  hatcolor=1c6e4f sheet=1 ")).toEqual({ name: "worn", words: { body: "none", hat: "cap", hatcolor: "1c6e4f", sheet: "1" } });
    expect(readLine("")).toEqual({ name: "", words: {} });
    // A word with no "=" or no key is left out.
    expect(readLine("body ok =1 =2 x")).toEqual({ name: "body", words: {} });
  });
  it("have the names and the words that the game's C++ writes (the page's readers read exactly these)", () => {
    const game = gameCpp();
    const body = readFileSync("../Plugins/NanoPage/Source/NanoPage/Private/NanoBodyComponent.cpp", "utf8");
    // The game says back the look that it shows, in the words of the page's own line.
    expect(game).toContain('"worn body=%s hat=%s hatcolor=%s sheet=%d"');
    expect(body).toContain('"body ok=1 toon=%d ink=%d bones=%d"');
    expect(body).toContain('"body ok=0 toon=0 ink=0 bones=0"');
    // Every line in the C++: TEXT("name key=... key=..."). The name, then the keys that the C++ writes.
    const told = new Map<string, Set<string>>();
    for (const m of `${game}\n${pluginCpp()}`.matchAll(/TEXT\("([a-z]+)((?: [a-z]+=[^" ]+)+)"\)/g)) {
      const keys = told.get(m[1]!) ?? new Set<string>();
      for (const word of m[2]!.trim().split(" ")) keys.add(word.split("=")[0]!);
      told.set(m[1]!, keys);
    }
    // Every reader: onGame("name", (w) => ... w.key ...), each on one line. The kit's bridge reads the plugin's lines and
    // the look said back (its source is in the package); bridge.ts reads this game's own.
    const read = new Map<string, string[]>();
    const readers = ["node_modules/@nano133/nanoterra/src/unreal/index.ts", "src/client/bridge.ts"].map((file) => readFileSync(file, "utf8")).join("\n");
    for (const line of readers.split("\n")) {
      const name = /^\s*(?:return )?onGame\("([a-z]+)"/.exec(line)?.[1];
      if (name) read.set(name, [...line.matchAll(/\bw\.([a-z]+)/g)].map((m) => m[1]!));
    }
    // The page reads the lines that the C++ tells, and no other; and each word that it reads, the C++ writes.
    expect([...read.keys()].sort()).toEqual([...told.keys()].sort());
    expect(read.has("worn") && read.has("body")).toBe(true);
    for (const [name, keys] of read) for (const key of keys) expect([...told.get(name)!], `${name}: w.${key}`).toContain(key);
    expect(read.get("worn")).toEqual(["body", "hat", "hatcolor", "sheet"]);
    expect(read.get("body")).toEqual(["ok", "toon", "ink", "bones"]);
  });
  it("go through the page's names that the plugin puts on the window", () => {
    const cpp = readFileSync("../Plugins/NanoPage/Source/NanoPage/Private/NanoPage.cpp", "utf8");
    for (const name of ["window.nanoPage.set", "window.nanoPage.body", "window.nanoPage.pose", "window.nanoPage.motion", "'nano-game'", "'nano-page'"]) expect(cpp, name).toContain(name);
  });
});

describe("the admin's page", () => {
  /** An empty bucket that counts its reads. The admin's page must never come from it. */
  const reads: string[] = [];
  const bucket = { head: async (key: string) => (reads.push(key), null), get: async (key: string) => (reads.push(key), null) } as unknown as R2Bucket;
  const env = { DB: undefined as unknown as D1Database, GAME: bucket, GAME_BUILD: "b1" } satisfies Env;
  const ask = (path: string, method = "GET") => worker.fetch(new Request(`http://game.test${path}`, { method }), env);

  it("is the Worker's own answer at /admin: a page with no data, that loads the admin's two files", async () => {
    reads.length = 0;
    const r = await ask("/admin");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(r.headers.get("Cache-Control")).toBe("no-cache");
    const html = await r.text();
    expect(html).toBe(ADMIN_HTML);
    expect(html).toContain('<link rel="stylesheet" href="/admin/admin.css" />');
    expect(html).toContain('<script type="module" src="/admin/admin.js"></script>');
    expect(html).toContain('<div id="admin-panel"></div>');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    // The game's name is text, never markup: an apostrophe in it is written as a code.
    expect(html).toContain(`<title>Admin · ${GAME.name.replace(/'/g, "&#39;")}</title>`);
    // No inline script, no inline style and no address: the page's policy allows no inline block, and the page holds no data.
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)|<style|\sstyle=|\son[a-z]+=|nano_/);
    expect(reads).toEqual([]);
  });

  it("names the two files as the admin's build writes them", () => {
    const build = readFileSync("vite.admin.config.ts", "utf8");
    expect(build).toContain('input: { admin: "src/client/admin.ts" }');
    expect(build).toContain('entryFileNames: "admin/[name].js"');
    expect(build).toContain('"admin/admin.css"');
    expect(readFileSync("package.json", "utf8")).toContain('"build": "vite build && vite build --config vite.admin.config.ts"');
  });

  it("has a policy of its own: this site's files only, and nothing that the engine's page needs", async () => {
    const r = await ask("/admin");
    const policy = r.headers.get("Content-Security-Policy")!;
    expect(policy).toBe(adminContentSecurityPolicy());
    const p = rules(policy);
    expect(p.get("default-src")).toEqual(["'none'"]);
    expect(p.get("script-src")).toEqual(["'self'", "https://challenges.cloudflare.com"]);
    expect(p.get("style-src")).toEqual(["'self'"]);
    expect(p.get("img-src")).toEqual(["'self'"]);
    expect(p.get("connect-src")).toEqual(["'self'"]);
    expect(p.get("frame-src")).toEqual(["https://challenges.cloudflare.com"]);
    expect(p.get("base-uri")).toEqual(["'none'"]);
    expect(p.get("form-action")).toEqual(["'self'"]);
    expect(p.get("frame-ancestors")).toEqual(["'none'"]);
    expect(p.has("worker-src")).toBe(false);
    expect(policy).not.toMatch(/unsafe|nonce-|blob:|data:|sha256-/);
  });

  it("has the other security headers of every answer of the Worker", async () => {
    const r = await ask("/admin");
    for (const [name, value] of Object.entries(securityHeaders())) if (name !== "Content-Security-Policy") expect(r.headers.get(name), name).toBe(value);
    expect(r.headers.get("X-Frame-Options")).toBe("DENY");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(r.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
  });

  it("answers a HEAD with no body, and refuses anything but a read", async () => {
    const head = await ask("/admin", "HEAD");
    expect(head.status).toBe(200);
    expect(head.headers.get("Content-Security-Policy")).toBe(adminContentSecurityPolicy());
    expect(await head.text()).toBe("");
    const post = await ask("/admin", "POST");
    expect(post.status).toBe(405);
    expect(post.headers.get("Allow")).toBe("GET, HEAD");
  });

  it("has one address: another spelling is a file that the game does not have", async () => {
    for (const path of ["/admin/", "/admin.html", "/Admin", "/admin/index.html"]) expect((await ask(path)).status, path).toBe(404);
  });

  it("leaves the engine's policy as it was: the two policies are two lists, and the engine's still holds what the engine needs", () => {
    const engine = rules(contentSecurityPolicy("abc"));
    const admin = rules(adminContentSecurityPolicy());
    expect(engine.get("script-src")).toEqual(["'self'", "'nonce-abc'", "blob:", "'wasm-unsafe-eval'", "https://challenges.cloudflare.com"]);
    expect(engine.get("worker-src")).toEqual(["'self'", "blob:"]);
    expect(admin.get("script-src")).not.toEqual(engine.get("script-src"));
    // The _headers file (the shop's and the admin's static files) carries the engine's list with no nonce, as before.
    expect(headersFile()).toContain(`  Content-Security-Policy: ${contentSecurityPolicy(null)}\n`);
    expect(headersFile()).not.toContain(adminContentSecurityPolicy());
  });

  it("gives the admin's two files the shop's rule in the _headers file: ask each time, and keep a chunk for a year", () => {
    expect(headersFile()).toContain("/admin/*\n  Cache-Control: no-cache\n");
    expect(headersFile()).toContain("/admin/chunks/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n");
  });
});
