#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "RaftLook.h"
#include "RaftCharacter.generated.h"

class UCameraComponent;
class UInputAction;
class UInputMappingContext;
class UNanoBodyComponent;
class USceneComponent;
class UStaticMesh;
class USpringArmComponent;
class UStaticMeshComponent;
struct FInputActionValue;

/**
 * The player: a grey-box body (a cylinder with a nose), or the body that the web page built (the nano133 kit's character,
 * which a player may bring from Nanoterra), on the engine's own character movement. That movement gives the
 * game two of its rules with no code of ours: the player's weight presses on the raft, and a walk into a crate pushes it.
 * Ours is the third: on a steep deck the feet lose their grip and the player slides.
 *
 * Input is Enhanced Input, made here in code (no input assets): WASD and the mouse, a gamepad, and the engine's two
 * touch sticks (they send the gamepad's stick axes), so a phone has a stick on the left and the camera on the right.
 */
UCLASS()
class NANOSTARTER_API ARaftCharacter : public ACharacter
{
	GENERATED_BODY()

public:
	ARaftCharacter();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;
	virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
	virtual void NotifyControllerChanged() override;

	/** Still, in the air over the deck, with the camera at its start: the start of each round. */
	void ResetForRound();

	/** Stops the body where it is (the player is in the sea), so the camera does not follow it down. */
	void HoldStill();

	/**
	 * The look that the player wears: the body's colour and a hat. A look changes nothing but what the body looks like:
	 * the hat has no collision and no mass, so no rule, weight or speed knows about it.
	 */
	void Wear(const FRaftLook& Look);

private:
	void BuildInput();
	void AddMapping();
	void OnMove(const FInputActionValue& Value);
	void OnLookMouse(const FInputActionValue& Value);
	void OnLookStick(const FInputActionValue& Value);
	void AddHatPart(UStaticMesh* Shape, const FVector& Scale, const FVector& Place, const FLinearColor& Color);

	/** The page's body came (true) or went (false): the grey box hides or shows, and the hat moves to the right head. */
	void OnPageBody(bool bShown);

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UStaticMeshComponent> Body;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UStaticMeshComponent> Nose;

	/**
	 * The body from the page (the Nano Page plugin draws it). It is a drawing and nothing more: the capsule, the weight
	 * and the speed are the same for every body, so a player's choice of body never changes a rule.
	 */
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UNanoBodyComponent> NanoBody;

	/** The hat sits here: on top of the cylinder, or on the page's body at the frame that the page gives for the head. */
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USceneComponent> HatRoot;

	/** The parts of the hat that is on now (none: no hat). */
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> HatParts;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<USpringArmComponent> Arm;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UCameraComponent> Camera;

	UPROPERTY()
	TObjectPtr<UInputMappingContext> Mapping;

	UPROPERTY()
	TObjectPtr<UInputAction> MoveAction;

	UPROPERTY()
	TObjectPtr<UInputAction> LookMouseAction;

	UPROPERTY()
	TObjectPtr<UInputAction> LookStickAction;

	UPROPERTY()
	TObjectPtr<UInputAction> JumpAction;

	float GripFriction = 8.f;
	float GripBraking = 2048.f;
};
