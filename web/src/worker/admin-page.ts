// The admin's page (/admin): a small page of the game's own, and the Worker's answer.
//
// In the nano133 game starter the admin is a second page of the Vite build (admin.html), and Cloudflare's static files serve it. This game has no page
// in its build: its page is the Unreal Engine's, from the bucket. So the Worker writes the admin's page itself, as it adds the shop to the engine's
// page: the two lines that load the build's files (/admin/admin.css and /admin/admin.js: vite.admin.config.ts) around the element that the kit's
// panel draws into (src/client/admin.ts). The page holds no data: the panel reads everything from /api/admin, behind the kit's guard.

import { GAME } from "../shared/game";
import { adminPageHeaders } from "../shared/security";

/** The page's address. The kit's admin sign-in names it in what the owner's wallet signs (`https://<host>/admin`). */
export const ADMIN_PATH = "/admin";

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const NAME = escapeHtml(GAME.name);

/** The page's text. No inline script and no inline style: the page's policy allows none (src/shared/security.ts). */
export const ADMIN_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="robots" content="noindex" />
    <title>Admin · ${NAME}</title>
    <link rel="stylesheet" href="/admin/admin.css" />
  </head>
  <body class="admin-page">
    <main id="admin" class="admin">
      <header class="admin-head">
        <h1>${NAME} · Admin</h1>
        <a class="admin-back" href="/">Back to the game</a>
      </header>
      <div id="admin-panel"></div>
    </main>
    <script type="module" src="/admin/admin.js"></script>
  </body>
</html>
`;

/** Answers a GET or a HEAD for /admin. The page is the same for every visitor, so it may be asked again but never kept without asking. */
export function adminPage(req: Request): Response {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD", ...adminPageHeaders() } });
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ...adminPageHeaders() };
  return new Response(req.method === "HEAD" ? null : ADMIN_HTML, { status: 200, headers });
}
