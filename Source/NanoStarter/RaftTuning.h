#pragma once

#include "CoreMinimal.h"
#include "Engine/DeveloperSettings.h"
#include "RaftTuning.generated.h"

/**
 * Every number of the game, in one place. The values here are the first guess; Config/DefaultGame.ini
 * ([/Script/NanoStarter.RaftTuning]) overrides any of them with no new build of the code.
 *
 * Units are Unreal's: centimetres, kilograms, seconds, degrees.
 *
 * How the tilt is tuned. The raft floats on four points, FloatRadius from its middle. A weight m at a distance x from the
 * middle tilts the raft by about (m * x) / (W * FloatRadius^2 / FullLoadDepth) radians, where W is the full load
 * (the raft, every crate and the player). A smaller FloatRadius gives a raft that tilts more.
 * With the numbers below, one crate at the edge is about 4 degrees, the player at the edge about 3, and six crates on
 * one half of the deck about 13: near the 17 degrees at which a crate slides by itself.
 */
UCLASS(Config = Game, DefaultConfig, meta = (DisplayName = "Raft Starter"))
class NANOSTARTER_API URaftTuning : public UDeveloperSettings
{
	GENERATED_BODY()

public:
	static const URaftTuning& Get() { return *GetDefault<URaftTuning>(); }

	// --- The sea ---

	/** The height of the water. */
	UPROPERTY(Config, EditAnywhere, Category = "Sea")
	float SeaLevel = 0.f;

	// --- The raft ---

	/** The length of one side of the square deck. */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float RaftSize = 800.f;

	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float RaftThickness = 40.f;

	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float RaftMass = 2000.f;

	/** How far from the middle the four float points are. Smaller: the raft tilts more. */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float FloatRadius = 65.f;

	/** How deep the bottom of the deck sits with the full load on it. */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float FullLoadDepth = 20.f;

	/** A float point pushes no harder below this depth, so a steep tilt is not saved: the raft goes over. */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float MaxFloatDepth = 60.f;

	/** The damping of each float point against its own up and down speed (kg/s). */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float FloatDamping = 7000.f;

	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float RaftAngularDamping = 1.5f;

	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float RaftLinearDamping = 0.2f;

	/** A soft pull that keeps the raft over its start point (1/s^2), and its damping (1/s). */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float HoldStiffness = 2.f;

	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float HoldDamping = 2.f;

	/** The round is lost at this tilt. */
	UPROPERTY(Config, EditAnywhere, Category = "Raft")
	float CapsizeDegrees = 40.f;

	// --- The crates ---

	/** At most GridCells * GridCells less the four middle cells (12 for a grid of 4). */
	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	int32 CrateCount = 12;

	/** The crates stand on a square grid of this many cells a side; the middle is left free for the player. */
	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	int32 GridCells = 4;

	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	float CrateSpacing = 180.f;

	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	float CrateSize = 80.f;

	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	float CrateMass = 150.f;

	/** The friction of the deck and the crates. A crate starts to slide at about atan(Friction): 0.3 is 17 degrees. */
	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	float Friction = 0.3f;

	/** A crate this far under the water is gone. */
	UPROPERTY(Config, EditAnywhere, Category = "Crates")
	float CrateGoneDepth = 60.f;

	// --- The player ---

	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float PlayerMass = 100.f;

	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float WalkSpeed = 450.f;

	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float JumpSpeed = 420.f;

	/** How hard the player pushes a crate that they walk into. */
	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float PushForce = 750000.f;

	/** How much of the player's weight presses on the raft (1 is all of it). */
	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float WeightOnRaft = 1.f;

	/** The player's feet start to lose their grip at this tilt, and have none left at SlideFullDegrees. */
	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float SlideStartDegrees = 12.f;

	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float SlideFullDegrees = 30.f;

	/** 1 is a true slide down the slope; more is a faster slide. */
	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float SlideForceScale = 1.f;

	/** The round is lost when the player's middle is this far under the water. */
	UPROPERTY(Config, EditAnywhere, Category = "Player")
	float PlayerLostDepth = 30.f;

	// --- The camera ---

	UPROPERTY(Config, EditAnywhere, Category = "Camera")
	float CameraDistance = 900.f;

	UPROPERTY(Config, EditAnywhere, Category = "Camera")
	float CameraStartPitch = -35.f;

	/** The speed of the camera on a stick, in degrees a second at full push. */
	UPROPERTY(Config, EditAnywhere, Category = "Camera")
	float StickLookSpeed = 120.f;

	// --- The light ---

	/** The sun: the one directional light. */
	UPROPERTY(Config, EditAnywhere, Category = "Light")
	float SunIntensity = 6.f;

	/** The light of the sky, which fills the sides that the sun does not reach. */
	UPROPERTY(Config, EditAnywhere, Category = "Light")
	float SkyIntensity = 1.f;

	/**
	 * The three flat tones of the toon material (the crates, the hats, the player's body): how bright a face is that looks
	 * away from the sun, across it, and at it. The nano133 kit's character has the same three steps.
	 */
	UPROPERTY(Config, EditAnywhere, Category = "Light")
	float ToneDark = 0.62f;

	UPROPERTY(Config, EditAnywhere, Category = "Light")
	float ToneMid = 0.86f;

	UPROPERTY(Config, EditAnywhere, Category = "Light")
	float ToneBright = 1.f;

	// --- The round ---

	/** Seconds between the end of a round and the start of the next one. */
	UPROPERTY(Config, EditAnywhere, Category = "Round")
	float RestartDelay = 4.f;
};
