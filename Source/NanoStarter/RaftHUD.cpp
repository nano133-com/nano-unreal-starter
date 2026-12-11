#include "RaftHUD.h"

#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/World.h"
#include "RaftGameMode.h"
#include "RaftTuning.h"

void ARaftHUD::Line(const FString& Words, float X, float Y, float Scale, const FLinearColor& Color)
{
	DrawText(Words, Color, X, Y, GEngine ? GEngine->GetLargeFont() : nullptr, Scale, false);
}

void ARaftHUD::Middle(const FString& Words, float Y, float Scale, const FLinearColor& Color)
{
	UFont* Font = GEngine ? GEngine->GetLargeFont() : nullptr;
	float Width = 0.f;
	float Height = 0.f;
	GetTextSize(Words, Width, Height, Font, Scale);
	DrawText(Words, Color, (Canvas->SizeX - Width) * 0.5f, Y, Font, Scale, false);
}

void ARaftHUD::DrawHUD()
{
	Super::DrawHUD();

	const ARaftGameMode* Game = GetWorld() ? GetWorld()->GetAuthGameMode<ARaftGameMode>() : nullptr;
	if (!Game || !Canvas)
	{
		return;
	}

	// One size for a phone and a desktop: the words follow the shorter side of the screen.
	const float Unit = FMath::Min(Canvas->SizeX, Canvas->SizeY) / 720.f;
	const float Small = 1.6f * Unit;
	const float Big = 3.2f * Unit;
	const float Edge = 24.f * Unit;
	const float Row = 34.f * Unit;
	const FLinearColor White(1.f, 1.f, 1.f);
	const FLinearColor Warn(1.f, 0.75f, 0.2f);

	const float Tilt = Game->TiltDegrees();
	const float Limit = URaftTuning::Get().CapsizeDegrees;

	Line(FString::Printf(TEXT("Crates: %d"), Game->CratesLeft()), Edge, Edge, Small, White);
	Line(FString::Printf(TEXT("Time: %.1f"), Game->Seconds()), Edge, Edge + Row, Small, White);
	Line(FString::Printf(TEXT("Tilt: %.0f of %.0f"), Tilt, Limit), Edge, Edge + Row * 2.f, Small, Tilt > Limit * 0.6f ? Warn : White);
	if (Game->BestSeconds() > 0.f)
	{
		Line(FString::Printf(TEXT("Best: %.1f"), Game->BestSeconds()), Edge, Edge + Row * 3.f, Small, White);
	}

	const float Centre = Canvas->SizeY * 0.3f;
	if (Game->Waiting())
	{
		// A sheet of the web page is over the game: the round's clock and the sea stand still.
		Middle(TEXT("Paused"), Centre, Small * 1.3f, White);
		return;
	}
	switch (Game->Round())
	{
	case ERaftRound::Playing:
		if (Game->Seconds() < 4.f)
		{
			Middle(TEXT("Push the crates off."), Centre, Small * 1.3f, White);
			Middle(TEXT("Don't tip the raft."), Centre + Row * 1.4f, Small * 1.3f, White);
		}
		break;
	case ERaftRound::Won:
		Middle(TEXT("All off!"), Centre, Big, White);
		Middle(FString::Printf(TEXT("%.1f seconds"), Game->Seconds()), Centre + Row * 2.4f, Small * 1.3f, White);
		break;
	case ERaftRound::LostFell:
		Middle(TEXT("You fell in."), Centre, Big, Warn);
		break;
	case ERaftRound::LostTipped:
		Middle(TEXT("You tipped the raft."), Centre, Big, Warn);
		break;
	}
	if (Game->Round() != ERaftRound::Playing)
	{
		Middle(FString::Printf(TEXT("Again in %d"), FMath::CeilToInt(FMath::Max(Game->SecondsToNextRound(), 0.f))), Centre + Row * 4.f, Small, White);
	}
}
