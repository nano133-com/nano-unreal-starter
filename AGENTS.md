# AGENTS.md

Notes for an AI coding assistant (Claude Code, Codex, Cursor, Gemini and others) that helps a creator change this
game. The creator may not be a programmer: explain each change in plain words, and ask before anything that touches
money, sign-in or secrets.

## What this is

An Unreal Engine 5.9.0 game in C++, built for the web (WebAssembly and WebGPU; Epic calls the target Experimental), and
a Cloudflare Worker (TypeScript) with a D1 database and an R2 bucket. The game sells **looks** (cosmetics) for Nano
(XNO) with the nano133 kit, the npm package `@nano133/nanoterra`. The money goes straight from the player's wallet to
the creator's address. The Worker holds **no key**: it only reads the Nano ledger to see that a payment came.

The kit is JavaScript. It runs in the web page, over the engine's canvas. **No part of the kit is in the C++, and none
may be copied there.**

| Path | What |
|---|---|
| `Plugins/NanoPage/` | The plugin: the game's half of the bridge (`NanoPage.h`), the component that draws the player's Nanoterra character (`NanoBodyComponent.h`, `NanoSkin.h`), the toon look (`NanoToon.h`), and two materials in `Content/Materials`. A game uses it; a game seldom changes it. |
| `Source/NanoStarter/` | The example game. `RaftGameMode.cpp` installs the bridge, reads the page's line and tells the page; `RaftLook.cpp` is the words of the line; `RaftCharacter.cpp` holds the body component and the hats; `RaftTuning.h` is every number. Safe to change. |
| `Config/` | The project's settings. `DefaultGame.ini` names what the cook must take (`+DirectoriesToAlwaysCook`): the plugin's materials are loaded by name, so only this line gets them into a build. |
| `pc/` | `build.ps1` (the builds), `setup.ps1` (the programs), `ssh.ps1` (optional: SSH for a helper on another computer). |
| `web/` | The Worker and the page's shop. Its own README says how it fits together. |
| `web/looks.json` | The looks: `id`, `name`, `priceUsd`, `change` (`body`, optional `hat` and `hatColor`). A hat is one of the kit's four words: `cap`, `beanie`, `crown`, `tophat`. |
| `web/src/client/` | The page: `main.ts` (the keys over the canvas, the sheets), `pad.ts` (a game controller on those keys and sheets), `bridge.ts` (the reader of the one line that is this game's own, `round`), `body.ts` (starts the kit's character with the two numbers for this game's hats), `admin.ts` (the admin's panel). The page's half of the bridge is the kit's (`@nano133/nanoterra/engine`, `/engine/body`): see "The bridge". |
| `web/src/worker/` | The server. See "Never change". The shop, both sign-ins and the admin **are the package's**: these files only set them up on this game's tables and settings. |
| `web/src/shared/` | Code for both sides: the looks and the line of state (`looks.ts`), the game's name and its switch for the character (`game.ts`), the security headers (`security.ts`), the passkey scheme (`scheme.ts`: the owner's passkeys for `/admin`; set the game's own domain in it once, before the first passkey, then never edit it). |
| `web/migrations/` | The database tables. Add a new numbered file; never edit an applied one. |
| `Packaged/` | The engine's web package (a build result). Never commit it: its page files are Epic's. |

## How to work

There are two builds, and they are very different in cost. **Know which one a change needs before you start.**

| A change to | Needs | Time |
|---|---|---|
| `web/` only (a price, a colour, a sheet, the Worker) | `npm run check` in `web/`, then `npm run deploy` | Seconds |
| C++ (`Source/`, `Plugins/`) | `pc\build.ps1 -Step game` first, then `-Step web`, then `npm run game` in `web/` | 2 minutes, then 20 to 30 minutes |
| A material (`Plugins/NanoPage/Scripts/make_materials.py`) | `pc\build.ps1 -Step materials`, then the C++ row | 2 to 6 minutes more |

```powershell
# On the Windows computer, in the project's folder:
powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step verify     # does the engine see Emscripten 6.0.10?
powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step game       # compile for Windows (MSVC). A fast check of the C++.
powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step web        # build, cook and package for the web: into Packaged\Wasm
```

```sh
# In web/:
npm install
npm run game       # Packaged/Wasm into the local bucket
npm run up         # the game's server, as a process of its own: it prints the address (http://127.0.0.1:8787)
npm run down       # stops it
npm run check      # typecheck + tests + build: run it before a push or a deploy. About 1 to 3 minutes: the tests are most of it.
npm run player -- --all   # a signed-in test player in the LOCAL database who owns every look (see "Try a look" in web/README.md)
```

- **Compile for Windows before every web build.** The same C++ compiles in 2 minutes with MSVC, and most mistakes show
  there. A web build that fails after 20 minutes is the dearest way to find a missing include.
- **Read a build's output, not only its exit code.** The engine's SDK check exits 0 when it checked nothing.
  `pc\build.ps1` prints the engine's folder (`engine:`), the file with the whole output (`log:`) and the last 40
  lines. Search the log file for `Error:` and `Warning:`.
- **Three warnings of a web build are known and did no harm** on the computer that built this starter: `em++` about
  `-pthread` with `ALLOW_MEMORY_GROWTH`, `UTS: Timed out waiting for the Unreal Trace Server`, and
  `Plugin 'Fab' does not list plugin 'ToolsetRegistry'`. Any other warning is worth a look.
- A game's build files are about 7 GB (`Intermediate`, `Binaries`, `Saved`). Check the drive's free space before a
  game's first web build: 10 GB or more.
- The compile for Windows starts the engine's build helper, which listens on a port of the computer while it runs
  (`UbaServer - Listening on 0.0.0.0:1345`). `-Step verify` makes a `Packaged\logs` folder where it runs.
- **Put a choice that can be wrong on the side that builds in seconds.** A scale, a colour, a direction or a text
  belongs in `web/` when it can be there.
- The editor target does not build while the Unreal Editor is open. `-Step editor`, `-Step materials` and `-Step web`
  all build it: the cook of a web build runs the editor's own program.
- The first web build writes in the project: an Android section in `Config/DefaultEngine.ini` (the engine adds it; it
  holds a `SecurityToken` for a tool that a web game never uses), `Content/Collections`, `Content/Developers` and
  `Build/Wasm`. It also writes `Packaged/Wasm-Debug`, a `Play_<game>.bat`, `play-<game>.sh`, `serve.py` and
  `Wasm.lock` beside the package, and `Binaries` and `Intermediate` inside `Plugins/NanoPage`. It writes the whole of
  `Config/DefaultEngine.ini` again with Windows line ends, so a compare shows every line changed. Leave them, and tell
  the creator. A scan for secrets finds the `SecurityToken` line, and the public
  test numbers in `web/src/worker/warm.ts`: neither is a secret.
- Run `npm run check` before a web build, not after: it needs no engine build, and it finds a wrong word in minutes.
- **One server, started with `npm run up`.** It keeps running after you answer the creator, and the next helper stops
  it or starts it again with the same two commands. Start it again after `npm run check` or `npm run build`. Do not
  start a second one beside it (`web/README.md`, "Run it on this computer"). "One server" means one at a time:
  `npm run up` after a later build of the web side (a changed switch, new pictures) replaces the server, and that is
  right. A second server beside the first is what is wrong.
- **Run the check again after new files in `web/public`.** `test/listing.test.ts` reads the listing's two pictures: a
  check that ran before the pictures were made did not check them.
- **A web build's log stands still for 12 to 18 minutes,** from the editor's link to the end, while the game compiles
  and links for the web (`em++`, `wasm-opt`). The build did not stop: the process list shows `em++`. Wait for
  `BUILD SUCCESSFUL` or `BUILD FAILED` in the log file.
- Emscripten must be 6.0.10 exactly. Never run `emsdk install latest`.
- On Windows, git can give every file of a clone Windows line ends (`core.autocrlf`), while the game's own files
  have others. The tests and the builds pass with both. A script that edits a file must know both: a search for two
  lines joined by one line feed finds nothing in such a file.
- A file copied from a Mac with `tar` brings `._name` files, and the engine's build tool fails on them
  (`COPYFILE_DISABLE=1 tar --exclude '._*'`).
- Local secrets go in `web/.dev.vars`. Git ignores it.
- Phones come first: make a layout for a phone (portrait and landscape), then a tablet, then a computer.

## Tests

Write a test only when a fault can lose money, lose a player's progress, or open an account. A look, a layout, words,
a sound or a new feature gets no test: play the game and look.

- Before a push or a deploy: `npm run check` in `web/`, then play the path that you changed, one time.
- Add no gate and no browser test script. At most, keep one short script that plays the game.
- After a change to money, sign-in or saved data, one fresh reviewer (a person, or an assistant that did not write the
  change) reads the diff.
- Never delete or weaken a money, sign-in, wallet-key or saved-data test to make a change pass. That holds for a test
  that you add, and for these in `web/test` (with `helpers.ts` and `wallet.ts`):
  - all of `kit.test.ts`, `api.test.ts` and `admin.test.ts` (payments, late payments, owned looks, sessions, and who
    opens `/admin`);
  - all of `purchases.test.ts` (a payment is found after the buyer closed the page; a new migration keeps every
    purchase);
  - all of `nanoterra.test.ts` (Sign in from Nanoterra) and `scheme.test.ts` (the address that a passkey gives; write
    new vectors only when you put your own domain in the scheme, once, before the first passkey);
  - in `page.test.ts`, the cases on the security policy, the security headers and the `/admin` page;
  - in `listing.test.ts`, the cases on the security headers, the creator's address and test mode.
- A change that breaks a test that guards none of the three: delete that test, do not repair it. The other cases of
  `page.test.ts` and `listing.test.ts` (game files, the line of state, the pictures) are of this kind.

## In a game of your own

A creator's own game takes three folders of this repository: `Plugins/NanoPage`, `pc` and `web`. It does not take
`Source/NanoStarter`: that is the example, and a model to read.

- **What the game's project files need:** `NanoPage` in the `.uproject`, two times (`Plugins`, with `Enabled`, and the
  module's `AdditionalDependencies`), `NanoPage` in the module names of the game's `Build.cs`, and the line in
  `Config/DefaultGame.ini` that cooks `/NanoPage/Materials`. `ProceduralMeshComponent` is the plugin's own need and the
  plugin names it: a game adds it only when its own C++ uses a procedural mesh. (The starter's own `.uproject` has the
  line: its game does not need it either.) The engine's `BasicShapeMaterial` is a lit material.
- **The class that reads the page's line must tick in a pause** (`PrimaryActorTick.bTickEvenWhenPaused = true`, as in
  `RaftGameMode.cpp`). The game pauses while a sheet is open (`sheet=1`). A class that does not tick in a pause never
  hears `sheet=0`, and the game never starts again.
- **The tests name no game.** They read the game's name from `web/src/shared/game.ts`, the looks from
  `web/looks.json`, and the game's C++ from every `.cpp` and `.h` file under `Source/`. So they pass in a game of any
  name with no change to a test. When a money or sign-in test fails after a copy, the game is wrong, not the test.
- **What the tests ask of the game's C++:** that it reads the four words of the page's line (`body`, `hat`, `hatcolor`,
  `sheet`) and knows the four hat words; that it tells the page what it shows, as
  `"worn body=%s hat=%s hatcolor=%s sheet=%d"`; and that the page has a reader (`onGame`) for each line that the C++
  tells, and for no other. The readers are the kit's own (`onWorn`, `onBody`: the test reads them from the package's
  source in `node_modules`) and the ones in `web/src/client/bridge.ts`. The test takes every
  `TEXT("name key=value ...")` in the game's C++ for a line that the game tells: do not write a log line of that
  shape. These cases only read
  the source: when your game works and one of them fails, delete that case ("Tests").
- **The `round` line is the raft game's own** (`result`, `seconds`, `crates`). Write the game's own line and its own
  reader in `bridge.ts`, or take both out.
  Keep `result=1` as "won": the page's `main.ts` reads it (the character waves).
- **The names to set:** `web/README.md`, "Put it online". The database's id stays as it is until the game goes online.
- **The character:** a game with its own character says `character: "own"` in `web/src/shared/game.ts`. The web target
  lights with one directional light, so a lit material is dark on the sides away from the sun. Look at the game's
  materials BEFORE the web build: when the character uses a lit material, tell the creator then, and offer the
  plugin's toon material (`NanoToon.h`), which asks the engine for no light. To find it out after the build costs a
  second build.
- **The sun's real turn.** A directional light actor has a turn of its own (pitch -46), and `SpawnActor` multiplies
  the turn that you give with it. A sun spawned at pitch -50 points nearly straight down, and then every upright
  side is dark. Set the turn again after the spawn, as `RaftGameMode.cpp` does: make the light movable first
  (`SetMobility`), then `SetWorldRotation` on the light's component. The engine refuses to turn a light that is not
  movable, and in a Shipping build it says nothing. Give the toon material the same turn. Check it in a picture: a sun
  at pitch -50 gives shadows nearly as long as the things are tall. A light that the editor placed in a map does not
  have this fault.
- **Things that are black on the side away from the sun.** In a web build every lit material (the engine's
  `BasicShapeMaterial` too) is black on the side away from the sun, also when the sun's turn is right. **A sky light
  does not fix it.** `RaftGameMode.cpp` spawns one (`ASkyLight`, movable), and a game that copied those lines into its
  scene saw no change in its web build (Chrome 158, WebGPU). What is shown to work is the plugin's toon material
  (`NanoToon::Paint`, as `RaftShapes::PaintToon` uses it): it asks the engine for no light, and it gives the dark side
  a tone of its own. The starter's crates and its character have it, and so they are never black. Look at the game's
  materials before the web build. Tell the creator, and offer the toon material for the things that are lit: after
  the build it costs a second build.
- **A fix from these notes is not a promise.** After the build, look at it in a picture, and tell the creator if it
  worked.
- **The pictures of the listing** (`web/public/art/wide.jpg`, `tall.jpg`) are the starter's own game. Make the game's
  own before the game goes to Nanoterra. The camera is behind the player: press S for a moment, and the character
  faces the camera. Lines that the engine itself draws (a score, a clock) stay in a picture of the canvas. They are
  fine when they name no price.

## The bridge: how to add a fact

One line each way, never a command. Do not write `EM_ASM` or any JavaScript in the game's C++: the plugin has the only
block, and one comma outside a parenthesis in such a block breaks the build.

**The two halves.** The game's half is the plugin (`Plugins/NanoPage`, C++). The page's half is the kit's (at this
path since its 0.25.0): `tellGame`, `stateLine`, `onGame`, `onWorn`, `onBody`, `whenGameIsThere` and `holdPointer` come from
`@nano133/nanoterra/engine`, and the player's character (`startBody`) from `@nano133/nanoterra/engine/body`. Do not
copy that code into the game: use it from the package. Three files of `web/` keep what is the game's own:
`src/shared/looks.ts` (the line: the kit's words, then the game's), `src/client/bridge.ts` (the readers of the
game's own lines) and `src/client/body.ts` (the two numbers for the hats). A game that was made from this starter
before 2026-12-13 has its own copies of the kit's code in `body.ts`, `src/shared/body-bytes.ts` and
`src/shared/line.ts`. They speak to the same plugin and still work. The move to the kit's paths changes `web/`
only: no engine build.

**The page tells the game** (how things look, or that a sheet is open):

1. Add the word to the line in `web/src/shared/looks.ts` (`stateLine`), as `key=value` with no space in the value:
   after the kit's four words of a look, as the comment there shows. The whole line is at most 255 characters.
2. Read it in `Source/NanoStarter/RaftLook.cpp` with `NanoPage::Word`, `NanoPage::Color` or `NanoPage::Flag`.
3. Add it to `FRaftLook::Told()`, so the game says back what it shows. A test of the old line in
   `web/test/page.test.ts` then fails: delete that test ("Tests").

**The game tells the page** (a fact that already happened):

1. In C++: `NanoPage::Tell(FString::Printf(TEXT("score points=%d"), Points));` A name, then words of `key=value`.
   Printable ASCII, at most 200 characters.
2. In `web/src/client/bridge.ts`, with the kit's `onGame` and `readWhole`:
   `onGame("score", (w) => ({ points: readWhole(w.points) }), heard)`.

The rules, which are about money and fairness:

- **Nothing that the page says may change a rule, a score, a speed or a collider.** A player can type any line into the
  browser's console. A look is display only.
- **The pause is the one thing that the line changes** (`sheet=1` pauses the game). So a player can pause a timed
  round from the console. That is why a time or a score of the game is for the player's own screen only: never send
  one to a server as a fact.
- **Never give a sale, a prize or a score on a line of the game alone.** A player can make any `nano-game` event in the
  console. What a player owns comes from the server (`/api/me`), and only a paid order gives a look.
- **Neither side waits for the other.** The game thread is a Worker in the browser. A call that waits across the two
  threads stops the game. Keep the buffers and flags of `NanoPage.cpp` as they are.
- The engine's own `window.ueExec` runs any console command, and Epic leaves it out of a Shipping build. Do not use it
  and do not add a channel like it.

## A game controller

Two programs read the same controller: the engine in play, and the page (the kit's `listenPad`, `web/src/client/pad.ts`)
for its keys and its sheets.

- **In the game**, use the engine's own input. `RaftCharacter.cpp` maps it with Enhanced Input: `EKeys::Gamepad_LeftX`
  and `Gamepad_LeftY` walk, `Gamepad_RightX` and `Gamepad_RightY` turn the camera, `Gamepad_FaceButton_Bottom` jumps
  (A on an Xbox pad, the cross on a PlayStation one).
- **While the page's line says `sheet=1`, act on no button and no stick.** The engine still reads the controller then:
  the player moves the focus with it. The starter pauses the game (`SetGamePaused` in `RaftGameMode.cpp`), and a
  paused game hears no action.
- **The press that closes a sheet is not the game's.** The engine hears it too, a few frames after the page. So the
  page says `sheet=0` only when the button is up again, and a tenth of a second later (the kit's `gameWaits()`, which
  `main.ts` sends to the game). The game needs no check of its own. Keep it: without it, 8 of 10 presses of A on the
  Shop's close key also made the character jump; with it, none of 8.
- **`Start` is the page's.** It opens the keys at the top, and the game waits (`sheet=1`). Give it no use in the game.
- **A screen that you add over the game is a sheet too.** Call `sheetOpened({ root, back })` of
  `@nano133/nanoterra/input` when it shows, and the function that it gives when it goes. Then a controller moves in
  it, B closes it, and the game waits: the page counts the sheets (`sheetsOpen`), and no flag of yours is needed.
- A browser shows a controller to a page only after a press on it. Say "press a button", never "move the stick".

## The player's character

`UNanoBodyComponent` on the player's actor draws the kit's character: the body that a player has on Nanoterra, or the
kit's first body. The page builds it with the kit's own code (`startBody` of `@nano133/nanoterra/engine/body`, which
`web/src/client/body.ts` starts) and sends the shapes once and a pose each frame; the component draws them and tells
the page how the actor moves.

- Place the component at the actor's feet. Set `Height` in centimetres.
- `OnBody` fires when a body arrives or goes: hide or show the game's own character there.
- **Set the component's place, `Height`, `SunTurn` and `OnBody` before `Super::BeginPlay()`,** as `RaftCharacter.cpp`
  does. A body that the page gave before the actor began arrives inside that call.
- `Head()` is the head's frame: attach a hat to it. A game with hats moves the hat's root to `Head()` when a body
  arrives, and back to its own head when the body goes.
- **A hat's size and height on the kit's head are two numbers on the page:** `HAT_SCALE` and `HAT_LIFT` in
  `web/src/client/body.ts`. They fit the starter's own hats (made for a head 68 cm wide). A game with other hats
  changes them. It is a change of the web side: no engine build. Look at each hat in a picture. `HAT_SCALE` is the
  kit's head width over the width of the head that the game's hats are made for. `HAT_LIFT` goes from the middle of
  the kit's head up to the place that is height 0 for the game's hats (the starter's: the flat top of its head).
- **A game can have both** its own character and the kit's: the component on the player's actor, the game's own
  character hidden while a body is there, and the ONE switch (`character` in `web/src/shared/game.ts`) says which.
- To see it on a computer where nobody can sign in: `#record=2359296,1642` at the end of the game's address shows a
  Nanoterra player's own character (in test mode only), and `window.nanoPage.body(new Uint8Array(0))` in the browser's
  console takes the body away, so the game's own character must show again. That record's character has the shape
  and the hair of the kit's first body. The difference to look for is the shirt: its own blue, where the first body
  wears the free look's colour.
- A game needs no `Tones` and no `SetMotion` call, though `RaftCharacter.cpp` has both: the component's own tones
  are the same numbers, and with no `SetMotion` it reads how the actor moves.
- **The body is display only.** Never give a body a different collider, mass, jump or reach.
- The toon material asks the engine for no light: the web target lights with one directional light only, and the sides
  away from it would be black. Give the component the turn of the game's sun (`SunTurn`).

## Rules for looks

- Keep one free look (`priceUsd: 0`). Its colour is what the character has from the first second, because the page
  sends it as soon as it loads: in a game with its own character, make it the character's own colour.
- A look only changes how the character looks.
- A price is US dollars in `looks.json`. The server sets the Nano amount at the moment of the order, and the page shows
  what the server said. Amounts are text and BigInt, never a floating-point number.
- **The hat words are a closed list of the kit: `cap`, `beanie`, `crown`, `tophat`.** `looks.json` takes no other word
  (`checkLooks` of `@nano133/nanoterra/looks` refuses it), and a game cannot add one. The game's C++ decides what shape
  each word builds (`RaftCharacter.cpp`), so a "wizard hat" can be the shape that this game builds for `tophat`. A new
  shape needs a new engine build. A new colour or price does not. The admin's Looks tab draws the kit's own flat hat.
- The admin's Looks tab never writes: "Copy for my AI" gives a text, and the change to `looks.json` is yours to make.

## Never change (ask the creator first, and say why it is a risk)

1. **No key on the server.** Never ask the creator for a seed, secret words or a private key, and never write code
   that takes one. The game needs only a public `nano_` address (`RECEIVE_ADDRESS`).
2. **Secrets** (`NANOTERRA_SECRET`, `TURNSTILE_SECRET`, `NODE_API_KEY`) go in Cloudflare with
   `npx wrangler secret put`, or in `web/.dev.vars` on this computer. Never in `wrangler.jsonc`, a source file, a
   commit or a chat. `.dev.vars`, `.env` and `.wrangler` stay in `.gitignore`. "Connect my game" keeps the Nanoterra
   secret in D1 (`meta`, row `nanoterra-pair`): never print or show that row, never log `env` after `withNanoterraPair`,
   and keep that call before anything that reads the two settings (`web/src/worker/index.ts`).
3. **The shop, the two sign-ins and the admin are the package's.** Use them from `@nano133/nanoterra`. Do not copy
   their code into the game, do not loosen their limits, and do not use the older package `@nano133/checkout`.
4. **The admin's guard.** Only the owner, signed in from `/admin`, reads or changes anything under `/api/admin`: with the wallet of
   `RECEIVE_ADDRESS`, with a passkey that this wallet linked, or with "Continue with Nanoterra" (it trusts Nanoterra with `/admin`, never with
   money; an owner who does not want it takes the `nanoterra` line out of `adminSigninOf`). A player's login is never an admin login, the owner's
   own included, and a player's sign-in from Nanoterra neither. `web/src/worker/index.ts` asks the admin's sign-in before `nanoterraConnect`.
5. **The two security policies.** The engine's page needs `blob:`, WebAssembly and Workers; the admin's page gets none
   of them. Do not merge the two, and do not add `'unsafe-inline'` or `'unsafe-eval'` to either.
6. **The isolation headers** (`Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`): without them the engine
   does not start.
7. **Test mode.** Do not change `TEST_MODE` or `RECEIVE_ADDRESS` unless the creator asks for exactly that.
8. **The money, sign-in, wallet-key and saved-data tests.** Never delete or weaken one to make a change pass
   ("Tests", above). The kit's
   conformance suites are the kit's rules; when one fails, the game is wrong.
9. **Applied migrations.** Add a new file; never edit one that a live database has.

## Online

`web/README.md`, "Put it online". In short: the engine's package goes into the bucket under a build name
(`npm run game -- --remote --build <name>`), `GAME_BUILD` names the build that players get, and `npm run deploy` puts
the Worker and new tables online. Ask the creator before the game goes online the first time (one yes covers the bucket, the database, the upload and
the deploy) and before `TEST_MODE` goes off. Do not copy a newer file of this starter over a game's own file for it.

- **The game goes into the creator's own Cloudflare account, never another.** When nobody is signed in,
  `npx wrangler whoami` ends with exit code 0 and says "You are not authenticated", and wrangler offers
  `deploy --temporary` (a temporary account). Never use it. If the creator cannot press Allow in a browser now, stop
  there, say what is ready, and say that nothing is online.
- **The git history's name and email.** If git has none and the creator does not know what to give, write a name with
  no person in it (`<Game> owner`) and a made-up address that ends in `.invalid`, for this game only
  (`git config` with no `--global`). Tell the creator.
- **Use the game's `.gitignore` as it is.** Add only what is missing for the build folders and the secret files.
- **A search for secrets finds many lines that are none:** names of settings, comments, and the keys and tokens that
  `web/test` and `web/scripts/test-player.mjs` make new at each run. Read each hit. A real secret is a value that
  opens an account or a wallet.
- **A missing program** (`gh` for the GitHub copy): ask the creator before you install it.
- **A game's own `web/README.md` can be an older copy** of this starter's. For "Put it online", read this starter's
  newest one too. Read it on the web, or clone the starter into a temporary folder outside the game: never into the
  game's folder.
- **The admin's key for a late payment** is "Check payments", in the Sales tab (kit 0.21.0 and later). A game on an
  older kit shows "Check payments now", under Orders. Say the name that the game's own admin shows.
- **A game that updates its kit to 0.21** (the admin prompt does it): `npm install @nano133/nanoterra@^0.21.0` gives
  the newest 0.21, which can be newer than this starter's. That is right. The CHANGELOG's list "What a game must
  change" starts with "update and deploy": a game that is not online does not deploy. To see if the game changed one
  of the admin's four files, compare it with this starter's file from the commit before "The kit's 0.21.0"
  (`git log --oneline -- web/src/client/admin.ts`). The game's own `web/README.md` and the comment above `crons` in
  its `wrangler.jsonc` keep the old names (Overview, Cosmetics, the Shelf, Orders, "Check payments now") until someone
  copies this starter's newer text: name that to the creator as an extra.
- **In a shell with no keyboard, wrangler answers its own questions** (no for each `create`, yes for the tables).
  Read each answer in the output. Mask an email address and a 32-digit id in every output that you keep: a failed
  deploy prints the account's id too.
