#include "Crate.h"

#include "Components/StaticMeshComponent.h"
#include "PhysicalMaterials/PhysicalMaterial.h"
#include "RaftShapes.h"
#include "RaftTuning.h"

ACrate::ACrate()
{
	PrimaryActorTick.bCanEverTick = false;

	Box = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Box"));
	SetRootComponent(Box);
	Box->SetMobility(EComponentMobility::Movable);
	Box->SetCollisionProfileName(TEXT("PhysicsActor"));
	Box->SetSimulatePhysics(false);
}

void ACrate::BeginPlay()
{
	Super::BeginPlay();

	const URaftTuning& T = URaftTuning::Get();

	Box->SetStaticMesh(RaftShapes::Cube());
	// The toon look: the engine's one sun left the far sides of a crate black.
	RaftShapes::PaintToon(Box, FLinearColor(0.85f, 0.62f, 0.2f));
	Box->SetWorldScale3D(FVector(T.CrateSize / 100.f));

	Box->SetSimulatePhysics(true);
	Box->SetMassOverrideInKg(NAME_None, T.CrateMass, true);
	Box->SetAngularDamping(0.5f);
}

void ACrate::SetSurface(UPhysicalMaterial* Surface)
{
	Box->SetPhysMaterialOverride(Surface);
}
