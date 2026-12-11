#include "RaftShapes.h"

#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialInterface.h"
#include "NanoToon.h"
#include "RaftTuning.h"

namespace RaftShapes
{
	UStaticMesh* Cube()
	{
		return LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
	}

	UStaticMesh* Cylinder()
	{
		return LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
	}

	UStaticMesh* Plane()
	{
		return LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Plane.Plane"));
	}

	UStaticMesh* Sphere()
	{
		return LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"));
	}

	UStaticMesh* Cone()
	{
		return LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));
	}

	UMaterialInterface* Material()
	{
		return LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
	}

	FRotator SunTurn()
	{
		return FRotator(-50.f, 30.f, 0.f);
	}

	UMaterialInstanceDynamic* PaintToon(UPrimitiveComponent* Mesh, const FLinearColor& Color)
	{
		if (!Mesh)
		{
			return nullptr;
		}
		const URaftTuning& T = URaftTuning::Get();
		if (UMaterialInstanceDynamic* Skin = NanoToon::Paint(Mesh, Color, SunTurn(), FLinearColor(T.ToneDark, T.ToneMid, T.ToneBright)))
		{
			return Skin;
		}
		UMaterialInstanceDynamic* Plain = Mesh->CreateDynamicMaterialInstance(0, Material());
		if (Plain)
		{
			Plain->SetVectorParameterValue(TEXT("Color"), Color);
		}
		return Plain;
	}

	void Paint(UStaticMeshComponent* Mesh, const FLinearColor& Color)
	{
		if (!Mesh)
		{
			return;
		}
		if (UMaterialInstanceDynamic* Skin = Mesh->CreateDynamicMaterialInstance(0, Material()))
		{
			Skin->SetVectorParameterValue(TEXT("Color"), Color);
		}
	}
}
