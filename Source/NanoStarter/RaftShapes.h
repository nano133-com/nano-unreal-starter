#pragma once

#include "CoreMinimal.h"

class UStaticMesh;
class UStaticMeshComponent;
class UMaterialInterface;
class UMaterialInstanceDynamic;
class UPrimitiveComponent;

/**
 * The grey box draws with the engine's own basic shapes (/Engine/BasicShapes), so the project holds no art of its own
 * and the cook stays as small as it can be. Config/DefaultGame.ini cooks that folder.
 */
namespace RaftShapes
{
	UStaticMesh* Cube();
	UStaticMesh* Cylinder();
	UStaticMesh* Plane();
	UStaticMesh* Sphere();
	UStaticMesh* Cone();
	UMaterialInterface* Material();

	/** Gives a mesh one flat colour (the basic shape material's "Color"). The engine lights it, and shadows fall on it. */
	void Paint(UStaticMeshComponent* Mesh, const FLinearColor& Color);

	/** The sun's turn: the one direction of light for the engine's sun and for the toon material. */
	FRotator SunTurn();

	/**
	 * Gives a thing the toon look in one colour (the Nano Page plugin's material, NanoToon.h): three flat tones by the
	 * angle to the sun, with no light of the engine (the web build's renderer lights with one sun only, and a side
	 * away from it was black). The basic material is used when the toon material is not there.
	 */
	UMaterialInstanceDynamic* PaintToon(UPrimitiveComponent* Mesh, const FLinearColor& Color);
}
