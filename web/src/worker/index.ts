// The game's Worker: the API under /api, the admin's page at /admin, the payment scan every 10 minutes, and the Unreal Engine
// web build from the bucket. The shop's and the admin's own files (/shop, /admin/) are served by Cloudflare without it. The
// API's shape is the nano133 game starter's src/worker/index.ts.

import { withNanoterraPair } from "@nano133/nanoterra/connect/worker";
import { SHOP_LIMITS } from "@nano133/nanoterra/shop/worker";
import { GAME } from "../shared/game";
import { adminHandler, adminSigninOf } from "./admin";
import { ADMIN_PATH, adminPage } from "./admin-page";
import { receiveAddress, type Env } from "./env";
import { serveGame } from "./game";
import { fail, json, sameOrigin, secure, visitorIp } from "./http";
import { nanoterraConnect, nanoterraConnectGame, playerOf } from "./nanoterra";
import { playerSignin, shopOf } from "./player";
import { LIMITS, memoryLimit } from "./ratelimit";
import { warm } from "./warm";

if (!warm) console.warn("the signature warm-up check failed");

/**
 * The listing file (/nano-game.json): what Nanoterra's "Launch my game" reads about this game. It names the game, its
 * two pictures and the creator's public address. It never names a look or a price: Nanoterra lists a game, it does not
 * sell for it. `signin: "exchange"` says that the game takes Sign in from Nanoterra (src/worker/nanoterra.ts).
 */
export function listing(env: Env, req: Request) {
  const origin = new URL(req.url).origin;
  return {
    nanoGame: 1,
    name: GAME.name,
    line: GAME.line,
    play: `${origin}/`,
    art: { wide: `${origin}${GAME.art.wide}`, tall: `${origin}${GAME.art.tall}` },
    creator: { name: GAME.creator.name, nano: receiveAddress(env) },
    multiplayer: GAME.multiplayer,
    regions: GAME.regions,
    ages: GAME.ages,
    signin: "exchange",
    // The game is free to play, and it sells no round: only looks.
    freePlay: true,
    paidRounds: false,
    // Where this game's admin page is, on its own site: Nanoterra's Launch my game opens it from the owner's Admin key (kit 0.21.3). No listing shows it.
    admin: "/admin",
  };
}

export async function handleApi(req: Request, env: Env, now = Date.now(), ctx?: Pick<ExecutionContext, "waitUntil">): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  // The routes that read the Nanoterra pair get it here: set by hand, or the one that "Connect my game" stored.
  if (path === "/api/config" || path.startsWith("/api/admin")) env = await withNanoterraPair(env);
  const ip = visitorIp(req);
  const method = req.method;

  if (method === "OPTIONS") {
    // The admin never answers a preflight: for a path of /api/admin the kit's guard answers (401 or 403 for a visitor, 405 for the owner), with no CORS header.
    const admin = await adminHandler(env, now, ip).handle(req);
    if (admin) return admin;
    // CORS: only the game's own pages may call the API.
    const origin = req.headers.get("Origin");
    if (origin !== url.origin) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } });
  }

  // The ADMIN's sign-in (the kit's, on its own route /api/admin-signin: see admin.ts). It answers only its own paths, with its own limits, the
  // same-origin rule for the page's calls and the person check; any other path is null and goes on.
  const adminSignin = await adminSigninOf(env, now).handle(req);
  if (adminSignin) return adminSignin;

  // The PLAYER's sign-in (the kit's: a wallet app), on /api/signin and /api/signout.
  const signin = playerSignin(env, now);

  // The wallet apps' routes: no cookie and no Origin (an app posts them: not a browser page).
  const walletPath = /^\/api\/signin\/nano\/[0-9a-f]{32}$/.test(path) || path === "/api/signin/nautilus";
  if (walletPath) {
    const answer = await signin.handle(req);
    if (answer) return answer;
  }

  const pollRoute = path === "/api/signin/check" || /^\/api\/orders\/[0-9a-f]{24}\/check$/.test(path);
  const limit = pollRoute ? LIMITS.poll : LIMITS.other;
  if (!memoryLimit(`${pollRoute ? "poll" : "other"}|${ip}`, limit.limit, limit.windowMs, now)) return fail(429, "Too many requests. Wait a minute.");
  // Every call that changes something must come from the game's own pages.
  if (method === "POST" && !sameOrigin(req)) return fail(403, "This call must come from the game's own page.");

  // The player's own calls: start, check and sign-out (the session cookie `session`).
  if (!walletPath) {
    const answer = await signin.handle(req);
    if (answer) return answer;
  }

  // The shop (the kit's): POST /api/orders, GET /api/orders/{id}, POST /api/orders/{id}/check. Its player is the PLAYER's sign-in, never the admin cookie.
  const shop = shopOf(env, now, (r) => signin.player(r));

  if (method === "GET" && path === "/api/config") {
    // Whether pay screens are in test mode, and Turnstile's site key or null: the shop's rules.
    // `nanoterraAdmin`: whether /admin offers "Continue with Nanoterra" (the game has its client id and secret).
    return json({ name: GAME.name, ...shop.config(), nanoterraAdmin: adminSigninOf(env, now).nanoterra });
  }

  const order = await shop.handle(req);
  if (order) return order;

  if (method === "GET" && path === "/api/me") {
    // Each page load also asks for a payment scan in the background, so a player who paid and closed the page is found when anyone next opens the
    // game. It matters with no timed job ("crons": [] in wrangler.jsonc). The kit keeps it small: one in 30 seconds, and none while no order waits.
    void shop.touch(ctx);
    const session = await signin.session(req);
    if (!session) return json({ address: null, owned: [], admin: false });
    // A player who signed in from Nanoterra: the name and the character that Nanoterra sent. `look` is the five colours;
    // `record` is the whole character (the kit's two packed numbers). The page builds the body from it and the game draws it.
    const nanoterra = session.via === "nanoterra" ? await playerOf(env.DB, session.address) : null;
    return json({
      address: session.address,
      owned: await shop.owned(session.address),
      admin: false,
      via: session.via,
      ...(nanoterra ? { username: nanoterra.username, look: nanoterra.look, ...(nanoterra.record ? { record: { v: 2, k: nanoterra.record } } : {}), nanoterraItems: nanoterra.items } : {}),
    });
  }

  // The admin: the kit's handler (the guard first, then the summary, the Game switches and the payment check). It answers EVERY path under /api/admin,
  // so a visitor who is not the owner learns nothing about the routes.
  const admin = await adminHandler(env, now, ip).handle(req);
  if (admin) return admin;

  return fail(404, "No such route.");
}

/**
 * Deletes rows nobody needs any more: old limit counters. (The player's rows are the player sign-in's `clean()`; the admin's old requests, ended
 * logins and sign-in rows past 30 days are the admin sign-in's `clean()`.) Orders stay: they are the creator's sales record.
 */
async function cleanUp(db: D1Database, now: number) {
  await db.prepare("DELETE FROM hits WHERE win < ?").bind(Math.floor((now - 86_400_000) / SHOP_LIMITS.order.windowMs)).run();
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(req.url).pathname;
    try {
      // Sign in from Nanoterra: the kit's four routes (src/worker/nanoterra.ts), with their own policy on every page.
      if (path.startsWith("/nanoterra/")) {
        // The ADMIN's "Continue with Nanoterra" first: it comes back to the same callback, and takes only a sign-in that /admin started in this browser.
        const paired = await withNanoterraPair(env);
        // "Connect my game" (GET /nanoterra/connect) is between them: it is neither one's path.
        const answer = (await adminSigninOf(paired).handle(req)) ?? (await nanoterraConnectGame(paired).handle(req)) ?? (await nanoterraConnect(paired).handle(req));
        if (answer) return secure(answer, false);
      }
      if (path === "/nano-game.json" && (req.method === "GET" || req.method === "HEAD")) {
        return secure(json(listing(env, req), 200, { "Cache-Control": "public, max-age=60" }), false);
      }
      if (path.startsWith("/api/")) return secure(await handleApi(req, env, undefined, ctx), true);
      // The admin's page. The bucket has no such file, and Cloudflare's static files answer only an exact file name (/admin/admin.js), so this
      // Worker answers the page's own address.
      if (path === ADMIN_PATH) return adminPage(req);
      // Everything else is a file of the game. (The shop's and the admin's own files never come here: Cloudflare answers /shop and /admin/ first.)
      return await serveGame(req, env);
    } catch (e) {
      if (e instanceof RangeError || e instanceof SyntaxError) return secure(fail(400, "That request is not readable."), true);
      // Log the error for the creator (Workers Logs). Never send its details to the visitor.
      console.error("request failed", path, e instanceof Error ? e.message : String(e));
      return secure(fail(500, "Something went wrong. Try again."), true);
    }
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const now = Date.now();
    ctx.waitUntil(
      (async () => {
        await shopOf(env, now).scan(now); // the kit logs a scan that failed
        await playerSignin(env, now).clean(now);
        await adminSigninOf(env, now).clean(now);
        await cleanUp(env.DB, now);
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
