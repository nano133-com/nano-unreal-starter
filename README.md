# nano133 Unreal starter

A small Unreal Engine 5.9 web game that sells looks (cosmetics) for Nano (XNO) with the nano133 kit
([`@nano133/nanoterra`](https://www.npmjs.com/package/@nano133/nanoterra)). It is the model for the Unreal game prompts
on [nano133.com](https://nano133.com/build), as the [nano133 game starter](https://github.com/nano133-com/nano-game-starter)
is the model for the three.js prompts.

The money goes straight from the player's wallet to the creator's address. No server holds a key. nano133 takes no cut.

**A live game of ours on this engine:** [Rumble Raft](https://rumbleraft.party). It uses the same kit and takes real Nano.

**What it is good for today:** a C++ project on Unreal Engine 5.9.0, built for the web on Windows. Epic calls the web
target Experimental. A Blueprint-only project, another engine version and a build on macOS or Linux are not tested.

**A game controller** was checked with a stand-in (a script in place of the browser's pad) in Chrome 159 on a Mac,
with this starter's own web build. Not checked: Safari, and a real controller.

**What went wrong while we built it, and each fix:** [`LEARNED.md`](LEARNED.md).

## How it fits together

In a web build the game is a canvas inside a web page. The nano133 kit is JavaScript, and it runs in that page, over
the canvas. The game and the page tell each other a few facts, and no more.

```
the browser
  the page (Epic's own, from the build)
    the canvas            Unreal Engine: the game (WebAssembly, WebGPU)
    over the canvas       the kit: the Looks sheet, the pay sheet, the sign-in sheet   (web/src/client)
    between them          one line each way        (the game's half: Plugins/NanoPage; the page's half: the kit)

Cloudflare
  a Worker                serves the build from a bucket (R2), with the headers that the engine needs
                          the kit's shop, sign-in and admin on a database (D1)          (web/src/worker)
```

| Folder | What | For your own game |
|---|---|---|
| `Plugins/NanoPage` | An Unreal plugin: the game's half of the bridge, the component that draws the player's Nanoterra character, and its two materials | Copy the folder into your project |
| `web/` | The Cloudflare Worker, and the kit's shop over the engine's page | Copy the folder; set its names |
| `Source/NanoStarter` | The example game: a raft that tilts under every weight. Push the crates off. | Read how it uses the plugin. Do not copy it. |
| `pc/` | The build scripts for a Windows computer | Use them as they are |

## The bridge: one line each way

```cpp
// The game, once, when it starts (the starter: its game mode's InitGame):
NanoPage::Install();

// The game, each frame: the page's newest line.
FString Line;
if (NanoPage::Poll(Line)) { /* "body=ff8a3d hat=cap sheet=0": NanoPage::Color, Word, Flag read one word each */ }

// The game, when something happened:
NanoPage::Tell(TEXT("round result=1 seconds=12.5"));
```

```ts
// The page. Its half of the bridge is the kit's: import { tellGame, onGame } from "@nano133/nanoterra/engine".
tellGame("body=ff8a3d hat=cap sheet=0");
onGame("round", (w) => ({ result: Number(w.result) }), (round) => { /* show it */ });
```

Two rules keep this safe, and the code comments say why:

- **The page tells the game only how things look.** A player can type any line into the browser's console. So no word
  of a line may change a rule, a score or a speed.
- **The game tells the page only what already happened, for the page to show.** A player can make any event in the
  console too. So the server never gives a sale, a prize or a score for a line alone.

The game thread is a Worker in the browser, and the page is on the main thread. A call that waits across the two stops
the game. So each side writes into a buffer in the game's memory and sets a flag, and the other side reads it.

**A game controller** works. In play the engine reads it (Enhanced Input, `RaftCharacter.cpp`: the left stick walks,
the right stick turns the camera, A jumps). On the page the kit reads it (`web/src/client/pad.ts`): Start opens the
keys at the top and the game waits, the D-pad or the left stick moves along them, A presses one, and B goes back, in
the shop and the sign-in too. The press that closes a sheet does not act in the game: the page says `sheet=0` when the
button is up again (`AGENTS.md`, "A game controller").

**Where each half is.** The game's half is this repository's plugin, `Plugins/NanoPage` (C++). The page's half is in
the kit (this path since its 0.25.0): `@nano133/nanoterra/engine` (the lines) and `@nano133/nanoterra/engine/body` (the player's
character). `web/src/client/main.ts` shows how a page uses both. The kit's README has a part for it, "An Unreal
Engine web game".

## The player's character

A player who arrives from [Nanoterra](https://nanoterra.party) brings a character. The kit builds that character in the
page (its own three.js code, never copied into the game) and sends the shapes as bytes and a pose each frame. The game
draws them:

```cpp
// On the player's actor. Its place is at the feet.
NanoBody = CreateDefaultSubobject<UNanoBodyComponent>(TEXT("NanoBody"));
NanoBody->SetupAttachment(GetCapsuleComponent());
NanoBody->Height = 180.f;   // centimetres, for the kit's first body
```

`NanoBody->Head()` is the frame of the head, for a hat. The body is a drawing only: it has no collision, and every body
plays the same.

## What you need

- A Windows 10 or 11 computer with a solid-state drive. A mid-range gaming PC of 2020 is enough. The engine, Visual
  Studio and Emscripten take about 80 GB together. After them, each game takes about 8 GB more for its build files:
  have 10 GB free or more before a game's first web build.
- Unreal Engine 5.9.0 from the Epic Games Launcher, **with the web target platform added in the engine's Options**.
- Visual Studio 2022 with the C++ game workloads, and Emscripten 6.0.10 exactly. `pc\setup.ps1` installs both.
- Node.js 22.19 or later, for `web/` (tested with Node.js 24). Emscripten brings one and puts it on the path.
- A free Cloudflare account, when the game goes online.
- A browser with WebGPU (Chrome, Edge, Safari 26).

## Build and run

On the Windows computer, in the project's folder:

```powershell
powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step verify   # does the engine see Emscripten?
powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step game     # compile for Windows: about 2 minutes. A fast check of the C++.
powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step web      # build, cook and package for the web: 20 to 30 minutes
```

The web package is the folder `Packaged\Wasm`. Three things about the web step are good to know before the first one:

- It compiles the editor target too, so close the Unreal Editor first.
- The first one writes in the project: the engine adds an Android section to `Config\DefaultEngine.ini`, and it makes
  `Content\Collections`, `Content\Developers` and `Build\Wasm`. They are the engine's. Leave them.
- It leaves about 7 GB of build files in `Intermediate`, `Binaries` and `Saved`. Git ignores them.

Then, in `web\`:

```sh
npm install
npm run game     # puts Packaged/Wasm into the bucket on this computer
npm run up       # starts the game's server and keeps it running: http://localhost:8787 (it prints http://127.0.0.1:8787)
npm run down     # stops it
npm run player -- --all   # optional: a signed-in test player on this computer, to see a look on the character
```

`npm install` prints two notes that need no action: that two or three packages have install scripts (esbuild and
workerd, the tools of the local server, and on a Mac fsevents; a newer npm says "not yet covered by allowScripts"),
and a count of known faults in build tools. Do not run `npm audit fix`: it changes the
versions that the tests ran with.

`web/README.md` says how the web side works, and how the game goes online.

## What the web target cannot do today (Unreal Engine 5.9.0)

- It lights with one directional light (the mobile renderer). The plugin's toon material asks the engine for no light.
- Only the editor can make a material. `pc\build.ps1 -Step materials` runs the editor with no window, and the two
  material files are in the repository, so a build needs this step only after a change to the script.
- The `.wasm` file is about 146 MB (27 MB as Brotli). That is over the limit of a Worker's static files, so the build is
  served from a bucket.
- A page must be cross-origin isolated (two headers) or the engine does not start. The Worker sends them.

## An older copy of this starter

A game made from an older copy of this starter does not get new tool versions by itself. Vite 8.3.0 to 8.3.6 has a
critical fault in its development server ([GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)). In `web/`, run this line, then
`npm run check`, then deploy:

```sh
npm install -D --save-exact vite@8.3.8 wrangler@4.177.0 miniflare@5.20261217.1 @cloudflare/workers-types@5.20261217.1
```

Wrangler 4.177.0 needs Node 22.19 or newer.

## Licence

MIT, for everything in this repository. Unreal Engine is Epic's, under Epic's own licence: no file of the engine is
here, and a packaged build (`Packaged/`) is never committed.
