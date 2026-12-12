#pragma once

#include "CoreMinimal.h"

/** The four hats of the nano133 kit's looks (its HATS list), and none. */
enum class ERaftHat : uint8
{
	None,
	Cap,
	Beanie,
	Crown,
	TopHat
};

/**
 * What this game reads from the page's line of state (NanoPage.h): the look that the player wears, and whether a sheet
 * of the page is open. The words are this game's own. The page writes them in web/src/shared/looks.ts (stateLine).
 *
 *   body=ff8a3d      the body's colour, six hex digits
 *   hat=cap          cap, beanie, crown or tophat; any other word is no hat
 *   hatcolor=1c6e4f  the hat's colour
 *   sheet=1          a sheet of the page (the shop, the sign-in) is over the game: the game waits
 *
 * A look only changes how the character looks. No word here changes a rule, a score or a speed.
 */
struct FRaftLook
{
	/** False: the page named no body colour, and the game keeps its own. */
	bool bHasBody = false;
	FColor Body = FColor::White;
	ERaftHat Hat = ERaftHat::None;
	FColor HatColor = FColor::White;
	bool bSheetOpen = false;

	/** Reads one line. Anything that is not a known word or a colour of six hex digits is left out. */
	static FRaftLook Parse(const FString& Line);

	/** The line that the game tells the page after it took a look: "worn body=ff8a3d hat=cap hatcolor=1c6e4f sheet=0" ("none" for no colour or no hat). */
	FString Told() const;
};
