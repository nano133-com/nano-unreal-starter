#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Raft.generated.h"

class UStaticMeshComponent;
class UPhysicalMaterial;

/**
 * The raft: one square deck, a real physics body. It floats on four points near its middle (a spring each, up only), so
 * every weight on the deck tilts it, and a weight far from the middle tilts it more. Nothing here knows the crates or the
 * player: the physics engine puts their weight on the deck.
 */
UCLASS()
class NANOSTARTER_API ARaft : public AActor
{
	GENERATED_BODY()

public:
	ARaft();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;

	/** The tilt of the deck from level, in degrees. */
	float TiltDegrees() const;

	/** The height of the top of the deck at its middle. */
	float DeckTopZ() const;

	/** Puts the raft back at its start, level and still. */
	void ResetRaft();

	void SetSurface(UPhysicalMaterial* Surface);

	UStaticMeshComponent* GetDeck() const { return Deck; }

private:
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UStaticMeshComponent> Deck;

	FVector Home = FVector::ZeroVector;

	/** The push of one float point for each centimetre under the water. */
	float FloatStiffness = 0.f;
};
