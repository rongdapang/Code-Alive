param([switch]$SkipInstall,[switch]$Dev)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectRoot 'backend'
$frontendDir = Join-Path $projectRoot 'frontend'
$pythonExe = Join-Path $backendDir '.venv/Scripts/python.exe'
$runtime = Join-Path $projectRoot '.runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
function Assert-Success([string]$operation) {
  if ($LASTEXITCODE -ne 0) { throw "$operation failed ($LASTEXITCODE)." }
}
function Wait-Http([string]$url, [System.Diagnostics.Process]$process) {
  for ($attempt=0; $attempt -lt 60; $attempt++) {
    if ($process.HasExited) { throw "Process exited. Inspect $runtime." }
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2
      if ([int]$response.StatusCode -eq 200) { return }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  throw "Timed out waiting for $url."
}
$server = $null
$web = $null
try {
  if (!(Test-Path -LiteralPath $pythonExe)) {
    if ($SkipInstall) { throw 'Create the Python environment before using -SkipInstall.' }
    & python -m venv (Join-Path $backendDir '.venv')
    Assert-Success 'Python virtual environment'
  }
  if (!$SkipInstall) {
    & $pythonExe -m pip install -r (Join-Path $backendDir 'requirements.txt')
    Assert-Success 'Backend dependency installation'
  }
  Push-Location $backendDir
  try { & $pythonExe -m app.manage init; Assert-Success 'Database initialization' }
  finally { Pop-Location }
  Push-Location $frontendDir
  try {
    if (!$SkipInstall) { & npm ci --no-fund --no-audit; Assert-Success 'Frontend dependency installation' }
    if (!(Test-Path -LiteralPath 'node_modules/vite/bin/vite.js')) { throw 'Run npm ci before using -SkipInstall.' }
    if (!$Dev) { & npm run build; Assert-Success 'Frontend build' }
  } finally { Pop-Location }
  $node = (Get-Command node -ErrorAction Stop).Source
  $server = Start-Process -FilePath $pythonExe -ArgumentList '-m uvicorn app.main:app --host 127.0.0.1 --port 8765' -WorkingDirectory $backendDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'backend.log') -RedirectStandardError (Join-Path $runtime 'backend-error.log')
  Wait-Http 'http://127.0.0.1:8765/api/health' $server
  $mode = if ($Dev) { '' } else { 'preview' }
  $web = Start-Process -FilePath $node -ArgumentList "node_modules/vite/bin/vite.js $mode --host 127.0.0.1" -WorkingDirectory $frontendDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'frontend.log') -RedirectStandardError (Join-Path $runtime 'frontend-error.log')
  Wait-Http 'http://127.0.0.1:5173/' $web
  Write-Host 'Code Alive is ready at http://127.0.0.1:5173'
  Write-Host 'Press Ctrl+C to stop both processes.'
  while (!$web.HasExited -and !$server.HasExited) { Start-Sleep -Seconds 1 }
  throw "A service stopped. Inspect $runtime."
} finally {
  foreach ($process in @($web,$server)) {
    if ($null -ne $process -and !$process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
  }
}

