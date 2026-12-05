# Stops any running sandbox API (`sandbox.py serve` / `serve-live`) and starts it again.
#   & .\sandbox\restart.ps1          real OpenAI answers (needs .local\sandbox\current\private\openai-key.txt)
#   & .\sandbox\restart.ps1 -Free    free stand-in answers
param([switch]$Free)

$root = Split-Path -Parent $PSScriptRoot
$old = Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
    Where-Object { $_.CommandLine -like '*sandbox.py serve*' }
foreach ($p in $old) {
    Write-Host "Stopping old sandbox API (process $($p.ProcessId), started $($p.CreationDate))"
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 1

# Windows Smart App Control can block SQLAlchemy's compiled extensions ("An Application Control policy has blocked
# this file"). SQLAlchemy's own pure-Python mode avoids loading them; it is slightly slower and changes no security
# setting.
$env:DISABLE_SQLALCHEMY_CEXT_RUNTIME = '1'

$mode = if ($Free) { 'serve' } else { 'serve-live' }
Set-Location $root
& "$root\.local\sandbox-venv\Scripts\python.exe" sandbox/sandbox.py $mode
