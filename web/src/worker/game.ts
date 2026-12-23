// Serves the Unreal Engine web build from the bucket, and puts the shop into the engine's page.
//
// What a host of an Unreal Engine 5.9 web build must do is in the engine's own document (Engine/Platforms/Wasm/Docs/Deploy.md,
// "What the host must do"). This file follows that list:
//   - the page is cross-origin isolated (COOP and COEP), and every file says that an isolated page may load it (CORP);
//   - each file has its right Content-Type (a browser compiles .wasm while it downloads only with application/wasm);
//   - a Range request gets 206 and the raw bytes (the engine reads its containers in ranges), never a compressed body;
//   - a whole-file GET gets the .br copy that the packaging step wrote, when the browser takes Brotli (a third of the size);
//   - Cache-Control no-cache: the engine's service worker keeps each file by its hash, so every address must ask again.
//
// The engine's page is not changed on disk. The Worker adds two lines to it as it goes out (the shop's stylesheet and
// script) and a nonce on the page's own inline blocks, so the policy can stay strict. It also sets three
// things that the engine reads from its page (MAX_DPR, NO_FRAME_CAP, IOS_ARGS). A new shop needs no new engine build.

import { ISOLATION, securityHeaders } from "../shared/security";
import { gameBuild, type Env } from "./env";

const TYPES: Record<string, string> = {
  wasm: "application/wasm",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  webmanifest: "application/manifest+json",
  html: "text/html; charset=utf-8",
  css: "text/css",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  txt: "text/plain; charset=utf-8",
};

/** The path of a game file in the build, or null when the address is not one (an address the bucket must never answer). */
export function gamePath(pathname: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  // The engine's file reader asks for <folder>//<name>.
  path = path.replace(/\/{2,}/g, "/").replace(/^\//, "");
  if (path === "") return "index.html";
  if (path.includes("..") || path.includes("\\") || path.endsWith("/")) return null;
  // The .br copies are an encoding of their file, not files of their own; _headers is a note for another kind of host.
  if (path.endsWith(".br") || path === "_headers") return null;
  return path;
}

/** True when the browser takes Brotli. Cloudflare rewrites Accept-Encoding on the way in; `cf.clientAcceptEncoding` is the browser's own. */
export function takesBrotli(req: Request): boolean {
  const own = (req as Request & { cf?: { clientAcceptEncoding?: string } }).cf?.clientAcceptEncoding;
  const header = own ?? req.headers.get("Accept-Encoding") ?? "";
  if (header.length > 4096) return false;
  return header.split(",").some((item) => {
    const [coding, ...rest] = item.split(";");
    if (coding?.trim().toLowerCase() !== "br") return false;
    const q = rest.map((p) => p.trim().toLowerCase()).find((p) => p.startsWith("q="));
    return !q || Number(q.slice(2)) > 0;
  });
}

function fileHeaders(path: string): Headers {
  const h = new Headers();
  h.set("Content-Type", TYPES[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream");
  for (const [k, v] of Object.entries(ISOLATION)) h.set(k, v);
  h.set("Cross-Origin-Resource-Policy", "cross-origin");
  h.set("Cache-Control", "no-cache, no-transform");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Accept-Ranges", "bytes");
  return h;
}

const nonceText = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));

/** What the Worker adds to the engine's page: the shop's stylesheet and script. Their files are the build's (dist/client/shop). */
const SHOP_TAGS = '<link rel="stylesheet" href="/shop/shop.css"><script type="module" src="/shop/shop.js"></script>';

/**
 * The most device pixels in one CSS pixel that the engine draws (the engine page's setting "ue-max-dpr"). The engine's own
 * value is 1, and a dense screen then shows a soft picture. Two is the density of most laptops and phones; the page takes the
 * device's own when it is less. Two is up to four times the pixels of one: a game that is too heavy for that sets "1" here.
 */
const MAX_DPR = "2";

/**
 * The engine's frame cap, off. The page measures the screen's rate (window.ueDisplayHz) and the engine takes it as t.MaxFPS.
 * With the cap, the engine sleeps on its own timer: its frames start out of step with the screen's, some screen frames show the
 * same picture again, and the camera jumps. With no cap, the WebGPU executor paces the engine, at most one picture for each
 * screen frame. Measured in Don't Tip the Raft on a 60 Hz page: 53-54 pictures a second with the cap, 60 without. The cost is
 * about 60-80 ms more input delay on a device that is faster than its screen. A game that needs the shortest delay more than an
 * even camera takes this line out of the page (below). The page's own measure still runs; the engine reads 0.
 */
const NO_FRAME_CAP = "Object.defineProperty(window,'ueDisplayHz',{configurable:true,get:()=>0,set(){}});";

/**
 * The engine's arguments on an iPhone and an iPad (the engine page's setting "ue-args-ios"): draw inside
 * requestAnimationFrame. By default (gate 2) the engine's WebGPU work waits for a timer after the screen's update, and
 * Safari then loses some of the pictures: the view jitters in a camera turn. With gate 1 the work runs in the update itself.
 * Checked by eye in Don't Tip the Raft on an iPad Air 13 (M3, iPadOS 27.3.1): gate 2 jitters, gate 1 is smooth.
 */
const IOS_ARGS = "-WebGPUFrameGate=1";

/** The engine's page, with the shop in it and the security headers of a page. */
async function page(env: Env, key: string, method: string): Promise<Response> {
  const object = await env.GAME.get(key);
  if (!object) return notHere();
  const nonce = nonceText();
  const headers = new Headers({ "Content-Type": TYPES.html!, "Cache-Control": "no-cache" });
  for (const [k, v] of Object.entries(securityHeaders(nonce))) headers.set(k, v);
  const out = new HTMLRewriter()
    // The page's own inline blocks: a nonce on each, so the policy needs no 'unsafe-inline'. A script with a src is covered by 'self'.
    .on("script:not([src])", { element: (e) => void e.setAttribute("nonce", nonce) })
    .on("style", { element: (e) => void e.setAttribute("nonce", nonce) })
    .on('meta[name="ue-max-dpr"]', { element: (e) => void e.setAttribute("content", MAX_DPR) })
    .on('meta[name="ue-args-ios"]', { element: (e) => void e.setAttribute("content", `${e.getAttribute("content") ?? ""} ${IOS_ARGS}`.trim()) })
    // The frame cap's script runs before the page's own measure ends: that writes ueDisplayHz only after some screen frames.
    .on("head", { element: (e) => void e.append(`<script nonce="${nonce}">${NO_FRAME_CAP}</script>` + SHOP_TAGS, { html: true }) })
    .transform(new Response(object.body, { headers }));
  return method === "HEAD" ? new Response(null, { status: 200, headers: out.headers }) : out;
}

const notHere = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...ISOLATION } });

/** Answers a GET or a HEAD for a file of the game. */
export async function serveGame(req: Request, env: Env): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const path = gamePath(new URL(req.url).pathname);
  if (!path) return notHere();
  const key = `${gameBuild(env)}/${path}`;
  if (path === "index.html") return page(env, key, req.method);

  const head = req.method === "HEAD";
  const headers = fileHeaders(path);
  const range = req.headers.get("Range");
  // A whole-file answer depends on Accept-Encoding whichever body it carries.
  if (!range) headers.set("Vary", "Accept-Encoding");

  if (!range && takesBrotli(req)) {
    const packed = head ? await env.GAME.head(`${key}.br`) : await env.GAME.get(`${key}.br`);
    if (packed) {
      headers.set("Content-Encoding", "br");
      headers.set("ETag", packed.httpEtag);
      if (req.headers.get("If-None-Match") === packed.httpEtag) return new Response(null, { status: 304, headers });
      // encodeBody "manual": the body is Brotli already, and the Worker must not pack it again.
      return new Response(head ? null : (packed as R2ObjectBody).body, { status: 200, headers, encodeBody: "manual" });
    }
  }

  const object = head ? await env.GAME.head(key) : await env.GAME.get(key, range ? { range: req.headers } : {});
  if (!object) return notHere();
  headers.set("ETag", object.httpEtag);
  if (!range && req.headers.get("If-None-Match") === object.httpEtag) return new Response(null, { status: 304, headers });
  const part = object.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (range && part) {
    const first = part.offset ?? object.size - (part.suffix ?? 0);
    const length = part.length ?? object.size - first;
    headers.set("Content-Range", `bytes ${first}-${first + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new Response(head ? null : (object as R2ObjectBody).body, { status: 206, headers });
  }
  headers.set("Content-Length", String(object.size));
  return new Response(head ? null : (object as R2ObjectBody).body, { status: 200, headers });
}
