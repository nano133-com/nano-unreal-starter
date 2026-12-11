#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Crate.generated.h"

class UStaticMeshComponent;
class UPhysicalMaterial;

/** A crate: a box with weight. The player walks into it to push it; the deck's tilt can move it too. */
UCLASS()
class NANOSTARTER_API ACrate : public AActor
{
	GENERATED_BODY()

public:
	ACrate();

	virtual void BeginPlay() override;

	void SetSurface(UPhysicalMaterial* Surface);

	UStaticMeshComponent* GetBox() const { return Box; }

private:
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UStaticMeshComponent> Box;
};
