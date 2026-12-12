// Makes a test player in the database ON THIS COMPUTER, so that you can see a look on the character with no wallet
// and no payment. Signing in with a wallet works only online; this is the way to try a look before that.
//
//   npm run player                      # a signed-in test player who owns nothing: it has a Buy key on every look
//   npm run player -- mint-cap captain  # ... who owns these looks of looks.json
//   npm run player -- --all             # ... who owns every look: it has a Wear key on every look, and no Buy key
//   npm run player -- --remove          # takes every test player out again, with the orders that it made
//
// It prints one line to paste into the browser's console on the game's page. That line sets the session cookie; the
// page then shows the player as signed in, and the Looks sheet has a Wear key for each look that the player owns.
//
// It writes only to the local database (.wrangler, which git ignores). It has no way to write to the database on
// Cloudflare: there, only a paid order gives a look. The player's address is new each time and its key is thrown away,
// so it is nobody's wallet.

import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import nano from "nanocurrency-web";

const run = promisify(execFile);
const wrangler = (...args) => run(process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], { maxBuffer: 16 * 1024 * 1024 });
const sql = (command) => wrangler("d1", "execute", "DB", "--local", "--command", command);

// Each test player has a row in the table of small values (meta), so that --remove finds it. A look that it owns names
// an order that no real order can be.
const MARK = "test-player";
const theirs = `(SELECT substr(key, ${MARK.length + 2}) FROM meta WHERE key LIKE '${MARK}:%')`;
const args = process.argv.slice(2);

await wrangler("d1", "migrations", "apply", "DB", "--local");

if (args.includes("--remove")) {
  await sql(`DELETE FROM sessions WHERE address IN ${theirs}; DELETE FROM owned WHERE player IN ${theirs}; DELETE FROM orders WHERE player IN ${theirs}; DELETE FROM meta WHERE key LIKE '${MARK}:%';`);
  console.log("The test players are gone from the local database. In the browser, press Sign out (or close the tab).");
  process.exit(0);
}

const looks = JSON.parse(await readFile("looks.json", "utf8"));
const wanted = args.includes("--all") ? looks.filter((l) => l.priceUsd > 0).map((l) => l.id) : args.filter((a) => !a.startsWith("--"));
for (const id of wanted)
  if (!looks.some((l) => l.id === id && l.priceUsd > 0)) {
    console.error(`looks.json has no look with a price named "${id}". It has: ${looks.filter((l) => l.priceUsd > 0).map((l) => l.id).join(", ")}`);
    process.exit(1);
  }

const wallet = (nano.default ?? nano).wallet;
const address = wallet.legacyAccounts(randomBytes(32).toString("hex"), 0, 0)[0].address;
const token = randomBytes(32).toString("hex");
const now = Date.now();
const day = 86_400_000;

const rows = wanted.map((id) => `('${address}', '${id}', '${MARK}', ${now})`).join(", ");
await sql(
  `INSERT INTO sessions (id_hash, address, created_at, expires_at, via, scope) VALUES ('${createHash("sha256").update(token).digest("hex")}', '${address}', ${now}, ${now + day}, 'wallet', 'play'); ` +
    `INSERT INTO meta (key, value, at) VALUES ('${MARK}:${address}', '1', ${now});` +
    (rows ? ` INSERT INTO owned (player, look_id, order_id, granted_at) VALUES ${rows};` : ""),
);

console.log(`A test player is in the local database for one day. It owns: ${wanted.length ? wanted.join(", ") : "no look with a price"}.`);
console.log("");
console.log("1. Start the game (npm run dev) and open its address in a browser.");
console.log("2. Open the browser's console, paste this one line, and press Enter:");
console.log("");
console.log(`   document.cookie = "session=${token}; path=/; max-age=86400"; location.reload();`);
console.log("");
console.log("3. Open the shop and press Wear on a look.");
console.log("");
console.log(`For a browser that a program drives: the cookie's name is "session" and its value is ${token}`);
