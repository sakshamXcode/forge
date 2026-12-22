# Registers Forge's scheduled tasks for the current user (idempotent).
#   Forge           - at logon: start the windowless launcher (keeps the server running)
#   Forge Watchdog  - every hour: start Forge again if it is not healthy
# Run:  powershell -ExecutionPolicy Bypass -File <Forge folder>\tools\install-tasks.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$pyw = (Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source
if (-not $pyw) { $pyw = "$env:LOCALAPPDATA\Programs\Python\Python312\pythonw.exe" }
$launcher = Join-Path $root 'launcher.pyw'
$user = "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew

foreach ($name in 'Forge', 'Forge Watchdog') {
  if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $name -Confirm:$false }
}

$a1 = New-ScheduledTaskAction -Execute $pyw -Argument "`"$launcher`"" -WorkingDirectory $root
$t1 = New-ScheduledTaskTrigger -AtLogOn -User $user
Register-ScheduledTask -TaskName 'Forge' -Action $a1 -Trigger $t1 -Settings $settings -User $user `
  -Description 'Forge 84 mentor server (http://127.0.0.1:8770) - learn/build/assess pages, scheduler, Telegram alerts, GitHub sync.' | Out-Null

$a2 = New-ScheduledTaskAction -Execute $pyw -Argument "`"$launcher`" --ensure" -WorkingDirectory $root
$t2 = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName 'Forge Watchdog' -Action $a2 -Trigger $t2 -Settings $settings -User $user `
  -Description 'Restarts Forge if it is not running (hourly).' | Out-Null

Get-ScheduledTask -TaskName 'Forge', 'Forge Watchdog' | Select-Object TaskName, State | Format-Table -AutoSize
