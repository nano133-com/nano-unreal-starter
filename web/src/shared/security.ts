// The security headers of every response. The build writes them into dist/client/_headers for the shop's own files
// (Cloudflare serves those without running the Worker), and the Worker adds the same ones to its own answers.
//
// Two things differ from a Three.js game, and both come from Unreal Engine's web build:
//
// 1. ISOLATION. The engine runs on threads, threads need SharedArrayBuffer, and a browser gives that only to a page that is
//    "cross-origin isolated": Cross-Origin-Opener-Policy same-origin AND Cross-Origin-Embedder-Policy require-corp. With the
//    second header the page refuses every file and frame of another site that does not opt in. The kit's shop and sign-in
//    load nothing from another site, so they fit. Turnstile and the Nanoterra friends window are frames of other sites: each
//    needs its own test before it is turned on here.
// 2. THE POLICY. The engine's page has scripts and styles written in the page itself, it compiles WebAssembly, and it starts
//    Workers (one from a blob). The policy allows exactly that: a nonce for the page's own inline blocks (the Worker makes a
//    new one for each answer and writes it on them), 'wasm-unsafe-eval', and worker-src 'self' blob:.

import { mergeCsp, SHOP_CSP } from "@nano133/nanoterra/shop";

/** The SHA-256 of the engine's one inline style rule (test/page.test.ts computes it again from the rule's text). */
export const ENGINE_STYLE_HASH = "sha256-V4FTQDU5pyin2V1KIrIUrfUz5oZigfdN9cS3aJW+7YE=";

/** The game's own policy, for a page whose inline blocks carry `nonce`. The shop's needs (SHOP_CSP) are merged in; never replace this list with the package's. */
export function contentSecurityPolicy(nonce: string | null): string {
  const inline = nonce ? ` 'nonce-${nonce}'` : "";
  const game = [
    "default-src 'none'",
    // blob: the engine's loader downloads the game's own script, then runs it from a blob address.
    `script-src 'self'${inline} blob: 'wasm-unsafe-eval'`,
    // The hash: one style rule that the engine's script adds to the page itself (Unreal Engine 5.9.0:
    // "canvas.ue-lock-refused{cursor:default !important}"). A new engine version with another text loses only that cursor rule.
    `style-src 'self'${inline} '${ENGINE_STYLE_HASH}'`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'self'",
    // No other site may show the game in a frame.
    "frame-ancestors 'none'",
  ].join("; ");
  return mergeCsp(game, SHOP_CSP);
}

/**
 * The policy of the admin's page (/admin). It is not the engine's page: no inline block, no blob, no WebAssembly and no Worker. The kit's panel and its
 * sign-in need only this site's own script and stylesheet, and calls to this site; Turnstile comes with the shop's list, as on the game's page. The
 * Looks tab's pictures are drawn in the page (the kit's flat pictures), so no picture comes from a `data:` address.
 */
export function adminContentSecurityPolicy(): string {
  const page = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    // No other site may show the admin in a frame.
    "frame-ancestors 'none'",
  ].join("; ");
  return mergeCsp(page, SHOP_CSP);
}

/** The two headers that make the page cross-origin isolated, and the one that lets an isolated page load a file. */
export const ISOLATION = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
} as const;

export function securityHeaders(nonce: string | null = null): Record<string, string> {
  return {
    "Content-Security-Policy": contentSecurityPolicy(nonce),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...ISOLATION,
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
    // Browsers ignore this header on plain http (local development), so it is safe everywhere.
    "Strict-Transport-Security": "max-age=31536000",
  };
}

/** The headers of the admin's page: the same list as every answer of the Worker, with the admin's own policy in place of the engine's. */
export function adminPageHeaders(): Record<string, string> {
  return { ...securityHeaders(), "Content-Security-Policy": adminContentSecurityPolicy() };
}

/** The text of the static-assets _headers file: the shop's and the admin's scripts and stylesheets. */
export function headersFile(): string {
  const all = Object.entries(securityHeaders())
    .map(([k, v]) => `  ${k}: ${v}`)
    .join("\n");
  return [
    "# Made by the build from src/shared/security.ts. Change the headers there, not here.",
    "/*",
    all,
    "",
    "# shop.js and shop.css keep one name, so the browser asks each time if they changed. The other files have a hash in their name.",
    "/shop/*",
    "  Cache-Control: no-cache",
    "",
    "/shop/chunks/*",
    "  ! Cache-Control",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "# The admin's script and stylesheet (the page itself is the Worker's answer at /admin): the same rule as the shop's.",
    "/admin/*",
    "  Cache-Control: no-cache",
    "",
    "/admin/chunks/*",
    "  ! Cache-Control",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "# The listing's two pictures: Nanoterra shows them on its own pages, so another site may load them.",
    "/art/*",
    "  ! Cross-Origin-Resource-Policy",
    "  Cross-Origin-Resource-Policy: cross-origin",
    "",
  ].join("\n");
}
