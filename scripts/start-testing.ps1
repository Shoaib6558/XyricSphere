[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$project = 'xyric-sphere-testing'
$settingsPath = Join-Path $root '.env.testing'
$loginPath = Join-Path $root '.env.testing-account'
$origin = 'http://127.0.0.1:13119'
$fixturePath = Join-Path $root '.env.testing-verified'
Push-Location -LiteralPath $root

function Check {
  param([string]$step)
  if ($LASTEXITCODE -ne 0) { throw "$step failed ($LASTEXITCODE)." }
}

function New-TestSecret {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return ([BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())
}

$previous = @{}
try {
  foreach ($name in @('.env.testing', '.env.testing-account', '.env.testing-verified')) {
    git check-ignore --quiet -- $name
    Check 'Testing state ignore check'
  }
  $volumes = docker volume ls --quiet --filter "label=com.docker.compose.project=$project"
  Check 'Local test data lookup'
  if ($volumes -and (!(Test-Path -LiteralPath $settingsPath) -or !(Test-Path -LiteralPath $loginPath))) {
    throw 'The existing local test data requires its original settings and account files.'
  }

  if (!(Test-Path -LiteralPath $settingsPath)) {
    @(
      'XYRIC_WEB_PORT=13119'
      "XYRIC_WEB_ORIGIN=$origin"
      "XYRIC_POSTGRES_PASSWORD=$(New-TestSecret)"
      "XYRIC_SESSION_SECRET=$(New-TestSecret)"
      'XYRIC_TEST_STORAGE_USER=xyric-test-storage'
      "XYRIC_TEST_STORAGE_PASSWORD=$(New-TestSecret)"
    ) | Set-Content -LiteralPath $settingsPath -Encoding ASCII
  }
  if (!(Test-Path -LiteralPath $loginPath)) {
    @(
      'XYRIC_ACCOUNT_EMAIL=tester@xyric.test'
      'XYRIC_ACCOUNT_NAME=XyricSphere Local Tester'
      'XYRIC_ACCOUNT_ROLE=super_admin'
      "XYRIC_ACCOUNT_PASSWORD=$(New-TestSecret)"
    ) | Set-Content -LiteralPath $loginPath -Encoding ASCII
  }

  $settings = ConvertFrom-StringData (Get-Content -LiteralPath $settingsPath -Raw)
  $account = ConvertFrom-StringData (Get-Content -LiteralPath $loginPath -Raw)
  if ($settings.XYRIC_WEB_ORIGIN -ne $origin -or $settings.XYRIC_WEB_PORT -ne '13119' -or $account.XYRIC_ACCOUNT_EMAIL -ne 'tester@xyric.test') {
    throw 'Use the original loopback origin, port, and account for the local testing profile.'
  }
  foreach ($values in @($settings, $account)) {
    foreach ($key in $values.Keys) {
      $previous[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
      [Environment]::SetEnvironmentVariable($key, $values[$key], 'Process')
    }
  }

  $compose = @('--project-name', $project, '--project-directory', $root, '--env-file', $settingsPath,
    '-f', 'docker-compose.yml', '-f', 'deployment/compose.testing.yml')
  docker compose @compose config --quiet
  Check 'Local testing configuration'
  docker compose @compose build frontend
  Check 'Local testing image build'

  # The storage container shares the API network namespace. Recreate it when the API image changes.
  docker compose @compose stop object-store
  Check 'Local testing object store stop'
  docker compose @compose rm --force object-store
  Check 'Local testing object store container removal'
  docker compose @compose up --no-build --detach --wait --wait-timeout 90
  Check 'Local testing stack startup'

  $ingress = docker compose @compose port frontend 3100
  Check 'Local testing ingress'
  if ($ingress.Trim() -ne '127.0.0.1:13119') { throw 'The local testing ingress must be bound to loopback.' }

  Get-Content -LiteralPath 'scripts/initialize-testing-storage.mjs' -Raw | docker compose @compose exec -T backend node --input-type=module
  Check 'Local testing storage setup'

  $lookupSql = "select 1 from accounts where email = 'tester@xyric.test'"
  $exists = docker compose @compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -At -U xyric -d xyric_sphere -c $lookupSql
  Check 'Local testing account lookup'
  if ($exists -ne '1') {
    docker compose @compose exec -T -e XYRIC_ACCOUNT_EMAIL -e XYRIC_ACCOUNT_NAME -e XYRIC_ACCOUNT_ROLE -e XYRIC_ACCOUNT_PASSWORD backend npm run account:create --workspace '@xyric-sphere/api'
    Check 'Local testing account setup'
  }

  if (Test-Path -LiteralPath $fixturePath -PathType Leaf) {
    node tests/integration/local-testing.mjs
    Check 'Local shared workspace checks'
  } else {
    node tests/integration/local-testing.mjs --sample
    Check 'Local shared workspace and sample attachment checks'
    New-Item -ItemType File -Path $fixturePath | Out-Null
  }
  Write-Host "Shared workspace $origin/shared-workspace"
  Write-Host "Tester login file $loginPath"
} finally {
  foreach ($key in $previous.Keys) {
    [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process')
  }
  Pop-Location
}
