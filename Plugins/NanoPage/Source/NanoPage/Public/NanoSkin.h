#pragma once

#include "CoreMinimal.h"

/**
 * A body that the web page built: the nano133 kit's character (@nano133/nanoterra/character), which a player may bring
 * from Nanoterra. The kit makes its shapes in the page with JavaScript, so the game has no copy of the kit's code: the
 * page sends the finished shapes once, and then a pose (one matrix a bone) each frame. This class reads the shapes and
 * turns a pose into the places of the vertices. It knows nothing about the page or the engine's components.
 *
 * Everything arrives in the engine's own space (centimetres, Z up, X forward): the page does that change, so that a wrong
 * axis or a wrong side of a triangle is fixed with no new build of the game.
 *
 * The bytes (little-endian), as the nano133 kit writes them (bodyBytes, @nano133/nanoterra/unreal/body):
 *   16 fields of 4 bytes: 'RBD1', the byte count, the bones, the toon vertices, the ink vertices, the height of the
 *     kit's first body in centimetres, the ink line's width in pixels, the ink's colour (3 floats, linear), 6 spare.
 *   the toon mesh:  places (3 floats a vertex), normals (3 floats), colours (4 bytes: sRGB and 255),
 *                   bones (2 bytes), the first bone's weight (1 byte; the second has the rest)
 *   the ink hull:   places, normals, bones, weight
 *   Each run of bytes ends on a multiple of 4. Three vertices are one triangle, in the order given.
 *
 * The page is another program: every count is checked against the byte count before anything is read.
 */
class NANOPAGE_API FNanoSkin
{
public:
	/** One mesh at rest. */
	struct FPart
	{
		TArray<FVector3f> Place;
		TArray<FVector3f> Normal;
		/** Two bones a vertex. */
		TArray<uint8> Bone;
		/** The first bone's share, 0 to 255. */
		TArray<uint8> Weight;
	};

	static constexpr int32 MaxBones = 96;
	static constexpr int32 MaxVertices = 90000;
	/** A pose's numbers: the count, then 12 a matrix (three rows of a 3 x 4). The bones, then the hat's frame. */
	static constexpr int32 MatrixFloats = 12;

	/** Reads a body. False, and Why says the reason, when the bytes are not a whole body: the skin is then empty. */
	bool Read(const TArray<uint8>& Bytes, FString& Why);

	void Empty();

	bool IsEmpty() const { return Bones == 0; }

	/**
	 * The places and normals of a part in a pose. Matrices holds 12 numbers for each of Bones bones, or is null for the
	 * rest pose. Push moves each vertex along its normal (the ink hull's line), in the body's own units.
	 */
	void Pose(const FPart& Part, const float* Matrices, float Push, TArray<FVector>& OutPlace, TArray<FVector>& OutNormal) const;

	FPart Toon;
	TArray<FColor> ToonColor;
	FPart Ink;
	int32 Bones = 0;
	/** The height of the kit's first body (its HEIGHT) in the units of the places: the game scales the drawing by it. */
	float UnitHeight = 229.f;
	float InkPixels = 2.6f;
	FLinearColor InkColor = FLinearColor(0.012f, 0.008f, 0.03f);
};
