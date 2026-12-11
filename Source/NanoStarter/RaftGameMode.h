#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "RaftLook.h"
#include "RaftGameMode.generated.h"

class ACrate;
class ARaft;
class ARaftCharacter;
class UPhysicalMaterial;

UENUM()
enum class ERaftRound : uint8
{
	Playing,
	Won,
	/** The player is in the sea. */
	LostFell,
	/** The raft went over. */
	LostTipped
};

/**
 * The round, and the whole scene. The level holds nothing (the engine's empty map): this class makes the sea, the light,
 * the raft and the crates in code, so the project needs no map or art of its own.
 *
 * The rule: push every crate into the sea. You lose when you are in the sea, or when the raft tilts past CapsizeDegrees.
 * A round's end starts the next round after RestartDelay, on the same level (no level load).
 */
UCLASS()
class NANOSTARTER_API ARaftGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	ARaftGameMode();

	virtual void InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage) override;
	virtual void RestartPlayer(AController* NewPlayer) override;
	virtual void Tick(float DeltaSeconds) override;

	// What the HUD reads.
	ERaftRound Round() const { return State; }
	int32 CratesLeft() const { return Crates.Num(); }
	float Seconds() const { return Elapsed; }
	/** The fastest win so far in this visit, or 0 when there is none. */
	float BestSeconds() const { return Best; }
	float TiltDegrees() const;
	float SecondsToNextRound() const { return NextRoundIn; }
	/** A sheet of the web page is over the game, and the game waits. */
	bool Waiting() const { return Page.bSheetOpen; }

private:
	void BuildScene();
	void SpawnCrates();
	void StartRound();
	void EndRound(ERaftRound Result);
	FVector PlayerStartPoint() const;
	/** Reads what the web page says (NanoPage.h, RaftLook.h): the look, and whether the game waits. */
	void ReadPage();

	UPROPERTY()
	TObjectPtr<ARaft> Raft;

	UPROPERTY()
	TArray<TObjectPtr<ACrate>> Crates;

	UPROPERTY()
	TObjectPtr<UPhysicalMaterial> Surface;

	/** The last state from the web page. A new body (the next round can make one) gets its look from here. */
	FRaftLook Page;
	bool bPageSpoke = false;
	TWeakObjectPtr<ARaftCharacter> Dressed;

	ERaftRound State = ERaftRound::Playing;
	float Elapsed = 0.f;
	float Best = 0.f;
	float NextRoundIn = 0.f;
};
