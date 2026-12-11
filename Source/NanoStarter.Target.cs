using UnrealBuildTool;

public class NanoStarterTarget : TargetRules
{
	public NanoStarterTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("NanoStarter");
	}
}
