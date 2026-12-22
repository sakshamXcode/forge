# Creates "Forge" shortcuts on the Desktop and in the Start menu (Windows).
# They run tools/open_forge.pyw: start the server if needed, then open Forge in its own app window.
# Hotkey: Ctrl+Alt+F. Remove with: tools/make-shortcuts.ps1 -Remove
param([switch]$Remove)
$root = Split-Path -Parent $PSScriptRoot
$pyw = (Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source
if (-not $pyw) { $py = (Get-Command python.exe -ErrorAction Stop).Source; $pyw = Join-Path (Split-Path $py) 'pythonw.exe' }
$places = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in $places) {
  $lnk = Join-Path $dir 'Forge.lnk'
  if ($Remove) { Remove-Item $lnk -ErrorAction SilentlyContinue; "removed $lnk"; continue }
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = $pyw
  $s.Arguments = '"' + (Join-Path $root 'tools\open_forge.pyw') + '"'
  $s.WorkingDirectory = $root
  $s.IconLocation = (Join-Path $root 'tools\forge.ico') + ',0'
  $s.Description = 'Open Forge (starts the local server if needed)'
  if ($dir -eq $places[0]) { $s.Hotkey = 'CTRL+ALT+F' }
  $s.Save()
  "created $lnk"
}
