#pragma once

#include "CoreMinimal.h"

class UMaterialInterface;
class UMaterialInstanceDynamic;
class UPrimitiveComponent;

/**
 * The look of the nano133 kit's character, as two materials of this plugin (Content/Materials; Scripts/make_materials.py
 * made them in the editor):
 *
 *   M_NanoToon  three flat tones by the angle to one light, with NO light of the engine. A web build's renderer lights
 *               with one sun only, so a side away from it is black with a lit material. This one cannot go black.
 *   M_NanoInk   one flat colour: the dark line round a body.
 *
 * A game may give its own things the same look (a hat, a crate), so that they sit well next to the character.
 *
 * The cook must be told about the two: add this line to Config/DefaultGame.ini, under
 * [/Script/UnrealEd.ProjectPackagingSettings]:   +DirectoriesToAlwaysCook=(Path="/NanoPage/Materials")
 */
namespace NanoToon
{
	/** The three tones (dark, middle, bright) that the kit's character has. */
	inline const FLinearColor DefaultTones(0.62f, 0.86f, 1.f);

	/** Null when the cook left the material out (the line above is missing). */
	NANOPAGE_API UMaterialInterface* Toon();
	NANOPAGE_API UMaterialInterface* Ink();

	/**
	 * Gives a thing the toon look in one colour. SunTurn is the turn of the game's sun (its directional light): the
	 * tones follow it. The colour of each vertex, if the mesh has one, shows through. Null when the material is not
	 * there: the thing then keeps the material that it had.
	 *
	 * Give the light's REAL turn. A directional light actor has a turn of its own (pitch -46), and SpawnActor multiplies
	 * the turn that it gets with it: make the light movable and set its turn again after the spawn, or read the turn
	 * from the light.
	 */
	NANOPAGE_API UMaterialInstanceDynamic* Paint(UPrimitiveComponent* Mesh, const FLinearColor& Color, const FRotator& SunTurn, const FLinearColor& Tones = DefaultTones);
}
