#include "RaftCharacter.h"

#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/LocalPlayer.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "InputAction.h"
#include "InputActionValue.h"
#include "InputCoreTypes.h"
#include "InputMappingContext.h"
#include "InputModifiers.h"
#include "NanoBodyComponent.h"
#include "RaftShapes.h"
#include "RaftTuning.h"

ARaftCharacter::ARaftCharacter()
{
	PrimaryActorTick.bCanEverTick = true;

	// The body turns to where it walks; the camera turns with the controller.
	bUseControllerRotationPitch = false;
	bUseControllerRotationYaw = false;
	bUseControllerRotationRoll = false;

	UCharacterMovementComponent* Move = GetCharacterMovement();
	Move->bOrientRotationToMovement = true;
	Move->RotationRate = FRotator(0.f, 540.f, 0.f);
	Move->AirControl = 0.3f;
	// The deck tilts: the player keeps walking (and sliding) on a slope that the default would call a wall.
	Move->SetWalkableFloorAngle(60.f);
	// The engine's own physics rules for a character: its weight on what it stands on, its push on what it walks into.
	Move->bEnablePhysicsInteraction = true;
	Move->bPushForceScaledToMass = false;
	Move->bTouchForceScaledToMass = false;

	Body = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Body"));
	Body->SetupAttachment(GetCapsuleComponent());
	Body->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	Nose = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Nose"));
	Nose->SetupAttachment(Body);
	Nose->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	NanoBody = CreateDefaultSubobject<UNanoBodyComponent>(TEXT("NanoBody"));
	NanoBody->SetupAttachment(GetCapsuleComponent());

	HatRoot = CreateDefaultSubobject<USceneComponent>(TEXT("HatRoot"));
	HatRoot->SetupAttachment(GetCapsuleComponent());

	Arm = CreateDefaultSubobject<USpringArmComponent>(TEXT("Arm"));
	Arm->SetupAttachment(GetCapsuleComponent());
	Arm->bUsePawnControlRotation = true;
	// No collision test: a crate between the camera and the player must not pull the camera in.
	Arm->bDoCollisionTest = false;

	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(Arm, USpringArmComponent::SocketName);
	Camera->bUsePawnControlRotation = false;
}

void ARaftCharacter::BeginPlay()
{
	const URaftTuning& T = URaftTuning::Get();

	// Before the components begin: the page's body stands with its feet at the capsule's foot, and the kit's first body
	// fills the capsule. A body that the page gave already shows at once.
	const float Tall = GetCapsuleComponent()->GetUnscaledCapsuleHalfHeight() * 2.f;
	NanoBody->SetRelativeLocation(FVector(0.f, 0.f, -Tall * 0.5f));
	NanoBody->Height = Tall;
	NanoBody->SunTurn = RaftShapes::SunTurn();
	NanoBody->Tones = FLinearColor(T.ToneDark, T.ToneMid, T.ToneBright);
	NanoBody->OnBody.AddUObject(this, &ARaftCharacter::OnPageBody);
	HatRoot->SetRelativeLocation(FVector(0.f, 0.f, Tall * 0.5f));

	Super::BeginPlay();

	UCharacterMovementComponent* Move = GetCharacterMovement();

	Move->Mass = T.PlayerMass;
	Move->MaxWalkSpeed = T.WalkSpeed;
	Move->JumpZVelocity = T.JumpSpeed;
	Move->PushForceFactor = T.PushForce;
	Move->StandingDownwardForceScale = T.WeightOnRaft;
	GripFriction = Move->GroundFriction;
	GripBraking = Move->BrakingDecelerationWalking;

	// The body fills the capsule: the basic cylinder is 100 cm wide and 100 cm tall.
	const float Radius = GetCapsuleComponent()->GetUnscaledCapsuleRadius();
	const float HalfHeight = GetCapsuleComponent()->GetUnscaledCapsuleHalfHeight();
	Body->SetStaticMesh(RaftShapes::Cylinder());
	Body->SetRelativeScale3D(FVector(Radius * 2.f / 100.f, Radius * 2.f / 100.f, HalfHeight * 2.f / 100.f));
	RaftShapes::PaintToon(Body, FLinearColor(0.2f, 0.55f, 0.95f));

	// The nose shows which way the body faces. Its scale and place are in the body's own (scaled) space.
	Nose->SetStaticMesh(RaftShapes::Cube());
	Nose->SetRelativeScale3D(FVector(0.35f, 0.35f, 0.12f));
	Nose->SetRelativeLocation(FVector(55.f, 0.f, 25.f));
	RaftShapes::PaintToon(Nose, FLinearColor(1.f, 0.6f, 0.1f));

	Arm->TargetArmLength = T.CameraDistance;

	ResetForRound();
}

void ARaftCharacter::AddHatPart(UStaticMesh* Shape, const FVector& Scale, const FVector& Place, const FLinearColor& Color)
{
	// On the hat's own root, not on the cylinder: that mesh is stretched to fill the capsule, and a hat on it would stretch too.
	UStaticMeshComponent* Part = NewObject<UStaticMeshComponent>(this);
	Part->SetupAttachment(HatRoot);
	Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Part->SetStaticMesh(Shape);
	Part->SetRelativeScale3D(Scale);
	Part->SetRelativeLocation(Place);
	Part->RegisterComponent();
	RaftShapes::PaintToon(Part, Color);
	HatParts.Add(Part);
}

void ARaftCharacter::Wear(const FRaftLook& Look)
{
	if (Look.bHasBody)
	{
		// The cylinder's colour. The page's body has its own colours: the page paints them and sends the body again.
		RaftShapes::PaintToon(Body, FLinearColor::FromSRGBColor(Look.Body));
	}

	for (UStaticMeshComponent* Part : HatParts)
	{
		if (Part)
		{
			Part->DestroyComponent();
		}
	}
	HatParts.Reset();

	// Each hat is a few basic shapes (100 cm wide and tall at scale 1), made for a head about 68 cm wide. Top is the hat's
	// base: the hat's root is at the top of the cylinder, or at the frame that the page gives for its body's head.
	const float Top = 0.f;
	const FLinearColor Color = FLinearColor::FromSRGBColor(Look.HatColor);
	switch (Look.Hat)
	{
	case ERaftHat::Cap:
		// A low dome, and a peak over the nose.
		AddHatPart(RaftShapes::Sphere(), FVector(0.72f, 0.72f, 0.4f), FVector(0.f, 0.f, Top), Color);
		AddHatPart(RaftShapes::Cube(), FVector(0.34f, 0.5f, 0.04f), FVector(46.f, 0.f, Top + 3.f), Color);
		break;
	case ERaftHat::Beanie:
		// A tall dome with a ball on top.
		AddHatPart(RaftShapes::Sphere(), FVector(0.74f, 0.74f, 0.62f), FVector(0.f, 0.f, Top), Color);
		AddHatPart(RaftShapes::Sphere(), FVector(0.2f, 0.2f, 0.2f), FVector(0.f, 0.f, Top + 36.f), Color);
		break;
	case ERaftHat::Crown:
		// A band with four points.
		AddHatPart(RaftShapes::Cylinder(), FVector(0.62f, 0.62f, 0.14f), FVector(0.f, 0.f, Top + 7.f), Color);
		for (int32 Point = 0; Point < 4; ++Point)
		{
			const float Angle = FMath::DegreesToRadians(45.f + 90.f * Point);
			AddHatPart(RaftShapes::Cone(), FVector(0.16f, 0.16f, 0.22f), FVector(FMath::Cos(Angle) * 23.f, FMath::Sin(Angle) * 23.f, Top + 25.f), Color);
		}
		break;
	case ERaftHat::TopHat:
		// A wide brim and a tall crown.
		AddHatPart(RaftShapes::Cylinder(), FVector(0.92f, 0.92f, 0.04f), FVector(0.f, 0.f, Top + 2.f), Color);
		AddHatPart(RaftShapes::Cylinder(), FVector(0.58f, 0.58f, 0.5f), FVector(0.f, 0.f, Top + 29.f), Color);
		break;
	case ERaftHat::None:
		break;
	}
}

void ARaftCharacter::OnPageBody(bool bShown)
{
	Body->SetVisibility(!bShown);
	Nose->SetVisibility(!bShown);
	if (bShown && NanoBody->Head())
	{
		// On the frame that the page gives for the head: the hat follows a nod and a wave.
		HatRoot->AttachToComponent(NanoBody->Head(), FAttachmentTransformRules::KeepRelativeTransform);
		HatRoot->SetRelativeTransform(FTransform::Identity);
	}
	else
	{
		HatRoot->AttachToComponent(GetCapsuleComponent(), FAttachmentTransformRules::KeepRelativeTransform);
		HatRoot->SetRelativeTransform(FTransform(FVector(0.f, 0.f, GetCapsuleComponent()->GetUnscaledCapsuleHalfHeight())));
	}
}

void ARaftCharacter::HoldStill()
{
	UCharacterMovementComponent* Move = GetCharacterMovement();
	Move->StopMovementImmediately();
	Move->DisableMovement();
}

void ARaftCharacter::ResetForRound()
{
	UCharacterMovementComponent* Move = GetCharacterMovement();
	Move->StopMovementImmediately();
	Move->SetMovementMode(MOVE_Falling);
	Move->GroundFriction = GripFriction;
	Move->BrakingDecelerationWalking = GripBraking;
	if (AController* Mind = GetController())
	{
		Mind->SetControlRotation(FRotator(URaftTuning::Get().CameraStartPitch, 0.f, 0.f));
	}
}

void ARaftCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	const URaftTuning& T = URaftTuning::Get();
	UCharacterMovementComponent* Move = GetCharacterMovement();

	// For the page's body: a slide down the deck is not a walk, so the legs move only while the player steers.
	const bool bSteers = !Move->GetCurrentAcceleration().IsNearlyZero();
	NanoBody->SetMotion(bSteers ? GetVelocity().Size2D() : 0.f, Move->IsFalling(), GetVelocity().Z);

	// The slide. From SlideStartDegrees the feet lose their grip, and the slope pulls the player down it.
	float Slip = 0.f;
	FVector Normal = FVector::UpVector;
	if (Move->IsMovingOnGround() && Move->CurrentFloor.IsWalkableFloor())
	{
		Normal = Move->CurrentFloor.HitResult.ImpactNormal;
		const float Tilt = FMath::RadiansToDegrees(FMath::Acos(FMath::Clamp(Normal.Z, -1.f, 1.f)));
		Slip = FMath::Clamp((Tilt - T.SlideStartDegrees) / FMath::Max(T.SlideFullDegrees - T.SlideStartDegrees, 1.f), 0.f, 1.f);
		if (Slip > 0.f)
		{
			const FVector Downhill = FVector(Normal.X, Normal.Y, 0.f).GetSafeNormal();
			const float Gravity = FMath::Abs(Move->GetGravityZ());
			const float Pull = Gravity * FMath::Sin(FMath::DegreesToRadians(Tilt)) * T.SlideForceScale * Slip;
			Move->AddForce(Downhill * Pull * Move->Mass);
		}
	}
	Move->GroundFriction = FMath::Lerp(GripFriction, 0.f, Slip);
	Move->BrakingDecelerationWalking = FMath::Lerp(GripBraking, 0.f, Slip);
}

void ARaftCharacter::BuildInput()
{
	if (Mapping)
	{
		return;
	}

	MoveAction = NewObject<UInputAction>(this, TEXT("Move"));
	MoveAction->ValueType = EInputActionValueType::Axis2D;
	LookMouseAction = NewObject<UInputAction>(this, TEXT("LookMouse"));
	LookMouseAction->ValueType = EInputActionValueType::Axis2D;
	LookStickAction = NewObject<UInputAction>(this, TEXT("LookStick"));
	LookStickAction->ValueType = EInputActionValueType::Axis2D;
	JumpAction = NewObject<UInputAction>(this, TEXT("Jump"));
	JumpAction->ValueType = EInputActionValueType::Boolean;

	Mapping = NewObject<UInputMappingContext>(this, TEXT("RaftMapping"));

	// A key or a single axis arrives on X. Turn sends it to Y; Flip makes it negative.
	auto Map = [this](UInputAction* Action, const FKey& Key, bool bTurn, bool bFlip)
	{
		FEnhancedActionKeyMapping& Line = Mapping->MapKey(Action, Key);
		if (bTurn)
		{
			Line.Modifiers.Add(NewObject<UInputModifierSwizzleAxis>(Mapping));
		}
		if (bFlip)
		{
			Line.Modifiers.Add(NewObject<UInputModifierNegate>(Mapping));
		}
	};

	// Move: X is right, Y is forward.
	Map(MoveAction, EKeys::D, false, false);
	Map(MoveAction, EKeys::A, false, true);
	Map(MoveAction, EKeys::W, true, false);
	Map(MoveAction, EKeys::S, true, true);
	Map(MoveAction, EKeys::Right, false, false);
	Map(MoveAction, EKeys::Left, false, true);
	Map(MoveAction, EKeys::Up, true, false);
	Map(MoveAction, EKeys::Down, true, true);
	// A gamepad's left stick, and the left touch stick (the engine's touch sticks send these two axes).
	Map(MoveAction, EKeys::Gamepad_LeftX, false, false);
	Map(MoveAction, EKeys::Gamepad_LeftY, true, false);

	// Look: the mouse gives a distance for the frame; a stick gives a speed.
	Map(LookMouseAction, EKeys::Mouse2D, false, false);
	Map(LookStickAction, EKeys::Gamepad_RightX, false, false);
	Map(LookStickAction, EKeys::Gamepad_RightY, true, false);

	Map(JumpAction, EKeys::SpaceBar, false, false);
	Map(JumpAction, EKeys::Gamepad_FaceButton_Bottom, false, false);
}

void ARaftCharacter::AddMapping()
{
	BuildInput();
	const APlayerController* Player = Cast<APlayerController>(GetController());
	if (!Player)
	{
		return;
	}
	if (UEnhancedInputLocalPlayerSubsystem* Input = ULocalPlayer::GetSubsystem<UEnhancedInputLocalPlayerSubsystem>(Player->GetLocalPlayer()))
	{
		if (!Input->HasMappingContext(Mapping))
		{
			Input->AddMappingContext(Mapping, 0);
		}
	}
}

void ARaftCharacter::NotifyControllerChanged()
{
	Super::NotifyControllerChanged();
	AddMapping();
}

void ARaftCharacter::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
	Super::SetupPlayerInputComponent(PlayerInputComponent);

	AddMapping();

	if (UEnhancedInputComponent* Input = Cast<UEnhancedInputComponent>(PlayerInputComponent))
	{
		Input->BindAction(MoveAction, ETriggerEvent::Triggered, this, &ARaftCharacter::OnMove);
		Input->BindAction(LookMouseAction, ETriggerEvent::Triggered, this, &ARaftCharacter::OnLookMouse);
		Input->BindAction(LookStickAction, ETriggerEvent::Triggered, this, &ARaftCharacter::OnLookStick);
		Input->BindAction(JumpAction, ETriggerEvent::Started, this, &ACharacter::Jump);
		Input->BindAction(JumpAction, ETriggerEvent::Completed, this, &ACharacter::StopJumping);
	}
	else
	{
		UE_LOG(LogTemp, Error, TEXT("Raft Starter needs Enhanced Input: see DefaultInputComponentClass in Config/DefaultInput.ini."));
	}
}

void ARaftCharacter::OnMove(const FInputActionValue& Value)
{
	const FVector2D Stick = Value.Get<FVector2D>();
	if (!GetController())
	{
		return;
	}
	// Forward is where the camera looks, flat on the sea.
	const FRotator Flat(0.f, GetController()->GetControlRotation().Yaw, 0.f);
	AddMovementInput(FRotationMatrix(Flat).GetUnitAxis(EAxis::X), Stick.Y);
	AddMovementInput(FRotationMatrix(Flat).GetUnitAxis(EAxis::Y), Stick.X);
}

void ARaftCharacter::OnLookMouse(const FInputActionValue& Value)
{
	const FVector2D Turn = Value.Get<FVector2D>();
	AddControllerYawInput(Turn.X);
	AddControllerPitchInput(Turn.Y);
}

void ARaftCharacter::OnLookStick(const FInputActionValue& Value)
{
	const FVector2D Turn = Value.Get<FVector2D>();
	const float Step = URaftTuning::Get().StickLookSpeed * GetWorld()->GetDeltaSeconds();
	AddControllerYawInput(Turn.X * Step);
	AddControllerPitchInput(Turn.Y * Step);
}
