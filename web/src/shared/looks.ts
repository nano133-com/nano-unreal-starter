// The looks (cosmetics) a player can wear, from looks.json at the top of the web folder.
// A look only changes how the character looks. It is never random, and it never changes a score.
// The rules of the file are the kit's (@nano133/nanoterra/looks), so the game and the kit check the same words.

import list from "../../looks.json" with { type: "json" };
import { checkLooks, isOutfit, type Change, type Look } from "@nano133/nanoterra/looks";
import { stateLine as lookLine } from "@nano133/nanoterra/unreal";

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
 * page is open. The words are the kit's (`stateLine` of @nano133/nanoterra/unreal):
 *
 *   body=ff8a3d       the body's colour, six hex digits with no "#"
 *   hat=cap           none, cap, beanie, crown or tophat
 *   hatcolor=1c6e4f   the hat's colour; only with a hat
 *   sheet=1           a sheet of the page is open (0: none)
 *
 * The game leaves out any word that it does not know. A word of the game's own goes after the kit's, here:
 * `${lookLine(look, sheetOpen)} wind=1`. No word may change a rule, a score or a speed.
 */
export const stateLine = (look: Outfit, sheetOpen: boolean): string => lookLine(look, sheetOpen);
