#include "NanoSkin.h"

namespace
{
	constexpr uint32 Magic = 0x31444252; // 'RBD1'
	constexpr int32 HeaderFields = 16;

	/** A reader that never leaves the bytes: each Take checks the room first. */
	struct FReader
	{
		const uint8* Data;
		int64 Size;
		int64 At = 0;
		bool bGood = true;

		template <typename T>
		void Take(TArray<T>& Out, int64 Count)
		{
			const int64 Bytes = Count * int64(sizeof(T));
			if (!bGood || Count < 0 || At + Bytes > Size)
			{
				bGood = false;
				return;
			}
			Out.SetNumUninitialized(int32(Count));
			FMemory::Memcpy(Out.GetData(), Data + At, Bytes);
			// Each run ends on a multiple of 4.
			At = (At + Bytes + 3) & ~int64(3);
		}
	};

	bool BonesFit(const TArray<uint8>& Bone, int32 Bones)
	{
		for (const uint8 Index : Bone)
		{
			if (Index >= Bones)
			{
				return false;
			}
		}
		return true;
	}

	bool AllFinite(const TArray<FVector3f>& Points)
	{
		for (const FVector3f& Point : Points)
		{
			if (!FMath::IsFinite(Point.X) || !FMath::IsFinite(Point.Y) || !FMath::IsFinite(Point.Z))
			{
				return false;
			}
		}
		return true;
	}
}

void FNanoSkin::Empty()
{
	Toon = FPart();
	Ink = FPart();
	ToonColor.Reset();
	Bones = 0;
}

bool FNanoSkin::Read(const TArray<uint8>& Bytes, FString& Why)
{
	Empty();

	uint32 Head[HeaderFields];
	if (Bytes.Num() < int32(sizeof(Head)))
	{
		Why = TEXT("shorter than its header");
		return false;
	}
	FMemory::Memcpy(Head, Bytes.GetData(), sizeof(Head));
	float Number[HeaderFields];
	FMemory::Memcpy(Number, Head, sizeof(Head));

	if (Head[0] != Magic || Head[1] != uint32(Bytes.Num()))
	{
		Why = TEXT("not a body, or not whole");
		return false;
	}
	const int64 BoneCount = Head[2];
	const int64 ToonCount = Head[3];
	const int64 InkCount = Head[4];
	if (BoneCount < 1 || BoneCount > MaxBones || ToonCount < 3 || ToonCount > MaxVertices || InkCount > MaxVertices || ToonCount % 3 != 0 || InkCount % 3 != 0)
	{
		Why = TEXT("a count is out of range");
		return false;
	}
	for (int32 Field = 5; Field < 10; ++Field)
	{
		if (!FMath::IsFinite(Number[Field]))
		{
			Why = TEXT("a number of the header is not a number");
			return false;
		}
	}

	FReader Reader{ Bytes.GetData(), Bytes.Num(), int64(sizeof(Head)) };
	Reader.Take(Toon.Place, ToonCount);
	Reader.Take(Toon.Normal, ToonCount);
	Reader.Take(ToonColor, ToonCount);
	Reader.Take(Toon.Bone, ToonCount * 2);
	Reader.Take(Toon.Weight, ToonCount);
	Reader.Take(Ink.Place, InkCount);
	Reader.Take(Ink.Normal, InkCount);
	Reader.Take(Ink.Bone, InkCount * 2);
	Reader.Take(Ink.Weight, InkCount);

	if (!Reader.bGood || Reader.At != Bytes.Num())
	{
		Why = TEXT("the bytes do not match the counts");
		Empty();
		return false;
	}
	if (!BonesFit(Toon.Bone, int32(BoneCount)) || !BonesFit(Ink.Bone, int32(BoneCount)))
	{
		Why = TEXT("a vertex names a bone that is not there");
		Empty();
		return false;
	}
	if (!AllFinite(Toon.Place) || !AllFinite(Toon.Normal) || !AllFinite(Ink.Place) || !AllFinite(Ink.Normal))
	{
		Why = TEXT("a place is not a number");
		Empty();
		return false;
	}

	// The bytes of a colour are red, green, blue, 255 in that order; FColor keeps blue first.
	for (FColor& Color : ToonColor)
	{
		Swap(Color.B, Color.R);
		Color.A = 255;
	}

	Bones = int32(BoneCount);
	UnitHeight = FMath::Clamp(Number[5], 10.f, 10000.f);
	InkPixels = FMath::Clamp(Number[6], 0.f, 32.f);
	InkColor = FLinearColor(FMath::Clamp(Number[7], 0.f, 1.f), FMath::Clamp(Number[8], 0.f, 1.f), FMath::Clamp(Number[9], 0.f, 1.f));
	return true;
}

void FNanoSkin::Pose(const FPart& Part, const float* Matrices, float Push, TArray<FVector>& OutPlace, TArray<FVector>& OutNormal) const
{
	const int32 Count = Part.Place.Num();
	OutPlace.SetNumUninitialized(Count);
	OutNormal.SetNumUninitialized(Count);

	for (int32 Vertex = 0; Vertex < Count; ++Vertex)
	{
		const FVector3f& P = Part.Place[Vertex];
		const FVector3f& N = Part.Normal[Vertex];
		FVector3f Place = P;
		FVector3f Normal = N;

		if (Matrices)
		{
			const float First = Part.Weight[Vertex] / 255.f;
			const float* A = Matrices + MatrixFloats * Part.Bone[Vertex * 2];
			Place = FVector3f(
				A[0] * P.X + A[1] * P.Y + A[2] * P.Z + A[3],
				A[4] * P.X + A[5] * P.Y + A[6] * P.Z + A[7],
				A[8] * P.X + A[9] * P.Y + A[10] * P.Z + A[11]) * First;
			Normal = FVector3f(
				A[0] * N.X + A[1] * N.Y + A[2] * N.Z,
				A[4] * N.X + A[5] * N.Y + A[6] * N.Z,
				A[8] * N.X + A[9] * N.Y + A[10] * N.Z) * First;
			if (First < 1.f)
			{
				const float Second = 1.f - First;
				const float* B = Matrices + MatrixFloats * Part.Bone[Vertex * 2 + 1];
				Place += FVector3f(
					B[0] * P.X + B[1] * P.Y + B[2] * P.Z + B[3],
					B[4] * P.X + B[5] * P.Y + B[6] * P.Z + B[7],
					B[8] * P.X + B[9] * P.Y + B[10] * P.Z + B[11]) * Second;
				Normal += FVector3f(
					B[0] * N.X + B[1] * N.Y + B[2] * N.Z,
					B[4] * N.X + B[5] * N.Y + B[6] * N.Z,
					B[8] * N.X + B[9] * N.Y + B[10] * N.Z) * Second;
			}
			Normal = Normal.GetSafeNormal(UE_SMALL_NUMBER, N);
		}

		if (Push != 0.f)
		{
			Place += Normal * Push;
		}
		OutPlace[Vertex] = FVector(Place);
		OutNormal[Vertex] = FVector(Normal);
	}
}
