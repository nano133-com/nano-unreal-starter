#include "RaftLook.h"

#include "NanoPage.h"

namespace
{
	const TCHAR* HatWord(ERaftHat Hat)
	{
		switch (Hat)
		{
		case ERaftHat::Cap: return TEXT("cap");
		case ERaftHat::Beanie: return TEXT("beanie");
		case ERaftHat::Crown: return TEXT("crown");
		case ERaftHat::TopHat: return TEXT("tophat");
		default: return TEXT("none");
		}
	}

	FString Hex(const FColor& Color)
	{
		return FString::Printf(TEXT("%02x%02x%02x"), Color.R, Color.G, Color.B);
	}
}

FRaftLook FRaftLook::Parse(const FString& Line)
{
	FRaftLook Look;
	FString Word;

	Look.bHasBody = NanoPage::Color(Line, TEXT("body"), Look.Body);
	if (NanoPage::Word(Line, TEXT("hat"), Word))
	{
		Look.Hat = Word == TEXT("cap") ? ERaftHat::Cap
			: Word == TEXT("beanie") ? ERaftHat::Beanie
			: Word == TEXT("crown") ? ERaftHat::Crown
			: Word == TEXT("tophat") ? ERaftHat::TopHat
			: ERaftHat::None;
	}
	if (!NanoPage::Color(Line, TEXT("hatcolor"), Look.HatColor))
	{
		Look.HatColor = FColor::White;
	}
	Look.bSheetOpen = NanoPage::Flag(Line, TEXT("sheet"));
	return Look;
}

FString FRaftLook::Told() const
{
	return FString::Printf(TEXT("worn body=%s hat=%s hatcolor=%s sheet=%d"), bHasBody ? *Hex(Body) : TEXT("none"), HatWord(Hat), *Hex(HatColor), bSheetOpen ? 1 : 0);
}
