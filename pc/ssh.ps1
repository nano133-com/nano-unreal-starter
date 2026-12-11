# The nano133 Unreal starter: an optional first step on the build computer (Windows 10 or 11). It lets one other computer
# run commands here, over Tailscale only. Skip it when the AI helper runs on the build computer itself.
#
# Run in PowerShell "as Administrator":
#   powershell -ExecutionPolicy Bypass -File ssh.ps1 -PublicKey "ssh-ed25519 AAAA... name"
#
# What it does:
#   1. Turns on OpenSSH Server (a Windows feature), started at each start of Windows, with PowerShell as its shell.
#   2. Opens port 22 for the Tailscale network only (100.64.0.0/10), and turns off the rule that opens it to every network.
#   3. Lets the one public key given sign in as an administrator of this computer. No password sign-in is added or removed.
#
# To undo: Stop-Service sshd; Set-Service sshd -StartupType Disabled; Remove-NetFirewallRule -Name sshd-tailscale;
#          Remove-Item C:\ProgramData\ssh\administrators_authorized_keys

param(
  [Parameter(Mandatory = $true)]
  [string]$PublicKey
)

$ErrorActionPreference = "Stop"

# 1. OpenSSH Server.
Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 | Out-Null
Set-Service -Name sshd -StartupType Automatic
Start-Service sshd
New-ItemProperty -Path "HKLM:\SOFTWARE\OpenSSH" -Name DefaultShell `
  -Value "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -PropertyType String -Force | Out-Null

# 2. The firewall: Tailscale only.
if (-not (Get-NetFirewallRule -Name "sshd-tailscale" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -Name "sshd-tailscale" -DisplayName "OpenSSH Server (Tailscale only)" -Direction Inbound `
    -Protocol TCP -LocalPort 22 -RemoteAddress 100.64.0.0/10 -Action Allow -Profile Any | Out-Null
}
Disable-NetFirewallRule -Name "OpenSSH-Server-In-TCP" -ErrorAction SilentlyContinue

# 3. The key. Windows reads an administrator's keys from this one file, and only when the file belongs to
#    Administrators (S-1-5-32-544) and SYSTEM (S-1-5-18) alone.
$file = "C:\ProgramData\ssh\administrators_authorized_keys"
$have = if (Test-Path $file) { Get-Content $file } else { @() }
if ($have -notcontains $PublicKey) {
  Add-Content -Path $file -Value $PublicKey -Encoding ascii
}
icacls $file /inheritance:r /grant "*S-1-5-32-544:F" /grant "*S-1-5-18:F" | Out-Null

Write-Host ""
Write-Host "Done. SSH is on, for the Tailscale network only."
Write-Host "This computer's user name (send this one line):"
whoami
Write-Host "Free space on C: in GB (150 or more is the aim):"
[math]::Round((Get-PSDrive C).Free / 1GB)
