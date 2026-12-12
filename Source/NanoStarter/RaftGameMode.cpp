#include "RaftGameMode.h"

#include "NanoPage.h"

#include "Components/DirectionalLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Crate.h"
#include "Engine/DirectionalLight.h"
#include "Engine/SkyLight.h"
#include "Engine/StaticMeshActor.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "PhysicalMaterials/PhysicalMaterial.h"
#include "Raft.h"
#include "RaftCharacter.h"
#include "RaftHUD.h"
#include "RaftShapes.h"
#include "RaftTuning.h"

ARaftGameMode::ARaftGameMode()
{
	PrimaryActorTick.bCanEverTick = true;
	// The game waits while a sheet of the web page is open, and this tick is what hears the page say that the sheet closed.
	PrimaryActorTick.bTickEvenWhenPaused = true;
	DefaultPawnClass = ARaftCharacter::StaticClass();
	HUDClass = ARaftHUD::StaticClass();
}

void ARaftGameMode::InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage)
{
	Super::InitGame(MapName, Options, ErrorMessage);
	// Before any player arrives, so the raft is there when the player's body is made.
	BuildScene();
	NanoPage::Install();
}

void ARaftGameMode::BuildScene()
{
	UWorld* World = GetWorld();
	const URaftTuning& T = URaftTuning::Get();

	// One surface for the deck and the crates: their friction decides the tilt at which a crate slides by itself.
	Surface = NewObject<UPhysicalMaterial>(this);
	Surface->Friction = T.Friction;
	Surface->StaticFriction = T.Friction;

	// The sea: a flat blue plane with no collision. The basic plane is 100 cm a side.
	if (AStaticMeshActor* Sea = World->SpawnActor<AStaticMeshActor>(FVector(0.f, 0.f, T.SeaLevel), FRotator::ZeroRotator))
	{
		UStaticMeshComponent* Water = Sea->GetStaticMeshComponent();
		Water->SetMobility(EComponentMobility::Movable);
		Water->SetStaticMesh(RaftShapes::Plane());
		Water->SetWorldScale3D(FVector(2000.f, 2000.f, 1.f));
		Water->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Water->SetCastShadow(false);
		RaftShapes::Paint(Water, FLinearColor(0.05f, 0.32f, 0.55f));
	}

	// The sun and the sky. The web build draws with the engine's mobile renderer, and that one lights with ONE directional
	// light: a second one (a fill) does nothing there, and the sides away from the sun are black on a lit material. The
	// sky light below does NOT fill them in a web build (a game that copied it saw no change). What keeps this game's
	// things from going black is the toon material (RaftShapes::PaintToon), which asks the engine for no light.
	if (ADirectionalLight* Sun = World->SpawnActor<ADirectionalLight>(FVector(0.f, 0.f, 1000.f), RaftShapes::SunTurn()))
	{
		if (ULightComponent* Light = Sun->GetLightComponent())
		{
			Light->SetMobility(EComponentMobility::Movable);
			// Set the turn again after the spawn, and only now: the engine refuses to turn a light that is not movable.
			// A directional light actor has a turn of its own (pitch -46), and a spawn multiplies the given turn with it:
			// the sun would point nearly straight down, with every upright side dark, and the toon material's tones
			// (which take SunTurn) would not agree with the shadows.
			Light->SetWorldRotation(RaftShapes::SunTurn());
			Light->SetIntensity(T.SunIntensity);
		}
	}
	World->SpawnActor<ASkyAtmosphere>(FVector::ZeroVector, FRotator::ZeroRotator);
	if (ASkyLight* Sky = World->SpawnActor<ASkyLight>(FVector(0.f, 0.f, 300.f), FRotator::ZeroRotator))
	{
		if (USkyLightComponent* Light = Sky->GetLightComponent())
		{
			Light->SetMobility(EComponentMobility::Movable);
			// The sea is under the horizon: its blue lights the undersides.
			Light->bLowerHemisphereIsBlack = false;
			Light->SetIntensity(T.SkyIntensity);
			Light->RecaptureSky();
		}
	}

	// The raft, with the bottom of its deck at the depth that the full load gives it.
	const FVector RaftHome(0.f, 0.f, T.SeaLevel - T.FullLoadDepth + T.RaftThickness * 0.5f);
	Raft = World->SpawnActor<ARaft>(RaftHome, FRotator::ZeroRotator);
	if (Raft)
	{
		Raft->SetSurface(Surface);
	}

	SpawnCrates();
	State = ERaftRound::Playing;
	Elapsed = 0.f;
}

void ARaftGameMode::SpawnCrates()
{
	UWorld* World = GetWorld();
	const URaftTuning& T = URaftTuning::Get();

	const float Top = T.SeaLevel - T.FullLoadDepth + T.RaftThickness;
	const float Z = Top + T.CrateSize * 0.5f + 2.f;
	const int32 Cells = FMath::Max(T.GridCells, 2);

	for (int32 Row = 0; Row < Cells && Crates.Num() < T.CrateCount; ++Row)
	{
		for (int32 Column = 0; Column < Cells && Crates.Num() < T.CrateCount; ++Column)
		{
			const float X = (Row - (Cells - 1) * 0.5f) * T.CrateSpacing;
			const float Y = (Column - (Cells - 1) * 0.5f) * T.CrateSpacing;
			// The middle stays free: the player starts there.
			if (FMath::Abs(X) < T.CrateSpacing && FMath::Abs(Y) < T.CrateSpacing)
			{
				continue;
			}
			if (ACrate* Crate = World->SpawnActor<ACrate>(FVector(X, Y, Z), FRotator::ZeroRotator))
			{
				Crate->SetSurface(Surface);
				Crates.Add(Crate);
			}
		}
	}
}

FVector ARaftGameMode::PlayerStartPoint() const
{
	const URaftTuning& T = URaftTuning::Get();
	// Over the middle of the deck: the top of the deck, the body's half height (88) and a short drop.
	return FVector(0.f, 0.f, T.SeaLevel - T.FullLoadDepth + T.RaftThickness + 88.f + 30.f);
}

void ARaftGameMode::RestartPlayer(AController* NewPlayer)
{
	// The empty map has no player start: the player starts over the raft.
	if (NewPlayer)
	{
		RestartPlayerAtTransform(NewPlayer, FTransform(FRotator::ZeroRotator, PlayerStartPoint()));
	}
}

float ARaftGameMode::TiltDegrees() const
{
	return Raft ? Raft->TiltDegrees() : 0.f;
}

void ARaftGameMode::StartRound()
{
	for (ACrate* Crate : Crates)
	{
		if (Crate)
		{
			Crate->Destroy();
		}
	}
	Crates.Reset();

	if (Raft)
	{
		Raft->ResetRaft();
	}
	SpawnCrates();

	if (APlayerController* Player = GetWorld()->GetFirstPlayerController())
	{
		if (ARaftCharacter* Body = Cast<ARaftCharacter>(Player->GetPawn()))
		{
			Body->TeleportTo(PlayerStartPoint(), FRotator::ZeroRotator, false, true);
			Body->ResetForRound();
		}
		else
		{
			// The body is gone (the world's floor took it): make a new one.
			RestartPlayer(Player);
		}
	}

	State = ERaftRound::Playing;
	Elapsed = 0.f;
}

void ARaftGameMode::EndRound(ERaftRound Result)
{
	State = Result;
	NextRoundIn = URaftTuning::Get().RestartDelay;
	if (Result == ERaftRound::LostFell)
	{
		const APlayerController* Player = GetWorld()->GetFirstPlayerController();
		if (ARaftCharacter* Body = Player ? Cast<ARaftCharacter>(Player->GetPawn()) : nullptr)
		{
			Body->HoldStill();
		}
	}
	if (Result == ERaftRound::Won && (Best <= 0.f || Elapsed < Best))
	{
		Best = Elapsed;
	}
	// 1 won, 2 fell in, 3 tipped.
	NanoPage::Tell(FString::Printf(TEXT("round result=%d seconds=%.2f crates=%d"), int32(Result), Elapsed, Crates.Num()));
}

void ARaftGameMode::ReadPage()
{
	FString Line;
	const bool bNew = NanoPage::Poll(Line);
	if (bNew)
	{
		const FRaftLook Next = FRaftLook::Parse(Line);
		if (Next.bSheetOpen != Page.bSheetOpen || !bPageSpoke)
		{
			UGameplayStatics::SetGamePaused(this, Next.bSheetOpen);
		}
		Page = Next;
		bPageSpoke = true;
	}

	// The body that is in the world now wears the look: after a new state, and after the game made a new body.
	const APlayerController* Player = GetWorld()->GetFirstPlayerController();
	ARaftCharacter* Body = Player ? Cast<ARaftCharacter>(Player->GetPawn()) : nullptr;
	if (bPageSpoke && Body && (bNew || Dressed.Get() != Body))
	{
		Body->Wear(Page);
		Dressed = Body;
		NanoPage::Tell(Page.Told());
	}
}

void ARaftGameMode::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	ReadPage();
	if (GetWorld()->IsPaused())
	{
		return;
	}

	const URaftTuning& T = URaftTuning::Get();

	if (State != ERaftRound::Playing)
	{
		NextRoundIn -= DeltaSeconds;
		if (NextRoundIn <= 0.f)
		{
			StartRound();
		}
		return;
	}

	Elapsed += DeltaSeconds;

	// A crate in the sea is gone.
	for (int32 Index = Crates.Num() - 1; Index >= 0; --Index)
	{
		ACrate* Crate = Crates[Index];
		if (!Crate || Crate->GetActorLocation().Z < T.SeaLevel - T.CrateGoneDepth)
		{
			if (Crate)
			{
				Crate->Destroy();
			}
			Crates.RemoveAt(Index);
		}
	}

	const APlayerController* Player = GetWorld()->GetFirstPlayerController();
	const APawn* Body = Player ? Player->GetPawn() : nullptr;
	if (!Body || Body->GetActorLocation().Z < T.SeaLevel - T.PlayerLostDepth)
	{
		EndRound(ERaftRound::LostFell);
	}
	else if (TiltDegrees() > T.CapsizeDegrees)
	{
		EndRound(ERaftRound::LostTipped);
	}
	else if (Crates.Num() == 0)
	{
		EndRound(ERaftRound::Won);
	}
}
