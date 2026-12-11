using UnrealBuildTool;

public class NanoStarter : ModuleRules
{
	public NanoStarter(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"EnhancedInput",
			"DeveloperSettings",
			"PhysicsCore",
			"ProceduralMeshComponent",
			"NanoPage"
		});
	}
}
