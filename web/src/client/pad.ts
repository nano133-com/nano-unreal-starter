// A game controller (a pad) on the page's own keys and sheets, with the kit's `listenPad`. In play the engine reads the
// controller, not the page (Enhanced Input; RaftCharacter.cpp). While a sheet is open the game waits.
//
//   In the game      The left stick walks, the right stick turns the camera, and A jumps (RaftCharacter.cpp).
//   At any time      Start opens the keys at the top (Shop, Sign in), and the game waits. B or Start closes them.
//   In a sheet       The D-pad or the left stick moves the focus, A presses the key, B goes back. The kit does this for its own
//                    sheets and for the ones that the page names with `sheetOpened`: these keys, and the account menu (main.ts).
//
// The buttons are named by their place: "South" is A on an Xbox pad, "East" is B.

import { listenPad, padHint, sheetOpened } from "@nano133/nanoterra/input";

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
