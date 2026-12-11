#pragma once

#include "CoreMinimal.h"
#include "Components/SceneComponent.h"
#include "NanoSkin.h"
#include "NanoBodyComponent.generated.h"

class UProceduralMeshComponent;

/**
 * Draws the body that the web page built: the nano133 kit's character, which a player may bring from Nanoterra.
 *
 * Put one on the player's actor, with its place at the FEET (for a Character: the bottom of the capsule), and set
 * Height to the height that the kit's first body gets in this game (for a Character: the capsule's whole height). The
 * component does the rest each frame: it takes a body when the page gives one, tells the page how the actor moves, and
 * draws the newest pose. With no body from the page it draws nothing, and the game shows its own character.
 *
 * A body is a drawing and nothing more. It has no collision and no mass. Keep the actor's collider, weight, speed and
 * jump the same for every body, so a player's choice of body never changes a rule (the kit says the same of its own
 * island). A tall body and a round body then play exactly alike.
 *
 * The game needs no copy of the kit: the page runs the kit's own code and sends plain numbers (NanoSkin.h).
 */
UCLASS(ClassGroup = (Nano), meta = (BlueprintSpawnableComponent))
class NANOPAGE_API UNanoBodyComponent : public USceneComponent
{
	GENERATED_BODY()

public:
	UNanoBodyComponent();

	/** The height in centimetres that the kit's first body gets. A player's taller or smaller body keeps its own share of it. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Nano")
	float Height = 180.f;

	/** The turn of the game's sun (its directional light): the body's three tones follow it. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Nano")
	FRotator SunTurn = FRotator(-50.f, 30.f, 0.f);

	/** The three tones: dark, middle, bright. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Nano")
	FLinearColor Tones = FLinearColor(0.62f, 0.86f, 1.f);

	/**
	 * How the actor moves now, for the page's walk, run and jump: the speed over the ground and the speed up, both in
	 * centimetres a second, and whether it is in the air. Call it each frame for a game with its own idea of a walk (a
	 * slide is not a walk). Without a call, the component reads the owner: its velocity, and for a Character whether it
	 * falls.
	 */
	UFUNCTION(BlueprintCallable, Category = "Nano")
	void SetMotion(float GroundSpeed, bool bAirborne, float VerticalSpeed);

	/** True while a body from the page shows. */
	UFUNCTION(BlueprintPure, Category = "Nano")
	bool HasBody() const { return !Skin.IsEmpty(); }

	/**
	 * The frame of the head, as the page gives it each frame: attach a hat here, and it follows a nod and a wave. The
	 * page chooses the frame's place and scale (web/src/client/body.ts: the top of the head, X to the face's way). Null
	 * before BeginPlay.
	 */
	UFUNCTION(BlueprintPure, Category = "Nano")
	USceneComponent* Head() const { return HeadFrame; }

	/** After each body that the component took (true) or let go (false): a game hides or shows its own character here. */
	DECLARE_MULTICAST_DELEGATE_OneParam(FOnBody, bool);
	FOnBody OnBody;

	virtual void BeginPlay() override;
	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
	void UseBody(const TArray<uint8>& Bytes);
	void DropBody();

	/** The body stands here, scaled so that the kit's first body is Height tall. */
	UPROPERTY()
	TObjectPtr<USceneComponent> Root;

	/** The body's coloured mesh, and its dark hull (the ink line). */
	UPROPERTY()
	TObjectPtr<UProceduralMeshComponent> Toon;

	UPROPERTY()
	TObjectPtr<UProceduralMeshComponent> Ink;

	UPROPERTY()
	TObjectPtr<USceneComponent> HeadFrame;

	FNanoSkin Skin;
	/** The newest whole pose from the page: the count, then 12 numbers a matrix. */
	TArray<float> PoseNow;
	TArray<FVector> Places;
	TArray<FVector> Normals;

	bool bMotionSet = false;
	float MotionGround = 0.f;
	float MotionUp = 0.f;
	bool bMotionAir = false;
};
