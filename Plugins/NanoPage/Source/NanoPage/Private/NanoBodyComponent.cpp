#include "NanoBodyComponent.h"

#include "Camera/PlayerCameraManager.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/Actor.h"
#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "NanoPage.h"
#include "NanoToon.h"
#include "ProceduralMeshComponent.h"

UNanoBodyComponent::UNanoBodyComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	// A new body from the page must show while a sheet of the page is open, and an open sheet is often a pause.
	PrimaryComponentTick.bTickEvenWhenPaused = true;
}

void UNanoBodyComponent::BeginPlay()
{
	Super::BeginPlay();

	auto Part = [this](USceneComponent* Parent) -> USceneComponent*
	{
		USceneComponent* Made = NewObject<USceneComponent>(GetOwner());
		Made->SetupAttachment(Parent);
		Made->RegisterComponent();
		return Made;
	};
	auto Mesh = [this](USceneComponent* Parent) -> UProceduralMeshComponent*
	{
		UProceduralMeshComponent* Made = NewObject<UProceduralMeshComponent>(GetOwner());
		Made->SetupAttachment(Parent);
		Made->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Made->RegisterComponent();
		return Made;
	};

	Root = Part(this);
	Toon = Mesh(Root);
	// The hull is a little larger than the body: its shadow would be a second, wider shadow.
	Ink = Mesh(Root);
	Ink->SetCastShadow(false);
	HeadFrame = Part(Root);

	// A body component that is made after the page gave the shapes (a new round's player, say) takes the shapes that were kept.
	if (NanoPage::Body().Num() > 0)
	{
		UseBody(NanoPage::Body());
	}
}

void UNanoBodyComponent::SetMotion(float GroundSpeed, bool bAirborne, float VerticalSpeed)
{
	bMotionSet = true;
	MotionGround = GroundSpeed;
	MotionUp = VerticalSpeed;
	bMotionAir = bAirborne;
}

void UNanoBodyComponent::UseBody(const TArray<uint8>& Bytes)
{
	FString Why;
	if (Bytes.Num() == 0 || !Skin.Read(Bytes, Why))
	{
		if (Bytes.Num() > 0)
		{
			UE_LOG(LogTemp, Warning, TEXT("The page's body was refused: %s."), *Why);
		}
		DropBody();
		return;
	}

	Root->SetRelativeScale3D(FVector(FMath::Max(Height, 1.f) / Skin.UnitHeight));

	// Three vertices are one triangle, in the page's order.
	auto Build = [this](UProceduralMeshComponent* Target, const FNanoSkin::FPart& Part, const TArray<FColor>& Colors)
	{
		Target->ClearAllMeshSections();
		if (Part.Place.Num() == 0)
		{
			return;
		}
		TArray<int32> Triangles;
		Triangles.SetNumUninitialized(Part.Place.Num());
		for (int32 Index = 0; Index < Triangles.Num(); ++Index)
		{
			Triangles[Index] = Index;
		}
		Skin.Pose(Part, nullptr, 0.f, Places, Normals);
		Target->CreateMeshSection(0, Places, Triangles, Normals, TArray<FVector2D>(), Colors, TArray<FProcMeshTangent>(), false);
	};
	Build(Toon, Skin.Toon, Skin.ToonColor);
	Build(Ink, Skin.Ink, TArray<FColor>());

	NanoToon::Paint(Toon, FLinearColor::White, SunTurn, Tones);
	UMaterialInterface* Line = NanoToon::Ink();
	UMaterialInstanceDynamic* Dark = Line ? Ink->CreateDynamicMaterialInstance(0, Line) : nullptr;
	if (Dark)
	{
		Dark->SetVectorParameterValue(TEXT("Color"), Skin.InkColor);
	}
	else
	{
		// No ink material in this build: no line is better than a hull in the wrong look.
		Ink->ClearAllMeshSections();
	}

	Toon->SetVisibility(true);
	Ink->SetVisibility(true);
	// Until the first pose: over the top of the kit's first body.
	HeadFrame->SetRelativeTransform(FTransform(FVector(0.f, 0.f, Skin.UnitHeight)));
	PoseNow.Reset();
	NanoPage::Tell(FString::Printf(TEXT("body ok=1 toon=%d ink=%d bones=%d"), Skin.Toon.Place.Num(), Skin.Ink.Place.Num(), Skin.Bones));
	OnBody.Broadcast(true);
}

void UNanoBodyComponent::DropBody()
{
	Skin.Empty();
	Toon->ClearAllMeshSections();
	Ink->ClearAllMeshSections();
	NanoPage::Tell(TEXT("body ok=0 toon=0 ink=0 bones=0"));
	OnBody.Broadcast(false);
}

void UNanoBodyComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	if (!Root)
	{
		return;
	}

	if (NanoPage::TakeBody())
	{
		UseBody(NanoPage::Body());
	}

	// What the page's animation needs, in the kit's own units: metres a second for a body of the kit's own size.
	const AActor* Owner = GetOwner();
	if (!bMotionSet && Owner)
	{
		const FVector Velocity = Owner->GetVelocity();
		const ACharacter* Walker = Cast<ACharacter>(Owner);
		MotionGround = Velocity.Size2D();
		MotionUp = Velocity.Z;
		bMotionAir = Walker && Walker->GetCharacterMovement() && Walker->GetCharacterMovement()->IsFalling();
	}
	const float Scale = FMath::Max(Root->GetComponentScale().Z, 0.01f);
	const float Unit = 100.f * Scale;
	// In a pause the body stands: the numbers of the last frame before it would keep the legs running.
	const bool bPaused = GetWorld() && GetWorld()->IsPaused();
	NanoPage::TellMotion(bPaused ? 0.f : MotionGround / Unit, bMotionAir, bPaused ? 0.f : MotionUp / Unit);

	if (Skin.IsEmpty())
	{
		return;
	}

	// A pose is good for this body when it has a matrix for each bone. One more is the head's frame.
	const bool bFresh = NanoPage::ReadPose(PoseNow);
	const int32 Matrices = PoseNow.Num() > 0 ? int32(PoseNow[0]) : 0;
	if (Matrices < Skin.Bones)
	{
		return;
	}
	const float* Pose = PoseNow.GetData() + 1;

	if (bFresh)
	{
		Skin.Pose(Skin.Toon, Pose, 0.f, Places, Normals);
		Toon->UpdateMeshSection(0, Places, Normals, TArray<FVector2D>(), TArray<FColor>(), TArray<FProcMeshTangent>());

		if (Matrices > Skin.Bones)
		{
			const float* M = Pose + FNanoSkin::MatrixFloats * Skin.Bones;
			const FMatrix Frame(FVector(M[0], M[4], M[8]), FVector(M[1], M[5], M[9]), FVector(M[2], M[6], M[10]), FVector(M[3], M[7], M[11]));
			if (!FMath::IsNearlyZero(Frame.Determinant()))
			{
				HeadFrame->SetRelativeTransform(FTransform(Frame));
			}
		}
	}

	// The ink line keeps one width on the screen: the hull is pushed out by that many pixels at the body's distance. It is
	// made again each frame, because the camera moves when the body does not.
	if (Skin.Ink.Place.Num() > 0 && Ink->GetNumSections() > 0)
	{
		float Push = 0.f;
		const APlayerCameraManager* Eye = UGameplayStatics::GetPlayerCameraManager(this, 0);
		FVector2D Screen(0.f, 0.f);
		if (GEngine && GEngine->GameViewport)
		{
			GEngine->GameViewport->GetViewportSize(Screen);
		}
		if (Eye && Screen.X > 1.f)
		{
			const float Distance = FVector::Dist(Eye->GetCameraLocation(), GetComponentLocation());
			const float Wide = 2.f * Distance * FMath::Tan(FMath::DegreesToRadians(Eye->GetFOVAngle() * 0.5f));
			Push = Skin.InkPixels * Wide / Screen.X / Scale;
		}
		Skin.Pose(Skin.Ink, Pose, Push, Places, Normals);
		Ink->UpdateMeshSection(0, Places, Normals, TArray<FVector2D>(), TArray<FColor>(), TArray<FProcMeshTangent>());
	}
}
