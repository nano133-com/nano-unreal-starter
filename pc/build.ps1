# The nano133 Unreal starter: the build, on a Windows computer. Runs by hand or over SSH.
#
#   powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step verify   # does the engine see Emscripten?
#   powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step game     # compile the game for Windows (MSVC); works with the editor open
#   powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step editor   # compile the game for the editor (MSVC); close the editor first
#   powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step web      # build, cook and package for the web: into Packaged\Wasm (20 to 30 minutes)
#   powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step materials  # make the plugin's two materials again (Plugins\NanoPage\Scripts\make_materials.py); close the editor first
#
# The script builds the one .uproject file in the folder above it. -Target names the game target when it is not the
# project's name.
# -Engine is the engine's folder (the one with Engine\ in it). Without it, the Epic Games Launcher's list is read.
# -Out is where the web package and the logs go. Without it: the project's own Packaged folder, where the web side's
# `npm run game` looks (web\scripts\put-game.mjs). Git ignores that folder.
# Each step writes its full output to <Out>\logs\ and prints the last lines; the exit code is the engine tool's own.

param(
  [ValidateSet("verify", "game", "editor", "web", "materials")]
  [string]$Step = "verify",
  [string]$Engine = "",
  [string]$Config = "Shipping",
  [string]$Target = "",
  [string]$Out = "",
  [int]$Tail = 40
)

$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
# The project is the one .uproject file in the folder above this script, so the script works in any game that it is copied to.
$Found = @(Get-ChildItem $Root -Filter *.uproject)
if ($Found.Count -ne 1) { throw "Expected one .uproject file in $Root, and found $($Found.Count)." }
$Project = $Found[0].FullName
# The game target has the project's name (Source\<name>.Target.cs) unless -Target says another.
if (-not $Target) { $Target = [IO.Path]::GetFileNameWithoutExtension($Project) }
if (-not $Out) { $Out = Join-Path $Root "Packaged" }

if (-not $Engine) {
  $dat = "C:\ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat"
  if (Test-Path $dat) {
    $Engine = ((Get-Content $dat -Raw | ConvertFrom-Json).InstallationList |
      Where-Object { $_.AppName -eq "UE_5.9" } | Select-Object -First 1).InstallLocation
  }
}
# The Launcher of late 2026 installs the engine in the user's own folder, and it keeps no LauncherInstalled.dat.
if (-not $Engine) {
  $mine = Join-Path ([Environment]::GetFolderPath("UserProfile")) "Epic Games\UE_5.9"
  if (Test-Path $mine) { $Engine = $mine }
}
if (-not $Engine -or -not (Test-Path (Join-Path $Engine "Engine\Build\BatchFiles\RunUAT.bat"))) {
  throw "Unreal Engine 5.9 was not found. Give its folder with -Engine."
}

# A service such as sshd keeps the environment it started with, so the Emscripten folder is named here too.
if (-not $env:EMSDK -and (Test-Path "C:\emsdk")) { $env:EMSDK = "C:/emsdk" }

$logs = Join-Path $Out "logs"
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs ("{0}-{1}.log" -f $Step, (Get-Date -Format "yyyyMMdd-HHmmss"))
$bat = Join-Path $Engine "Engine\Build\BatchFiles"

switch ($Step) {
  "verify" { $line = "`"$bat\RunUAT.bat`" Turnkey -command=VerifySdk -platform=Wasm" }
  "game" { $line = "`"$bat\Build.bat`" $Target Win64 Development -project=`"$Project`" -waitmutex" }
  "editor" { $line = "`"$bat\Build.bat`" ${Target}Editor Win64 Development -project=`"$Project`" -waitmutex" }
  "materials" {
    # The editor runs the script with no window. It needs a renderer to compile a material, so -nullrhi is not given.
    $line = "`"$Engine\Engine\Binaries\Win64\UnrealEditor-Cmd.exe`" `"$Project`" -run=pythonscript " +
      "-script=`"$Root\Plugins\NanoPage\Scripts\make_materials.py`" -unattended -nosplash -AllowCommandletRendering -stdout"
  }
  "web" {
    $line = "`"$bat\RunUAT.bat`" BuildCookRun -project=`"$Project`" -platform=Wasm -clientconfig=$Config " +
      "-build -cook -stage -pak -iostore -package -archive -archivedirectory=`"$Out`" -unattended -nop4 -utf8output"
  }
}

Write-Host "engine: $Engine"
Write-Host "log:    $log"
$watch = [Diagnostics.Stopwatch]::StartNew()
# cmd runs the engine's .bat files, and it joins the two output streams before PowerShell sees them.
cmd /c "$line > `"$log`" 2>&1"
$code = $LASTEXITCODE
Get-Content $log -Tail $Tail
Write-Host ("{0}: exit {1} after {2:n0} s" -f $Step, $code, $watch.Elapsed.TotalSeconds)
exit $code
