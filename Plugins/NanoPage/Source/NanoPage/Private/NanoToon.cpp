#include "NanoToon.h"

#include "Components/PrimitiveComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialInterface.h"

UMaterialInterface* NanoToon::Toon()
{
	return LoadObject<UMaterialInterface>(nullptr, TEXT("/NanoPage/Materials/M_NanoToon.M_NanoToon"));
}

UMaterialInterface* NanoToon::Ink()
{
	return LoadObject<UMaterialInterface>(nullptr, TEXT("/NanoPage/Materials/M_NanoInk.M_NanoInk"));
}

UMaterialInstanceDynamic* NanoToon::Paint(UPrimitiveComponent* Mesh, const FLinearColor& Color, const FRotator& SunTurn, const FLinearColor& Tones)
{
	UMaterialInterface* Look = Mesh ? Toon() : nullptr;
	if (!Look)
	{
		return nullptr;
	}
	UMaterialInstanceDynamic* Skin = Mesh->CreateDynamicMaterialInstance(0, Look);
	if (Skin)
	{
		Skin->SetVectorParameterValue(TEXT("Color"), Color);
		// To the light: the other way from where the sun's rays go.
		const FVector ToSun = -SunTurn.Vector();
		Skin->SetVectorParameterValue(TEXT("LightDir"), FLinearColor(ToSun.X, ToSun.Y, ToSun.Z));
		Skin->SetVectorParameterValue(TEXT("Tones"), Tones);
	}
	return Skin;
}
