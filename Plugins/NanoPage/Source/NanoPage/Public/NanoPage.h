#pragma once

#include "CoreMinimal.h"

/**
 * The game's half of the bridge to its web page. It works in a web build only: on every other platform each call does
 * nothing, so the same game still builds for a desktop.
 *
 * Why a bridge: in a web build the game is a canvas inside a page. The nano133 kit (the shop, the sign-in, the player's
 * character) is JavaScript that runs in that page. The game and the page must tell each other a few things, and no more.
 *
 * One line each way, never a command.
 *   The page to the game: window.nanoPage.set("body=ff8a3d hat=cap sheet=0"). The newest line wins, and the game reads it
 *     once a frame with Poll. The words are the game's own: it reads the ones it knows and leaves the rest. Make every
 *     word a fact about how things LOOK, or about the page (a sheet is open). Nothing that the page can say may change a
 *     rule, a score or a speed: a player can type any line into the browser's console.
 *   The game to the page: Tell("round result=1 seconds=12.5"). The page gets each line as a 'nano-game' window event, in
 *     the order told. A line is a fact that already happened in the game, for the page to show.
 *   (The engine's own window.ueExec runs any console command, and Epic leaves it out of a Shipping build for that reason:
 *   this channel is narrow on purpose.)
 *
 * The body (NanoSkin.h, NanoBodyComponent.h) is the one thing that is not a line: the page builds the nano133 kit's
 * character and gives its shapes as bytes (window.nanoPage.body), then a pose each frame (window.nanoPage.pose), and it
 * reads how the player moves (window.nanoPage.motion).
 *
 * The game thread is a Worker in the browser, and the page lives on the browser's main thread. A call that waits across
 * the two stops the game. So neither side waits for the other: each writes into a buffer in the game's memory and sets
 * a flag, and the other reads when the flag is set.
 */
namespace NanoPage
{
	/**
	 * Puts window.nanoPage on the page, and sends the 'nano-page' window event when it is there. Call it once when the
	 * game starts (the starter: its game mode's InitGame; a BeginPlay is as good). Game thread; a second call does nothing.
	 */
	NANOPAGE_API void Install();

	/** True when the page set a line since the last call: Out is then that line (printable ASCII, at most 255 characters). Game thread. */
	NANOPAGE_API bool Poll(FString& Out);

	/**
	 * Tells the page one line: a name, then words of key=value, as "round result=1 seconds=12.5". Printable ASCII, at
	 * most 200 characters. The lines wait in a short queue (the oldest is dropped past 64) and reach the page within a
	 * frame or two. Game thread.
	 */
	NANOPAGE_API void Tell(const FString& Line);

	/** The value of one word of a line: Word("hat=cap sheet=1", "hat", Out) gives "cap". False when the line has no such word. */
	NANOPAGE_API bool Word(const FString& Line, const TCHAR* Key, FString& Out);

	/** A colour word of six hex digits, as "body=ff8a3d". False (and Out stays) for anything else. */
	NANOPAGE_API bool Color(const FString& Line, const TCHAR* Key, FColor& Out);

	/** True only for a word that is exactly "1", as "sheet=1". */
	NANOPAGE_API bool Flag(const FString& Line, const TCHAR* Key);

	/**
	 * True when the page gave a body since the last call (window.nanoPage.body). The bytes are then in Body(); no bytes
	 * means that the page took the body away. Game thread. (UNanoBodyComponent calls this: a game seldom does.)
	 */
	NANOPAGE_API bool TakeBody();

	/** The last body that the page gave (empty: none), for a body component that is made later. */
	NANOPAGE_API const TArray<uint8>& Body();

	/**
	 * The newest pose that the page wrote (window.nanoPage.pose): the count of matrices, then 12 numbers a matrix. False
	 * when the page wrote none, or when it was writing at this moment: the game then keeps the pose that it has.
	 */
	NANOPAGE_API bool ReadPose(TArray<float>& Out);

	/** What the page's animation needs (window.nanoPage.motion): metres a second over the ground, in the air or not, metres a second up. */
	NANOPAGE_API void TellMotion(float Speed, bool bAirborne, float VerticalSpeed);
}
