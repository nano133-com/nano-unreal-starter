#include "Raft.h"

#include "Components/StaticMeshComponent.h"
#include "Engine/World.h"
#include "PhysicalMaterials/PhysicalMaterial.h"
#include "RaftShapes.h"
#include "RaftTuning.h"

ARaft::ARaft()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PrePhysics;

	Deck = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Deck"));
	SetRootComponent(Deck);
	Deck->SetMobility(EComponentMobility::Movable);
	Deck->SetCollisionProfileName(TEXT("PhysicsActor"));
	Deck->SetSimulatePhysics(false);
}

void ARaft::BeginPlay()
{
	Super::BeginPlay();

	const URaftTuning& T = URaftTuning::Get();

	Deck->SetStaticMesh(RaftShapes::Cube());
	RaftShapes::Paint(Deck, FLinearColor(0.55f, 0.36f, 0.18f));
	// The basic cube is 100 cm a side.
	Deck->SetWorldScale3D(FVector(T.RaftSize / 100.f, T.RaftSize / 100.f, T.RaftThickness / 100.f));

	Home = GetActorLocation();

	Deck->SetSimulatePhysics(true);
	Deck->SetMassOverrideInKg(NAME_None, T.RaftMass, true);
	Deck->SetLinearDamping(T.RaftLinearDamping);
	Deck->SetAngularDamping(T.RaftAngularDamping);

	// The four points hold the full load (the raft, every crate, the player) at FullLoadDepth.
	const float Gravity = FMath::Abs(GetWorld()->GetGravityZ());
	const float FullLoad = (T.RaftMass + T.CrateCount * T.CrateMass + T.PlayerMass) * Gravity;
	FloatStiffness = FullLoad / (4.f * FMath::Max(T.FullLoadDepth, 1.f));
}

void ARaft::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	if (!Deck->IsSimulatingPhysics())
	{
		return;
	}

	const URaftTuning& T = URaftTuning::Get();
	const FVector Middle = Deck->GetComponentLocation();
	const FQuat Turn = Deck->GetComponentQuat();

	// The floats: a spring each, up only, with damping against the point's own up and down speed.
	for (int32 X = -1; X <= 1; X += 2)
	{
		for (int32 Y = -1; Y <= 1; Y += 2)
		{
			const FVector Local(X * T.FloatRadius, Y * T.FloatRadius, -T.RaftThickness * 0.5f);
			const FVector Point = Middle + Turn.RotateVector(Local);
			const float Depth = T.SeaLevel - Point.Z;
			if (Depth <= 0.f)
			{
				continue;
			}
			const float Speed = Deck->GetPhysicsLinearVelocityAtPoint(Point).Z;
			const float Push = FloatStiffness * FMath::Min(Depth, T.MaxFloatDepth) - T.FloatDamping * Speed;
			Deck->AddForceAtLocation(FVector(0.f, 0.f, FMath::Max(Push, 0.f)), Point);
		}
	}

	// A soft pull to the start point, so a push never sends the raft out of the camera's view.
	const FVector Away = Middle - Home;
	const FVector Speed = Deck->GetPhysicsLinearVelocity();
	const FVector Hold(-T.HoldStiffness * Away.X - T.HoldDamping * Speed.X, -T.HoldStiffness * Away.Y - T.HoldDamping * Speed.Y, 0.f);
	Deck->AddForce(Hold, NAME_None, true);
}

float ARaft::TiltDegrees() const
{
	const float Up = Deck->GetUpVector().Z;
	return FMath::RadiansToDegrees(FMath::Acos(FMath::Clamp(Up, -1.f, 1.f)));
}

float ARaft::DeckTopZ() const
{
	return Deck->GetComponentLocation().Z + URaftTuning::Get().RaftThickness * 0.5f;
}

void ARaft::ResetRaft()
{
	Deck->SetWorldLocationAndRotation(Home, FRotator::ZeroRotator, false, nullptr, ETeleportType::ResetPhysics);
	Deck->SetPhysicsLinearVelocity(FVector::ZeroVector);
	Deck->SetPhysicsAngularVelocityInDegrees(FVector::ZeroVector);
}

void ARaft::SetSurface(UPhysicalMaterial* Surface)
{
	Deck->SetPhysMaterialOverride(Surface);
}
