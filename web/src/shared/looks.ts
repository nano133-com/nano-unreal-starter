// The looks (cosmetics) a player can wear, from looks.json at the top of the web folder.
// A look only changes how the character looks. It is never random, and it never changes a score.
// The rules of the file are the kit's (@nano133/nanoterra/looks), so the game and the kit check the same words.

import list from "../../looks.json" with { type: "json" };
import { checkLooks, isOutfit, type Change, type Look } from "@nano133/nanoterra/looks";

export { isOutfit };
export type { Look };

/** An outfit: a look that the character wears (its body colour and hat, `change`). */
export type Outfit = Look & { change: Change };

export const LOOKS: Look[] = checkLooks(list);
export const OUTFITS: Outfit[] = LOOKS.filter(isOutfit);
/** checkLooks makes sure that there is one free outfit: every player starts with it. */
export const FREE_LOOK: Outfit = OUTFITS.find((l) => l.priceUsd === 0)!;
export const outfitById = (id: unknown): Outfit | undefined => OUTFITS.find((l) => l.id === id);

/**
 * The line of state that the page sends to the game (the starter's reader: RaftLook.h in the game's C++): the look, and whether a sheet of the
 * page is open. Colours are six hex digits with no "#". The game leaves out any word that it does not know.
 */
export function stateLine(look: Outfit, sheetOpen: boolean): string {
  const hex = (c: string | undefined) => (/^#[0-9a-fA-F]{6}$/.test(c ?? "") ? c!.slice(1).toLowerCase() : null);
  const words = [`body=${hex(look.change.body) ?? "4aa8ff"}`];
  if (look.change.hat) words.push(`hat=${look.change.hat}`, `hatcolor=${hex(look.change.hatColor) ?? "ffffff"}`);
  else words.push("hat=none");
  words.push(`sheet=${sheetOpen ? 1 : 0}`);
  return words.join(" ");
}
