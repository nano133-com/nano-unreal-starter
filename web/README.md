# The web side of the nano133 Unreal starter

A Cloudflare Worker that serves an Unreal Engine 5.9 web build and sells looks for Nano (XNO) with the nano133 kit
(`@nano133/nanoterra`). The money goes straight from the player's wallet to the creator's address. The server holds no
key.

It starts in **test mode**: every pay screen says "TEST MODE: DO NOT PAY", and no real address is shown.

## How it fits together

```
the browser
  GET /                 -> the Worker: the engine's index.html from the bucket, with the shop's two lines added
  GET /<game file>      -> the Worker, from the bucket: byte ranges, the .br copies, the isolation headers
  GET /shop/*           -> Cloudflare's static files (this folder's build), no Worker
  /api/*                -> the Worker: the kit's shop and player sign-in, on D1
  GET /admin            -> the Worker: the admin's page, a small page of its own with its own policy
  GET /admin/*          -> Cloudflare's static files (the admin's script and stylesheet), no Worker
  /api/admin/*          -> the Worker: the kit's admin, behind the kit's guard
  /api/admin-signin/*   -> the Worker: the kit's admin sign-in (the owner's wallet, passkey or Nanoterra account)
  /nanoterra/*          -> the Worker: the kit's Sign in from Nanoterra (a player arrives with their own character)
  GET /nano-game.json   -> the Worker: the listing file that Nanoterra's "Launch my game" reads

the page
  the engine's canvas   (Unreal Engine, WebAssembly, on a Worker thread)
  the kit's sheets      (the Looks sheet, the pay sheet, the sign-in sheet: over the canvas)
  the bridge            one line each way (the kit's @nano133/nanoterra/engine; the game's half is Plugins/NanoPage)
```

**Why the page is not in this folder's build.** The game's page is Epic's own `index.html`, a file of the packaged
build. The Worker reads it from the bucket and adds two lines to it (`HTMLRewriter`): the shop's stylesheet and the
shop's script. So a new engine build needs no change here, and this folder's build never needs the engine. The Worker
also sets three things that the engine reads from its page. Each is one constant in `src/worker/game.ts`:

| Constant | What it does | Its cost |
|---|---|---|
| `MAX_DPR` | A sharp picture on a dense screen: up to 2 device pixels for each CSS pixel (the engine's own value is 1). | Up to four times the pixels. A heavy game sets `"1"`. |
| `NO_FRAME_CAP` | The engine's frame cap is off, so its frames keep step with the screen's and the camera does not jump. | About 60-80 ms more input delay. |
| `IOS_ARGS` | `-WebGPUFrameGate=1` on an iPhone and an iPad: with the engine's default the view jitters in a camera turn. | None that we saw. |

**Why a bucket.** The `.wasm` file is about 146 MB (27 MB as Brotli). A Worker's static files may be 25 MiB each. The
build goes in R2, in a folder for each build, and `GAME_BUILD` in `wrangler.jsonc` names the folder that players get.

**Why the headers.** The engine uses threads, and a browser gives a page threads only when the page is cross-origin
isolated: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. The Worker sends
both on every answer. The kit's security policy has four additions for the engine (`src/shared/security.ts` says why
for each): `blob:` and `'wasm-unsafe-eval'` for scripts, `worker-src 'self' blob:`, and the hash of the engine's one
inline style.

## Run it on this computer

```sh
npm install
npm run game        # puts ../Packaged/Wasm (the engine's packaged build) into the local bucket: about a minute
npm run up          # starts the game's server and keeps it running: it prints the address (http://127.0.0.1:8787)
npm run down        # stops it
npm run check       # the type checks, the tests and the build: run it before a push or a deploy (1 to 3 minutes)
```

The server prints its address as `http://127.0.0.1:8787` on Windows and as `http://localhost:8787` on a Mac. On
Windows it listens on `127.0.0.1` only (IPv4), so a program that forwards a port to it must name `127.0.0.1`, not
`localhost`. In a browser on the same computer both addresses open the game.

`npm run up` runs `npm run dev` (the build of the shop and the admin, the local database's tables, the Worker) as a
process of its own: it still runs after the command window, or the AI helper, that started it ends. It stops this game's
older server first, so there is one server and it has the newest build. Its output is in `.wrangler/dev-server.log`.
`npm run down -- --port 8787` stops the server on that port, also one that another window started. Use it only when that
server is this game's. `npm run dev` alone still works: it runs in the window, and it ends with it.

`npm run game` can run while the server runs, and the server then gives the new build with no new start. **After
`npm run build` or `npm run check`, start the server again (`npm run up`).** Both empty `dist/client` and write it
again, and a server that ran through that can answer 404 for the admin's files (seen on Windows). A second server
of one game gets the next port (8788) and shares the local database with the first: keep one.

`../Packaged/Wasm` is the folder that `pc\build.ps1 -Step web` makes. It is not in git: it is a build result, and its
page files are Epic's. `npm run build` is two builds: the shop's (`vite.config.ts`), then the admin's
(`vite.admin.config.ts`) into the same folder. Neither one is the engine's build.

The tests need no engine build, no network and no wallet.

### Try a look on this computer

Signing in needs a wallet app on a phone, and a phone cannot reach `localhost`. So on this computer nobody can sign
in, and a look with a price has no Wear key. Two ways to see a look on the character all the same:

**A test player.** It is a signed-in player in the local database, with the looks that you name.

```sh
npm run player -- --all        # or: npm run player -- <look id> <look id>
npm run player -- --remove     # takes the test players out again
```

It prints one line to paste into the browser's console on the game's page. Then open the shop: each look that the
test player owns has a Wear key. A test player of `--all` has no Buy key. To see the pay screen, make a test player
with no look (`npm run player`) and press Buy two times: the order is a test order, and the local server reads the
XNO price from the internet for it (the tests never do). `--remove` takes the test players' orders out too. The script writes only to the database on this computer (`.wrangler`). It cannot
write to the database on Cloudflare, where only a paid order gives a look.

**One line in the console.** The page tells the game the look as one line, and anyone can type that line:

```js
window.nanoPage.set("body=ff8a3d hat=cap hatcolor=1c6e4f sheet=0")
```

The character changes at once. This tests the game's C++ alone, not the shop. It is also why a look may never change
a rule: every player can type it.

### For a browser that a program drives

- `<body data-cover="lifted">`: the game shows (the engine's loading cover is gone).
- `<html data-bar="1">`: a controller's Start opened the page's keys, and the game waits. `<html data-n133-input="pad">`:
  the controller was the last input (the kit sets it). A program has no controller: put one mapped pad in place of
  `navigator.getGamepads` before the page loads, then dispatch `gamepadconnected`.
- `<html data-game-worn>`, `<html data-game-round>`, `<html data-game-body>`: the newest line of each name that the game
  told the page, as JSON.
- The page's own keys are in `#shop-ui`, with the class `shop-key`. The kit's sheets have the kit's own classes
  (`n133s-...`): read them from the page, they are not this folder's.
- The game holds the pointer while a player looks around. To turn the camera, click the canvas once, then send
  `mousemove` events with `movementX` to it.
- A headless browser can refuse the pointer lock (the engine's page then marks the canvas `ue-lock-refused`), and the
  game takes no mouse look. The keys work all the same. A play script can answer `requestPointerLock` itself, but
  only before the page's own scripts run (Chrome: `Page.addScriptToEvaluateOnNewDocument`): the engine keeps the
  browser's original when it starts. The script must also answer `document.pointerLockElement` and send
  `pointerlockchange`. Say in the report that you did so.
- On a computer where nobody is signed in at the screen, a screenshot can leave the WebGPU canvas white. Then take the
  finished frame in the page: `canvas.toDataURL()` inside one `requestAnimationFrame` (or wrap `getCurrentTexture` and
  `queue.submit` before the game starts), or ask a person to look.
- `#record=2359296,1642` at the end of the address shows a Nanoterra player's own character (test mode only), and
  `window.nanoPage.body(new Uint8Array(0))` takes the body away. That character looks like the kit's first body in
  its own blue shirt.

### What a player clicks

The Shop key opens the looks, each with its price. Buy on a look shows that look's offer, with a second Buy key. The
second Buy makes the order and shows the pay screen: in test mode it says "TEST MODE: DO NOT PAY" and has no address.
A player who is not signed in sees the offer after the first Buy, and the sign-in choices after the second. The
stamp's words are on two lines in the page's text ("TEST MODE:", then "DO NOT PAY"). The key at the top right shows
the signed-in player's own address: the pay screen itself has none. The local server reads the XNO price from the
internet (CoinGecko) for a test order: it sends nothing else out of this computer.

### Keep the server running

`npm run up`, above. On Windows it starts the server through Windows' own process service
(`Invoke-CimMethod -ClassName Win32_Process -MethodName Create`), because a child process ends with the session or
the job of the program that started it. Two lab runs proved that way by hand before the script had it: the server
still answered after the helper's own program ended. `npm run down` stops the server with every process that it
started (on Windows: `taskkill /PID <id> /T /F`).

On Windows, PowerShell shows a red "NativeCommandError" for a program that writes to its error stream while its
output goes to a file (`git pull`, vite's `[EVAL]` warning). That is not a failure: read the exit code.

## Put it online

Before the first time: run the check (`npm run check`), and save the game in a git history. If the game's server runs
on this computer, start it again after the check (`npm run up`): the check writes `dist/client` again, and a server
that ran through that can answer 404 for the admin's files. The game's `.gitignore` keeps the build folders and the
secret files out of the history: use it as it is. Three things look like a secret and are not: the `SecurityToken`
line that the engine writes in `Config/DefaultEngine.ini`, the public test numbers in `src/worker/warm.ts`, and the
keys and tokens that the tests make new at each run. `npm install` can print a count of vulnerabilities (with
`npm audit fix --force`) and a warning about install scripts: do not run the audit fix, which changes the packages.
Go on to the check.

Once:

```sh
npx wrangler whoami                     # is this computer connected to a Cloudflare account already?
npx wrangler login                      # only if it is not: it opens Cloudflare's page in a browser
npx wrangler r2 bucket create <your-game>-game
npx wrangler d1 create <your-game>
```

`whoami` prints the account's email address and its id: keep both out of a file and out of a chat. It also prints the
path of the file that holds the sign-in: do not open that file. Other commands print the id too (a failed deploy has
it in an address and in a link), so mask an email address and a 32-digit id before a command's output goes into a
file. When nobody is
signed in, `whoami` still ends with exit code 0: read its words ("You are not authenticated"). Wrangler then offers
`wrangler deploy --temporary`, which puts a Worker in a temporary account that is not yours. **Never use
`--temporary`:** the game belongs in your own account. `wrangler login` needs one click in a browser on this
computer, and it waits 2 minutes for that click: if it ends with "Timed out waiting for authorization code", run it
one more time. With nobody there to click, stop: nothing is online, and the check and the history are done. After each
`create`, wrangler asks "Would you like Wrangler to add it on your behalf?". Say no: `wrangler.jsonc` has the bucket
and the database already, and a yes adds a second, wrong one. Copy only the database's id into the file. In a shell
with no keyboard (an AI helper's), wrangler answers its questions itself, and says so ("Using fallback value in
non-interactive context"): no for each `create`, and yes for the tables question of the first deploy. Read each answer
in the output, and check after each `create` that `wrangler.jsonc` has no new lines.

Then put your own names in three places: `name`, the bucket's name and the database's name and id in `wrangler.jsonc`;
`BUCKET` in `scripts/put-game.mjs`; the game's words in `src/shared/game.ts` (its name, one line, the creator's name). The game's own domain goes in the three texts of `src/shared/scheme.ts`, once, before your first passkey (then `npm test` prints the two vectors for `test/scheme.test.ts`).
The two pictures of the listing (`public/art/wide.jpg` and `tall.jpg`) are the starter's own game: make your game's
own before you send the game to Nanoterra. The rule, which `test/listing.test.ts` checks: a JPEG under 1 MB each, the
wide one 960 x 540 or more, the tall one 540 x 720 or more. 1600 x 900 and 900 x 1600 are good sizes. To take them
from the game: a browser window of the picture's size, the page's own keys hidden (`#shop-ui`), saved as JPEG.
The names can be set before the game goes online. The database's id cannot: `wrangler d1 create` prints it, so leave
the zeros until then (zeros there mean: this game is not online yet). The `name` in `package.json` shows only in
npm's own output: change it or leave it.

For each new engine build:

```sh
npm run game -- --remote --build b1     # the packaged build into the bucket on Cloudflare, as the folder "b1"
# set GAME_BUILD to "b1" in wrangler.jsonc
npm run deploy                          # the web side's build, new database tables, the Worker
```

After npm's own two lines, `npm run game -- --remote` prints nothing until its last line, which starts with `build`:
about 90 seconds for 214 MB on a fast line. It writes `.wrangler/put-game-remote-<build>.json`, the list of the keys
that it put in the bucket. That file is on this computer only (git ignores `.wrangler`), and taking the game offline
needs it: keep it. The first `npm run deploy` asks if it may apply the database's tables ("About to apply 4
migration(s)"): yes. For some minutes after an upload, `wrangler r2 bucket info` can still say `object_count: 0`: the
bucket's counters are late, and the files are there. After `wrangler.jsonc` changed (the database's id, the build's
name), run the check one more time before a push.

A change to the web side alone needs only `npm run deploy`: no engine build and no upload.

The game works on the free `workers.dev` address. The Workers Free plan gives an account 5 timed jobs (cron triggers).
With none left, the deploy says so after it deployed the Worker: a red `ERROR` (code 10072) near its end, then one
line about a log file, and exit code 1. The game is online all the same. Write `"crons": []` in `wrangler.jsonc` (and
correct the comment above it) and deploy again. A payment is then found while the pay screen is open, when anyone opens
the game, and by "Check payments" in the admin's Sales tab. Each works only until 75 minutes after the order started:
after that the player gets no look, and you send the money back by hand. A game that sells keeps a timed job when it can.

To check the live game: `/api/config` must say `"testMode": true` and the page must show the red "Test mode" mark
until the creator turns test mode off. The pay screen opens only for a signed-in player, and `npm run player` makes a
player on this computer only: on the live address a person signs in with a wallet. There the session cookie's name is
`__Host-session`, not `session`. On the pay screen the words "TEST MODE:" and "DO NOT PAY" are on two lines. A new
browser takes about 60 MB from the network for the first load of a game of the starter's size. A browser's own list
of loaded files shows much less, because the page's service worker loads the big files. To get the number with no
download of the game: the live `/wasm-cache.json` lists the files that a browser keeps; add each entry's `br` (the
size of its packed copy), or its `size` when `br` is 0.

To take a game offline, delete three things: the Worker (`npx wrangler delete`), the bucket (empty it first:
`npx wrangler r2 object delete <bucket>/<key> --remote` for each key in `.wrangler/put-game-remote-<build>.json`, then
`npx wrangler r2 bucket delete <bucket>`) and the database (`npx wrangler d1 delete <name>`). Cloudflare's page
deletes the Worker alone: the bucket and the database stay until they are deleted too.

## Sell for real

1. Put your own Nano address in `RECEIVE_ADDRESS` (`wrangler.jsonc`). It is public. Never put a seed, secret words or
   a private key in any file or any chat: the game needs none.
2. Play it in test mode on the live address.
3. Set `TEST_MODE` to `"off"` and deploy.

## The looks

`looks.json` holds them: an `id`, a `name`, a price in US dollars (`priceUsd`) and a `change` (a `body` colour, an
optional `hat` and `hatColor`). One look must be free. The page sends the worn look to the game as one line
(`stateLine` in `src/shared/looks.ts`: the kit's words), and the game paints the body and builds the hat (in the starter:
`Source/NanoStarter/RaftLook.cpp` and `RaftCharacter.cpp`).

A hat is one of the kit's four words: `cap`, `beanie`, `crown`, `tophat`. The list is the kit's
(`@nano133/nanoterra/looks`), and a game cannot add a word to it. The game's C++ decides what shape each word builds,
so the shape is the game's own; a new shape needs a new engine build. A new colour or price needs only
`npm run deploy`.

A look changes how the character looks, and nothing else.

## The admin (`/admin`)

A private page for the owner: the money, the looks, the sales, the players and the settings. It is the
kit's admin, used as it is. The wallet of `RECEIVE_ADDRESS` opens it (Berry Wallet or Nautilus), for one day. It
works on the live address only: a wallet app on a phone cannot reach `localhost`.

- **Two more ways in, after the wallet.** A passkey: the owner signs in with the wallet once, then Settings, "Passkeys", "Add a passkey". It
  belongs to one address for good, so the owner adds a new one when the game moves to its own domain. "Continue with Nanoterra": the person
  who is signed in at nanoterra.party with a passkey as this game's creator, when `RECEIVE_ADDRESS` is that account's address or a wallet linked
  to it. It shows when the game has `NANOTERRA_CLIENT_ID` and `NANOTERRA_SECRET`, and it trusts Nanoterra with `/admin`, never with the
  money. An owner who does not want it takes the `nanoterra` line out of `adminSigninOf` (`src/worker/admin.ts`).
- The Worker answers `/admin` itself, with a policy that allows this site's own files, the kit's person check
  (Cloudflare Turnstile, named in the policy when it is off too) and nothing that the engine's page needs. The engine's
  page and its policy are not changed by it.
- The Looks tab shows the kit's flat picture of each look. The engine draws the game's character, so this page cannot.
- The Looks tab never changes the game. "Copy for my AI" in its Draft bar gives a text for an AI helper, which changes
  `looks.json`.
- Game switches (Settings, "Set once") has five switches: the character (`nanoterra` or `own`), Sign in from
  Nanoterra (`exchange`, `ticket` or `none`), the friends list (`nanoterra`, `own` or `off`), the Nanoterra emotes and
  free play (`on` or `off`). The kit's `dist/admin/switches.d.ts` has the words. Four of them start from
  `gameDefaults` in `src/worker/admin.ts`, and free play starts as `on`. The starter's words are right for a game that
  copied this folder. A test reads `gameDefaults` itself, so a game with another word changes that one line and no
  test.
- **A press in Game switches is saved, and it changes nothing.** No route of this starter reads the switches. Their
  own words say that two of them are part of the listing file; in this starter the listing file's words are fixed in
  `src/worker/index.ts` (`listing`). Tell the owner so.

The five tabs, for a helper who cannot sign in on this computer:

| Tab | What it holds |
|---|---|
| Home | The setup steps (each "Done" or with "How to fix") until the game can sell; then the money, one To do, the latest sales and the best sellers |
| Looks | Each look as a tile with its name, its price and its colour, a sheet to change it, and the Draft bar. No Rounds: this game sells no rounds |
| Sales | "Send back" (each with "I sent it"), each sale, the key "Check payments", and "Payment with no sale" |
| Players | The looks that each player owns, with a search, filters and Copy |
| Settings | "Sometimes": the admin's sign-ins and Theme. "Set once": Game switches and Game details (the address, the nodes, the price) |

Good to know on this computer:

- Only the sign-in screen shows. A wallet app on a phone cannot reach `localhost`, and the starter has no test login
  for the admin, on purpose (`npm run player` makes a player, never an admin).
- A clean load of `/admin` prints two errors in the browser's console: 401 for `/api/admin/summary` (the guard at
  work) and 404 for `/favicon.ico`. Neither is a fault.
- The timed job (`crons`) does not run under `npm run dev`. It runs online.
- The owner's passkeys use the scheme of `src/shared/scheme.ts`, which is frozen after its first use (put your own name in it first). The players have no passkey yet.
- Both builds print an `[EVAL]` warning for `nanocurrency-web`. It is that package's own, and it did no harm.
- If the game's page does not answer, the bucket on this computer can be empty: `npm run game` fills it from
  `../Packaged/Wasm` in about a minute, with no engine build.

## The tests

| File | What it holds |
|---|---|
| `test/kit.test.ts` | The kit's own money rules and the store rules of the player's sign-in and of the admin's, run on this game's D1 tables. |
| `test/api.test.ts` | The API: a visitor, another site, a signed-in player; test mode has no address; a paid order gives the look once. |
| `test/purchases.test.ts` | A payment is found after the buyer closed the page, and a new migration keeps every purchase. |
| `test/page.test.ts` | The isolation headers, the security policy, each kind of game file read, the lines of the bridge, and the admin's page. |
| `test/admin.test.ts` | The kit's admin rules on this Worker: its conformance suite, its sign-in chain contract and its store contract. |
| `test/body.test.ts` | The body's bytes as the game reads them, and the pose: each vertex is where three.js itself puts it, for five bodies. The bytes are the kit's (`@nano133/nanoterra/engine/body`); the test proves that the kit and this plugin agree on the sizes and on the length of a line. |
| `test/nanoterra.test.ts` | The kit's rules of Sign in from Nanoterra on this Worker, and that `/api/me` gives the player's character. |
| `test/listing.test.ts` | The listing file (`/nano-game.json`) by Nanoterra's rules, its two pictures, and that a real address keeps test mode. |
| `test/scheme.test.ts` | The passkey scheme is the one of the first day: two fixed vectors. |

Write a new test only when a fault can lose money, lose a player's progress, or open an account: a look, a layout,
words, a sound or a new feature gets none. Never delete or weaken a money, sign-in, wallet-key or saved-data test to
make a change pass. Those are all of `kit`, `api`, `admin`, `purchases`, `nanoterra` and `scheme`, and in `page` and `listing` the
cases on the security policy and headers, `/admin`, the creator's address and test mode. When a change breaks any other
test, delete it: do not repair it.

**The tests name no game.** They take the game's name from `src/shared/game.ts`, the looks from `looks.json`, and the
game's C++ from every `.cpp` and `.h` file under `../Source`. A game that copied this folder changes no test. What
`test/page.test.ts` asks of that C++: the four words of the page's line and the four hat words, the line
`"worn body=%s hat=%s hatcolor=%s sheet=%d"` that the game says back, and a reader for each line that the C++ tells
(`NanoPage::Tell`) and for no other: the kit's own readers (`onWorn`, `onBody`) or one in `src/client/bridge.ts`. The starter's `round` line is the raft game's own.

## Sign in from Nanoterra

The kit's part is `src/worker/nanoterra.ts`. A player who is signed in at nanoterra.party presses Play there and arrives
here signed in. The game needs a client id and a secret for that. Until it has them `/nanoterra/start` answers 503 "not
set up", and that is right. The listing file says `signin: "exchange"` before the two exist.

**Connect my game** (kit 0.41.0). After the game is online and sent, press **Connect my game** on
[nanoterra.party/launch](https://nanoterra.party/launch). The game makes its own secret, keeps it in its database (D1)
and sends Nanoterra only a hash of it. You copy nothing. Press it again to make a new secret. `/admin` then offers
"Continue with Nanoterra" too: your game trusts Nanoterra with its admin page, never with your money. (If you do not want
that, take the `nanoterra` line out of `adminSigninOf` in `src/worker/admin.ts`.)

**By hand**, if you want to: get the client id and the secret on the same page, put the id in `NANOTERRA_CLIENT_ID`
(`wrangler.jsonc`) and add the secret with `npx wrangler secret put NANOTERRA_SECRET` (never in a file). A secret that you
set by hand wins over Connect my game.

This part cannot be tried on this computer: Nanoterra calls your live game.

## Not here

The Nanoterra friends window and emotes, passkeys for the players, plays that cost money, and the try-on stage of the kit's shop (it
draws with three.js; this game's character is drawn by the engine).
