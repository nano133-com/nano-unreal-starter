#include "NanoPage.h"

#include "Containers/Ticker.h"

// __EMSCRIPTEN__ is the compiler's own word for a web build, so no other platform needs to know the engine's name for it.
#ifdef __EMSCRIPTEN__
#include <atomic>
#include <emscripten/em_asm.h>
#include <emscripten/threading.h>

namespace
{
	// The page writes one line here and sets the flag; the game reads the line and clears the flag. The same hand-over as the
	// engine's own command channel (WasmPageBridge.cpp), which found that a call that waits across the two threads stops the game.
	constexpr int32 StateSize = 256;
	alignas(4) char GState[StateSize];
	std::atomic<int32> GStateFull{ 0 };

	// The other way: the game writes its lines here (one a row) and sets the flag; the page reads them and clears the flag.
	constexpr int32 OutSize = 2048;
	alignas(4) char GOut[OutSize];
	std::atomic<int32> GOutFull{ 0 };

	// The body: the page writes its bytes here while the count is -1, then sets the count. The game copies them and sets -1.
	constexpr int32 BodySize = 4 * 1024 * 1024;
	alignas(8) uint8 GBody[BodySize];
	std::atomic<int32> GBodyBytes{ -1 };

	// The pose: the page adds one to the number, writes, and adds one again. An odd number, or a number that changed while
	// the game read, means that the page was writing: the game reads again.
	constexpr int32 PoseFloats = 1 + 12 * 100;
	alignas(4) float GPose[PoseFloats];
	std::atomic<int32> GPoseWrites{ 0 };

	// What the player's body does, for the page's animation. Single numbers: the page may read one of them a frame late.
	constexpr int32 MotionFloats = 8;
	alignas(4) float GMotion[MotionFloats];
}
#endif

namespace
{
	TArray<uint8> GKeptBody;

	/** The lines that the page has not taken yet. Game thread only. */
	TArray<FString> GOutQueue;
	constexpr int32 MaxQueued = 64;
	constexpr int32 MaxLine = 200;

	/** Printable ASCII only: the page reads the bytes as they are. */
	FString Plain(const FString& Line)
	{
		FString Out;
		Out.Reserve(FMath::Min(Line.Len(), MaxLine));
		for (const TCHAR Letter : Line)
		{
			if (Out.Len() >= MaxLine)
			{
				break;
			}
			Out.AppendChar(Letter >= 32 && Letter < 127 ? Letter : TEXT('?'));
		}
		return Out;
	}

#ifdef __EMSCRIPTEN__
	/** Hands the waiting lines to the page, when the page took the ones before. Each frame, in a pause too. */
	bool Pump(float)
	{
		if (GOutQueue.Num() == 0 || GOutFull.load(std::memory_order_acquire) != 0)
		{
			return true;
		}
		int32 At = 0;
		int32 Taken = 0;
		for (const FString& Line : GOutQueue)
		{
			// A line, its row end, and the zero at the end of all of them.
			if (At + Line.Len() + 2 > OutSize)
			{
				break;
			}
			for (const TCHAR Letter : Line)
			{
				GOut[At++] = char(Letter);
			}
			GOut[At++] = '\n';
			++Taken;
		}
		GOut[At] = 0;
		GOutQueue.RemoveAt(0, Taken);
		GOutFull.store(1, std::memory_order_release);
		return true;
	}
#endif
}

bool NanoPage::Word(const FString& Line, const TCHAR* Key, FString& Out)
{
	// A word starts the line or follows a space, so "hat=" never matches inside "that=".
	const FString Match = FString(Key) + TEXT("=");
	int32 From = 0;
	while (From < Line.Len())
	{
		const int32 At = Line.Find(Match, ESearchCase::CaseSensitive, ESearchDir::FromStart, From);
		if (At == INDEX_NONE)
		{
			return false;
		}
		if (At == 0 || Line[At - 1] == TEXT(' '))
		{
			int32 End = At + Match.Len();
			while (End < Line.Len() && Line[End] != TEXT(' '))
			{
				++End;
			}
			Out = Line.Mid(At + Match.Len(), End - At - Match.Len());
			return true;
		}
		From = At + 1;
	}
	return false;
}

bool NanoPage::Color(const FString& Line, const TCHAR* Key, FColor& Out)
{
	FString Value;
	if (!Word(Line, Key, Value) || Value.Len() != 6)
	{
		return false;
	}
	for (const TCHAR Letter : Value)
	{
		if (!FChar::IsHexDigit(Letter))
		{
			return false;
		}
	}
	Out = FColor::FromHex(Value);
	Out.A = 255;
	return true;
}

bool NanoPage::Flag(const FString& Line, const TCHAR* Key)
{
	FString Value;
	return Word(Line, Key, Value) && Value == TEXT("1");
}

void NanoPage::Install()
{
#ifdef __EMSCRIPTEN__
	static bool bInstalled = false;
	if (bInstalled)
	{
		return;
	}
	bInstalled = true;

	FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateStatic(&Pump));

	// On the browser's main thread. Every comma below is inside ( ): the macro's own arguments are split at any other comma.
	MAIN_THREAD_ASYNC_EM_ASM({
		if (typeof window === 'undefined' || window.nanoPage) { return; }
		var Buffer = $0;
		var Flag = $1;
		var Size = $2;
		var Next = null;
		var Drain = function() {
			var Full = new Int32Array(HEAP8.buffer, Flag, 1);
			if (Next === null || Atomics.load(Full, 0) !== 0) { return; }
			var Bytes = new Uint8Array(HEAP8.buffer, Buffer, Size);
			var Length = 0;
			for (var Index = 0; Index < Next.length && Length < Size - 1; ++Index) {
				var Code = Next.charCodeAt(Index);
				Bytes[Length++] = Code >= 32 && Code < 127 ? Code : 63;
			}
			Bytes[Length] = 0;
			Next = null;
			Atomics.store(Full, 0, 1);
		};
		var BodyAt = $3;
		var BodyFlag = $4;
		var BodySize = $5;
		var PoseAt = $6;
		var PoseWrites = $7;
		var PoseSize = $8;
		var MotionAt = $9;
		var MotionSize = $10;
		var OutAt = $11;
		var OutFlag = $12;
		var OutSize = $13;
		var NextBody = null;
		var DrainBody = function() {
			var Count = new Int32Array(HEAP8.buffer, BodyFlag, 1);
			if (NextBody === null || Atomics.load(Count, 0) !== -1) { return; }
			new Uint8Array(HEAP8.buffer, BodyAt, NextBody.length).set(NextBody);
			Atomics.store(Count, 0, NextBody.length);
			NextBody = null;
		};
		var DrainOut = function() {
			var Full = new Int32Array(HEAP8.buffer, OutFlag, 1);
			if (Atomics.load(Full, 0) !== 1) { return; }
			var Bytes = new Uint8Array(HEAP8.buffer, OutAt, OutSize);
			var Line = String();
			var Lines = new Array();
			for (var Index = 0; Index < OutSize && Bytes[Index] !== 0; ++Index) {
				if (Bytes[Index] === 10) { Lines.push(Line); Line = String(); }
				else { Line += String.fromCharCode(Bytes[Index]); }
			}
			Atomics.store(Full, 0, 0);
			Lines.forEach(function(Told) { window.dispatchEvent(new CustomEvent('nano-game', { detail: Told })); });
		};
		window.nanoPage = {};
		window.nanoPage.set = function(State) { Next = String(State); Drain(); };
		window.nanoPage.bodyLimit = BodySize;
		window.nanoPage.poseLimit = PoseSize;
		window.nanoPage.body = function(Bytes) {
			if (!(Bytes instanceof Uint8Array) || Bytes.length > BodySize) { return false; }
			NextBody = Bytes;
			DrainBody();
			return true;
		};
		window.nanoPage.pose = function(Floats) {
			if (!(Floats instanceof Float32Array) || Floats.length > PoseSize) { return false; }
			var Writes = new Int32Array(HEAP8.buffer, PoseWrites, 1);
			Atomics.add(Writes, 0, 1);
			new Float32Array(HEAP8.buffer, PoseAt, Floats.length).set(Floats);
			Atomics.add(Writes, 0, 1);
			return true;
		};
		window.nanoPage.motion = function() { return new Float32Array(HEAP8.buffer, MotionAt, MotionSize).slice(); };
		setInterval(function() { Drain(); DrainBody(); DrainOut(); }, 16);
		window.dispatchEvent(new CustomEvent('nano-page'));
	}, double(UPTRINT(GState)), double(UPTRINT(&GStateFull)), StateSize,
		double(UPTRINT(GBody)), double(UPTRINT(&GBodyBytes)), BodySize,
		double(UPTRINT(GPose)), double(UPTRINT(&GPoseWrites)), PoseFloats,
		double(UPTRINT(GMotion)), MotionFloats,
		double(UPTRINT(GOut)), double(UPTRINT(&GOutFull)), OutSize);
#endif
}

bool NanoPage::Poll(FString& Out)
{
#ifdef __EMSCRIPTEN__
	if (GStateFull.load(std::memory_order_acquire) == 0)
	{
		return false;
	}
	GState[StateSize - 1] = 0;
	Out = FString(ANSI_TO_TCHAR(GState));
	GStateFull.store(0, std::memory_order_release);
	return true;
#else
	return false;
#endif
}

void NanoPage::Tell(const FString& Line)
{
	const FString Told = Plain(Line);
	if (Told.IsEmpty())
	{
		return;
	}
#ifdef __EMSCRIPTEN__
	if (GOutQueue.Num() >= MaxQueued)
	{
		GOutQueue.RemoveAt(0);
	}
	GOutQueue.Add(Told);
#endif
}

bool NanoPage::TakeBody()
{
#ifdef __EMSCRIPTEN__
	const int32 Count = GBodyBytes.load(std::memory_order_acquire);
	if (Count < 0)
	{
		return false;
	}
	GKeptBody.SetNumUninitialized(FMath::Min(Count, BodySize));
	FMemory::Memcpy(GKeptBody.GetData(), GBody, GKeptBody.Num());
	GBodyBytes.store(-1, std::memory_order_release);
	return true;
#else
	return false;
#endif
}

const TArray<uint8>& NanoPage::Body()
{
	return GKeptBody;
}

bool NanoPage::ReadPose(TArray<float>& Out)
{
#ifdef __EMSCRIPTEN__
	for (int32 Try = 0; Try < 3; ++Try)
	{
		const int32 Before = GPoseWrites.load(std::memory_order_acquire);
		if (Before == 0)
		{
			return false;
		}
		if (Before & 1)
		{
			continue;
		}
		float Copy[PoseFloats];
		FMemory::Memcpy(Copy, GPose, sizeof(Copy));
		if (GPoseWrites.load(std::memory_order_acquire) != Before)
		{
			continue;
		}
		// The first number is the count of matrices. Anything else is not a pose.
		const float Count = Copy[0];
		if (!(Count >= 1.f) || Count > float((PoseFloats - 1) / 12) || Count != FMath::FloorToFloat(Count))
		{
			return false;
		}
		const int32 Numbers = 1 + 12 * int32(Count);
		for (int32 Index = 1; Index < Numbers; ++Index)
		{
			if (!FMath::IsFinite(Copy[Index]))
			{
				return false;
			}
		}
		Out.SetNumUninitialized(Numbers);
		FMemory::Memcpy(Out.GetData(), Copy, Numbers * sizeof(float));
		return true;
	}
#endif
	return false;
}

void NanoPage::TellMotion(float Speed, bool bAirborne, float VerticalSpeed)
{
#ifdef __EMSCRIPTEN__
	GMotion[0] = Speed;
	GMotion[1] = bAirborne ? 1.f : 0.f;
	GMotion[2] = VerticalSpeed;
#endif
}
