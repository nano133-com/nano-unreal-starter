# The nano133 Unreal starter: the programs that a Windows computer (10 or 11) needs to build a web game with Unreal Engine 5.9.
# Run it in PowerShell "as Administrator", by hand or over SSH (pc\ssh.ps1 turns SSH on).
#
# Each command below ran on one build computer on 2026-12-10, one at a time. The file as a whole has not run on a new
# computer: stop at the first error and read it.
#
# What it does:
#   Installs Git, Python, Visual Studio 2022 with its C++ game workloads, the Epic Games Launcher, Emscripten 6.0.10,
#   and Node.js when Emscripten's own is not on the path.
# What it does NOT do (a person does these, after it):
#   1. Open the Epic Games Launcher, sign in, and install Unreal Engine 5.9.0.
#   2. In the Launcher, open the engine's Options and add the web target platform. Without it the engine does not know
#      the platform, and its SDK check "passes" with nothing checked.
#   3. Then check: powershell -ExecutionPolicy Bypass -File pc\build.ps1 -Step verify
#
# Visual Studio 2022 (17.14) and the Windows SDK 10.0.22621 are what Epic builds the 5.9 engine with. The install takes
# about 20 minutes and shows no window.
# Emscripten must be 6.0.10 exactly: the engine accepts no other version. Never install "latest".

$ErrorActionPreference = "Stop"

winget install --id Git.Git -e --scope machine --accept-source-agreements --accept-package-agreements
winget install --id Python.Python.3.12 -e --scope machine --accept-package-agreements
winget install --id EpicGames.EpicGamesLauncher -e --accept-package-agreements
winget install --id Microsoft.VisualStudio.2022.Community -e --accept-package-agreements `
  --override "--add Microsoft.VisualStudio.Workload.NativeGame --add Microsoft.VisualStudio.Workload.NativeDesktop --add Microsoft.VisualStudio.Component.Windows11SDK.22621 --includeRecommended --quiet --norestart --wait"

# A new Windows has a "python" that only opens the Microsoft Store. This line fails if the real one is not first on the path.
# (Open a new PowerShell first if this one was open before the install.)
python --version

# Emscripten, in C:\emsdk (pc\build.ps1 looks there). About 700 MB to download and 2 GB on the disk.
if (-not (Test-Path "C:\emsdk")) { git clone https://github.com/emscripten-core/emsdk.git C:\emsdk }
& C:\emsdk\emsdk.bat install 6.0.10
& C:\emsdk\emsdk.bat activate 6.0.10 --permanent
Get-Content C:\emsdk\upstream\emscripten\emscripten-version.txt

# Node.js, for the web side (web\). Emscripten brings its own Node.js and puts it on the path (open a new PowerShell to
# see it). Only when that one is not found: the current long-term version.
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { winget install --id OpenJS.NodeJS.LTS -e --scope machine --accept-package-agreements }

Write-Host ""
Write-Host "Done. Free space on C: in GB (the first build computer used about 80 in all: these programs, the engine and the builds):"
[math]::Round((Get-PSDrive C).Free / 1GB)
Write-Host "Next: open the Epic Games Launcher, sign in, install Unreal Engine 5.9.0, and add the web target platform in its Options."
