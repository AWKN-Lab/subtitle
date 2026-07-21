param(
  [string]$RepoRoot = (Get-Location).Path,
  [string]$EvidenceDir = "strong-cancel-evidence"
)

$ErrorActionPreference = "Continue"
Set-Location $RepoRoot
$EvidenceDir = [IO.Path]::GetFullPath((Join-Path $RepoRoot $EvidenceDir))
$logs = Join-Path $EvidenceDir "logs"
New-Item -ItemType Directory -Force -Path $logs | Out-Null
$results = [ordered]@{}

function Record-Exit([string]$Name, [int]$Code) {
  $script:results[$Name] = $Code
}

function Run-Native([string]$Name, [scriptblock]$Command) {
  $log = Join-Path $logs "$Name.log"
  $global:LASTEXITCODE = 0
  try {
    & $Command *>> $log
    $code = if ($null -eq $global:LASTEXITCODE) { 0 } else { [int]$global:LASTEXITCODE }
  } catch {
    $_ | Out-String | Add-Content $log
    $code = 98
  }
  Record-Exit $Name $code
}

Run-Native "gateway_runtime_migration" { python scripts/migrations/apply_gateway_runtime_recovery.py }
Run-Native "engine_race_migration" { python scripts/migrations/apply_whisper_engine_queue_race_fix.py }
Run-Native "whisper_cancel_migration" { python scripts/migrations/apply_strong_asr_cancel.py }
Run-Native "gateway_cancel_migration" { python scripts/migrations/apply_gateway_strong_cancel.py }
Run-Native "cancel_env_migration" { python scripts/migrations/apply_strong_cancel_env.py }
Run-Native "frontend_job_migration" { python scripts/migrations/apply_frontend_job_transcription.py }

$venv = Join-Path $RepoRoot ".cancel-venv"
$python = Join-Path $venv "Scripts\python.exe"
Run-Native "venv" { python -m venv $venv }
Run-Native "pip_bootstrap" { & $python -m pip install --upgrade pip }
Run-Native "pip_install" { & $python -m pip install -r subtitle-tool-v2/requirements/runtime-core.in }
Run-Native "pip_check" { & $python -m pip check }

Run-Native "python_compile" {
  & $python -m py_compile `
    subtitle-tool-v2/whisper_process_engine.py `
    subtitle-tool-v2/whisper_api.py `
    subtitle-tool-v2/gateway_api.py `
    scripts/packaging/stage_runtime_bundle.py `
    scripts/packaging/verify_runtime_bundle.py `
    scripts/quality/test_whisper_process_engine.py `
    scripts/quality/test_gateway_strong_cancel.py `
    scripts/quality/check_strong_cancel_contract.py
}
Run-Native "engine_cancel" { & $python scripts/quality/test_whisper_process_engine.py }
Run-Native "gateway_cancel" { & $python scripts/quality/test_gateway_strong_cancel.py }
Run-Native "cancel_contract" { & $python scripts/quality/check_strong_cancel_contract.py }
Run-Native "gateway_store" { & $python scripts/quality/test_gateway_store.py }
Run-Native "gateway_contract" { & $python scripts/quality/check_gateway_contract.py }
Run-Native "runtime_closure" { & $python scripts/quality/check_runtime_import_closure.py }
Run-Native "packaging_contract" { & $python scripts/quality/check_runtime_packaging_contract.py }
Run-Native "dependency_contract" { python scripts/quality/check_dependency_policy.py }
Run-Native "product_scope" { python scripts/quality/check_product_scope.py }
Run-Native "secret_scan" { python scripts/security/check_tracked_secrets.py }

Push-Location subtitle-tool-v2
Run-Native "npm_ci" { npm ci }
Run-Native "typecheck" { npm run typecheck }
Run-Native "frontend_build" { npm run build }
Pop-Location

New-Item -ItemType Directory -Force -Path subtitle-tool-v2/runtime-bundle,subtitle-tool-v2/dist | Out-Null
Set-Content subtitle-tool-v2/dist/index.html "<!doctype html><title>CI</title>" -Encoding utf8
Run-Native "rustfmt_apply" { cargo fmt --manifest-path subtitle-tool-v2/src-tauri/Cargo.toml }
Run-Native "rustfmt_check" { cargo fmt --manifest-path subtitle-tool-v2/src-tauri/Cargo.toml -- --check }
Run-Native "cargo_test" { cargo test --quiet --manifest-path subtitle-tool-v2/src-tauri/Cargo.toml --bin zhiying-subtitle }
Remove-Item -Recurse -Force subtitle-tool-v2/runtime-bundle -ErrorAction SilentlyContinue

$required = @(
  "gateway_runtime_migration","engine_race_migration","whisper_cancel_migration",
  "gateway_cancel_migration","cancel_env_migration","frontend_job_migration","venv",
  "pip_bootstrap","pip_install","pip_check","python_compile","engine_cancel",
  "gateway_cancel","cancel_contract","gateway_store","gateway_contract","runtime_closure",
  "packaging_contract","dependency_contract","product_scope","secret_scan","npm_ci",
  "typecheck","frontend_build","rustfmt_apply","rustfmt_check","cargo_test"
)
$verified = $true
foreach ($name in $required) {
  if (-not $results.Contains($name) -or [int]$results[$name] -ne 0) { $verified = $false }
}
$payload = [ordered]@{
  schema_version = 1
  verified = $verified
  results = $results
}
$payload | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $EvidenceDir "strong-cancel-result.json") -Encoding utf8
Write-Host ($payload | ConvertTo-Json -Depth 8)
exit 0
