# What we learned

We built two Unreal Engine 5.9 web games in December 2026 and put them online: Don't Tip the Raft (this starter's
game) and Orb Garden (a second game, made to test the prompts). An AI helper did the work, on a Windows PC that it
reached over SSH. This page lists what went wrong, with the cause and the fix of each fault. Most of the hours went
here.

The steps for a host are a guide on nano133.com:
[Put an Unreal Engine 5.9 game on the web](https://nano133.com/guides/put-an-unreal-game-on-the-web). The notes for an
AI helper are in [`AGENTS.md`](AGENTS.md).

## The numbers

Measured on one Windows PC and one fast line.

| What | Number |
|---|---|
| A web build (compile, cook and package) | 1,169 to 1,184 seconds: about 20 minutes |
| The package | 55 files, 204 to 214 MB |
| The engine's `.wasm` file | 146.3 MB; 27.0 MB as Brotli |
| The first load of a new browser | 57.4 to 57.8 MB |
| The engine's cover lifts (a desktop, a fast line) | After 5 to 8 seconds |
| The upload of one build to Cloudflare R2 | 73 to 89 seconds |
| A game online, from the first command to the live address | 4 minutes 39 seconds (the upload is in it) |
| The cost at Cloudflare for a small game | $0 a month (Workers Free, and R2's first 10 GB) |

A build is 20 minutes, so a fault that shows only after a build is expensive. The largest lesson is about that:
**put every choice that can be wrong on the side that builds in a second.** The page builds in a second. The engine
does not. Colours, sizes, the direction of a line and the words on the screen belong in the page, or in a number that
the page sends to the game.

## Set up the PC

| What happened | The cause | The fix |
|---|---|---|
| `python` was on the path of a new Windows PC, and it was not Python. | Windows ships a stub at `WindowsApps\python.exe` that opens the Microsoft Store. | Install Python with `winget`. Check `python --version`, not `Get-Command python`. |
| The newest Emscripten did not work. | The engine accepts Emscripten 6.0.10 only. The newest was 7.0.5 on the day of the install. | `emsdk install 6.0.10`, by number. Never `latest`. |
| `emcc.bat --version` failed: no such file. | Emscripten 6 ships `emcc.exe` and `emcc.py`, not a `.bat` file. | Run `emcc.exe`, or read `upstream\emscripten\emscripten-version.txt`. |
| `emcc.exe --version` printed a red PowerShell error with exit code 0. | Windows PowerShell 5.1 turns a program's standard-error text into an error record under `2>&1`. Emscripten prints its first-run line there. | It is not a failure. Judge a native program by its exit code. |
| The engine was not where the scripts looked. | The Launcher of late 2026 installs the engine in the user's own folder (`%USERPROFILE%\Epic Games\UE_5.9`) and keeps no `LauncherInstalled.dat`. | `pc\build.ps1` looks in the user's folder too. |
| The engine's SDK check passed (exit code 0) and checked nothing. | The web platform's files were not installed, so the tool did not know the platform's name. | Read the output, not the exit code. Add the web target platform in the Launcher's Options. |

## Build

| What happened | The cause | The fix |
|---|---|---|
| The editor target did not build. | An open Unreal Editor has Live Coding on, and the build tool refuses to build under it. | Close the editor, or build the game target. |
| The build tool failed on `._MyGame.Build.cs`: "Unexpected character". | macOS `tar` adds a `._name` file for each file with an extended attribute. The build tool reads every `*.cs` file that it finds. | `COPYFILE_DISABLE=1 tar` on the Mac. Delete the stray files on the PC. |
| An editor script could not compile a material. | `-nullrhi` gives the editor no renderer. | `-AllowCommandletRendering`, with no `-nullrhi`. It works over SSH with nobody at the screen. |
| A copy of the package was taken while the build still wrote it. | The SSH connection dropped, and the "exit" line came from the lost connection, not from the build. | Read the build's own log for `BUILD SUCCESSFUL` before any copy. Start a long build so that it does not end with the connection. |
| A PowerShell script on standard input ran only its first lines. | `powershell -Command -` reads line by line. | Copy the script to the PC and run it with `-File`. |
| A build script that worked for the starter built only the starter. | It named its own project and targets. | `pc\build.ps1` takes the one `.uproject` in the folder above it. |

## The renderer

The web target uses the engine's mobile renderer on WebGPU.

| What happened | The cause | The fix |
|---|---|---|
| The sides of every shape away from the sun were black. | The mobile renderer lights with one directional light. A second one does nothing. A sky light did not fill the dark sides either: we do not know why. | A material that asks the engine for no light: three flat tones by the angle to the sun (`NanoToon::Paint` in the plugin). |
| The sun pointed nearly straight down in every build, and every upright side was dark. | `SpawnActor` multiplies the given turn with the light actor's own turn (pitch -46). The game gave -50 and got about -96. | Set the turn again after the spawn. A second helper with no history found it, from the length of the shadows in its own pictures. |
| The first correction of the sun did nothing, and cost a 19-minute build. | `SetActorRotation` ran before the light was movable. The engine refuses such a turn, and a Shipping build prints nothing. | `SetMobility(Movable)` first, then `SetWorldRotation`. Decide before a build what the picture must show, then compare. |
| The character was ink from head to foot. | The hull's triangles went the wrong way round. Our reasoning about the engine's front face was wrong. | One constant on the page, which builds in a second. |
| The view jittered in a camera turn on an iPad. A smaller canvas did not help. | The engine's default (`-WebGPUFrameGate=2`) draws in a timer after the screen's update, and Safari loses some of the pictures. | `-WebGPUFrameGate=1` in the page's `ue-args-ios` setting: the Worker adds it (`IOS_ARGS` in `web/src/worker/game.ts`). It needs no new build. |
| The camera jumped, and a 60 Hz screen got 53 to 54 pictures a second. | The engine takes the screen's rate as its frame cap and sleeps on its own timer, out of step with the screen. | No cap: the page's `ueDisplayHz` reads 0 (`NO_FRAME_CAP` in `web/src/worker/game.ts`), and WebGPU paces the engine. It adds about 60-80 ms of input delay. |
| The picture was soft on a dense screen. | The engine's page draws one pixel for each CSS pixel (`ue-max-dpr` is 1). | The Worker sets `ue-max-dpr` to 2 (`MAX_DPR`). |
| The ink line was two times too wide. | The engine's canvas has the CSS size, not the screen's pixels. The page had multiplied by the device's pixel ratio. | Ask the canvas for its own size. |

## The page and its security policy

| What happened | The cause | The fix |
|---|---|---|
| The engine's cover never lifted under the kit's security policy. | The engine starts its main script from a `blob:` address. | `blob:` in `script-src`. |
| The policy refused one inline style. | The engine's script adds one style rule to the page. | Its hash in `style-src`, and a test that works the hash out again. |
| The A on a controller that closes the Shop also makes the character jump, 8 times of 10. The first check, one press, did not show it. | The page and the engine read the same controller. The page closes the sheet at the press, and the engine hears that press a few frames later, when the line says `sheet=0` already. | The page says `sheet=0` only when the button is up again, and a tenth of a second later (the kit's `gameWaits()`, in `web/src/client/main.ts`). It needs no engine build. Try such a step many times, with short and long presses. |
| A controller's hint shows although a rule of the page hides it. | The kit shows a hint with `!important` and the weight of three classes. | A rule that hides one needs `!important` and more weight (`web/src/client/style.css`, `.shop-pad-close`). |
| A browser test failed on its own `new Function`. | The page's policy refuses text that is made into code, in a test too. | Pass plain values to a real function. |

## The server on your computer

| What happened | The cause | The fix |
|---|---|---|
| The local bucket was empty for `wrangler dev` after a script filled it. | The script used Miniflare's API. Miniflare 5 keeps its files in another place than `wrangler dev`. | Call `wrangler r2 object put --local` for each file (`npm run game`). |
| The local server sent the `.wasm` as gzip. | The local server packs it again. | Nothing. Cloudflare does not do this. |
| The engine's own `serve.py` refused a phone. | It answers only for an IP address, `localhost` or the computer's own name. | `--allow-host <name>`. |
| A server answered 502 with its process alive. | The server was a child of an SSH session that ended. | Start it outside any session (`npm run up` does). |
| Two helpers left two servers of one game, on two ports, with one database. | Nothing said what the next helper does with a server that runs already. | `npm run up` stops the older server first. `npm run down` stops it. |
| A server that was stopped by its port left its parent processes alive. | The process that listens is workerd. Wrangler and npm are above it and do not end with it. | Stop the chain, top first. `npm run down` does that. |
| An SSH forward to the local server gave "Empty reply from server". | It forwarded to `localhost`. On Windows the local server listens on IPv4 only. | Forward to `127.0.0.1`. |

## Online

| What happened | The cause | The fix |
|---|---|---|
| `wrangler deploy` ended with a red ERROR and exit code 1 after it had deployed. | The account had no timed job left (5 cron triggers on Workers Free). The Worker went live; only the timed job did not. | Read the whole output: "partially updated" is not "failed". Write `"crons": []` and deploy again. A late payment then counts only if somebody opens the game within 75 minutes of the order. A game made from an older copy of this starter needs `shop.touch` first: kit 0.33.0 or later, and `web/src/worker/index.ts` as in this starter. |
| `wrangler whoami` ended with exit code 0 when nobody was signed in. | It reports with words, not with its exit code. It also offers `wrangler deploy --temporary`. | Read its words. Never use `--temporary`: it puts the game in an account that is not yours. |
| The bucket showed 0 files five minutes after an upload of 55. | The bucket's counters are late. | Nothing. The live game loads the files. |
| A failed deploy printed the account's id two times. | The id is in the error's address and in its link. | Mask an email address and a 32-digit id before a command's output goes into a file. |
| A browser's own list of loaded files showed 0.2 MB for a load of 57 MB. | The page's service worker loads the big files. | Add the sizes in the live `/wasm-cache.json` (`br`, or `size` when `br` is 0). |

## A model that others copy must be tested as a copy

Three faults showed only when a second game used this starter.

| What happened | The cause | The fix |
|---|---|---|
| The starter's tests could not pass in any game but the starter's. | They named the starter's own game, looks and C++ files. On the starter itself they always passed. | The tests read the game's own names and files. |
| A test's stand-in for the bucket gave 500 on ten of the kit's admin cases. | In an Unreal game's Worker every path outside `/api/` goes to the bucket. | The tests get an empty bucket. |
| A note in these documents said that a sky light fills the dark sides. A helper used it, and a build showed no change. | We named a cause and did not test it. | A note about a fix names only what a build showed. Check a fix in a picture. |

## Not known yet

- A Blueprint-only project. Both games are C++.
- A real controller, and a controller in Safari. The page was checked with a stand-in in Chrome.
- The frame rate, as a number. The raft game plays on a desktop and on a phone.
- Why a sky light does not light a lit material in a web build.
- The upload and the deploy from Windows. Both ran from macOS, with a build that Windows made.
- A person in the creator's place. In every test an AI read the prompts.
