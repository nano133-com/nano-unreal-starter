#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "RaftHUD.generated.h"

/** The grey box's words, drawn on the canvas with the engine's own font (no UI assets): the count, the time, the tilt, the result. */
UCLASS()
class NANOSTARTER_API ARaftHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;

private:
	void Line(const FString& Words, float X, float Y, float Scale, const FLinearColor& Color);
	void Middle(const FString& Words, float Y, float Scale, const FLinearColor& Color);
};
