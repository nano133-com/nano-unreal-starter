// A game controller (a pad) on the page's own keys and sheets, with the kit's `listenPad`. In play the engine reads the
// controller, not the page (Enhanced Input; RaftCharacter.cpp). While a sheet is open the game waits.
//
//   In the game      The left stick walks, the right stick turns the camera, and A jumps (RaftCharacter.cpp).
//   At any time      Start opens the keys at the top (Shop, Sign in), and the game waits. B or Start closes them.
//   In a sheet       The D-pad or the left stick moves the focus, A presses the key, B goes back. The kit does this for its own
//                    sheets and for the ones that the page names with `sheetOpened`: these keys, and the account menu (main.ts).
//
// The buttons are named by their place: "South" is A on an Xbox pad, "East" is B.

import { listenPad, onSheets, padHint, sheetOpened, sheetsOpen } from "@nano133/nanoterra/input";

export type PadHooks = {
  /** The keys at the top of the screen, and the one that has the focus first. */
  bar: HTMLElement;
  first: HTMLElement;
  /** The keys closed: anything that hangs under them goes too. */
  closed(): void;
};

/** The answer closes the keys. */
export function mountPad(hooks: PadHooks): () => void {
  const page = document.documentElement.dataset;
  let done: (() => void) | null = null;

  // Start's picture beside the keys that it opens; while they are open, B's picture and its word. They show only while
  // the controller is the last input (the kit's input/style.css).
  const openHint = padHint("Start");
  const closeHint = padHint("East", "Close");
  openHint.classList.add("shop-pad-open");
  closeHint.classList.add("shop-pad-close");
  hooks.bar.prepend(openHint, closeHint);

  function closeBar() {
    if (!done) return;
    const end = done;
    done = null;
    delete page.bar;
    hooks.closed();
    // The focus leaves the keys, so that the keyboard's space bar is the game's again.
    if (document.activeElement instanceof HTMLElement && hooks.bar.contains(document.activeElement)) document.activeElement.blur();
    end();
  }
  function openBar() {
    if (done) return;
    page.bar = "1";
    done = sheetOpened({ root: hooks.bar, back: closeBar });
    hooks.first.focus();
  }
  // A finger on the game closes the keys too, or the game would wait for a press on the controller.
  window.addEventListener("pointerdown", (e) => e.target instanceof HTMLCanvasElement && closeBar(), true);

  listenPad((button) => {
    // Under the engine's loading cover the keys do not show (style.css).
    if (button === "Start" && document.body.dataset.cover === "lifted") openBar();
  });
  return closeBar;
}

/** How long the engine may take to hear a press that the page has heard already, in milliseconds. */
const ENGINE_LATE = 100;
/** A button that never goes up (a broken trigger) must not hold the game for ever. */
const LONGEST_WAIT = 2000;

/**
 * Says whether the game waits, and calls `changed` when that may be another answer: a sheet opened or closed. The page and the engine read the same
 * controller, so the press that closes a sheet reaches the engine too, a few frames later: the A on the Shop's close key made the character jump. So
 * after such a press the game waits until the button is up, and ENGINE_LATE more. After a finger or a key it goes on at once.
 */
export function watchSheets(changed: () => void): () => boolean {
  let waits = false;
  const buttons = () => navigator.getGamepads().flatMap((pad) => pad?.buttons.map((b, i) => (b.pressed ? `${pad.index}/${i}` : "")) ?? []);
  onSheets(() => {
    if (sheetsOpen() > 0) {
      waits = true;
      return changed();
    }
    const held = buttons().filter(Boolean);
    const closed = performance.now();
    let up = held.length ? 0 : closed - ENGINE_LATE;
    const look = () => {
      // Another sheet opened: its own close looks again.
      if (sheetsOpen() > 0) return;
      const now = performance.now();
      if (!up && !buttons().some((b) => held.includes(b))) up = now;
      if ((!up || now - up < ENGINE_LATE) && now - closed < LONGEST_WAIT) return void requestAnimationFrame(look);
      waits = false;
      changed();
    };
    look();
  });
  return () => waits;
}
