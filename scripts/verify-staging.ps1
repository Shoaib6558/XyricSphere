[CmdletBinding()]
param(
  [ValidateRange(1024, 65535)]
  [int]$Port = 13113,
  [string]$RollbackImage = ""
)

$ErrorActionPreference = 'Stop'
$project = 'xyric-stage-check-' + [guid]::NewGuid().ToString('N').Substring(0, 10)
$temp = Join-Path ([IO.Path]::GetTempPath()) $project
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root

function Check {
  param([string]$step)
  if ($LASTEXITCODE -ne 0) { throw "$step failed ($LASTEXITCODE)." }
}

$releaseImage = 'xyric-sphere-staging-check:local'
$env:XYRIC_STAGING_IMAGE = $releaseImage
$env:XYRIC_STAGING_PORT = [string]$Port
$env:XYRIC_STAGING_TLS_DIR = $temp
$env:XYRIC_STAGING_PROXY_CONFIG = Join-Path $temp 'nginx.conf'
$env:XYRIC_STAGING_TEST_CA = Join-Path $temp 'fullchain.pem'
$env:XYRIC_STAGING_TEST_ORIGIN = "https://127.0.0.1:$Port"
$env:XYRIC_WEB_ORIGIN = $env:XYRIC_STAGING_TEST_ORIGIN
$env:XYRIC_POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:XYRIC_SESSION_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:XYRIC_ACCOUNT_EMAIL = 'stage-fixture@example.test'
$env:XYRIC_ACCOUNT_NAME = 'Staging fixture administrator'
$env:XYRIC_ACCOUNT_ROLE = 'super_admin'
$env:XYRIC_ACCOUNT_PASSWORD = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
foreach ($name in @('XYRIC_S3_BUCKET', 'XYRIC_S3_REGION', 'XYRIC_S3_ENDPOINT', 'XYRIC_S3_ACCESS_KEY', 'XYRIC_S3_SECRET_KEY')) {
  [Environment]::SetEnvironmentVariable($name, $null, 'Process')
}

$compose = @('--project-name', $project, '--project-directory', $root, '--env-file', (Join-Path $temp 'fixture.env'), '-f', 'deployment/compose.staging.yml')
$fixtureStarted = $false
function Restart-Application {
  param([string]$image)
  docker compose @compose stop proxy frontend backend
  Check 'Staging application stop'
  docker compose @compose rm --force proxy frontend backend
  Check 'Staging application container removal'
  $env:XYRIC_STAGING_IMAGE = $image
  foreach ($service in @("backend", "frontend", "proxy")) {
    docker compose @compose up --detach --no-build --no-deps --wait --wait-timeout 90 $service
    Check "Staging $service restart"
  }
  node tests/integration/staging-acceptance.mjs read
  Check 'Staging persistence through restart'
}

try {
  if ($RollbackImage) {
    if ($RollbackImage -eq $releaseImage) { throw "Provide a distinct previous image for rollback." }
    docker image inspect $RollbackImage --format "{{.Id}}" | Out-Null
    Check "Previous application image lookup"
  }
  if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) { throw "Loopback port $Port is already in use." }
  New-Item -ItemType Directory -Path $temp | Out-Null
  New-Item -ItemType File -Path (Join-Path $temp 'fixture.env') | Out-Null
  $template = Get-Content -LiteralPath 'deployment/nginx.conf.template' -Raw
  $rendered = $template.Replace(([char]36 + '{XYRIC_HOST}'), '127.0.0.1')
  [IO.File]::WriteAllText($env:XYRIC_STAGING_PROXY_CONFIG, $rendered, [System.Text.UTF8Encoding]::new($false))

  $tool = Get-Command openssl -ErrorAction SilentlyContinue
  $openssl = if ($tool) { $tool.Source } else { Join-Path $env:ProgramFiles 'Git/usr/bin/openssl.exe' }
  if (-not (Test-Path -LiteralPath $openssl -PathType Leaf)) { throw 'OpenSSL is required for the staging test certificate.' }
  $certArgs = @('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout', ('"' + (Join-Path $temp 'privkey.pem') + '"'),
    '-out', ('"' + $env:XYRIC_STAGING_TEST_CA + '"'))
  $certificate = Start-Process -FilePath $openssl -ArgumentList $certArgs -WindowStyle Hidden -Wait -PassThru -RedirectStandardError (Join-Path $temp 'openssl.err')
  if ($certificate.ExitCode -ne 0) { throw 'Could not generate the staging test certificate.' }

  docker compose @compose config --quiet
  Check 'Staging Compose validation'
  docker build -f deployment/Dockerfile --build-arg XYRIC_API_ORIGIN=http://127.0.0.1:4100 -t $env:XYRIC_STAGING_IMAGE .
  Check 'Staging image build'

  $fixtureStarted = $true
  docker compose @compose up --detach --no-build --wait --wait-timeout 90
  Check 'Staging launch and migration'
  $ingress = docker compose @compose port backend 443
  Check 'Staging ingress inspection'
  if ($ingress.Trim() -ne "127.0.0.1:$Port") { throw 'Staging ingress must be bound to the selected loopback port.' }

  docker compose @compose exec -T -e XYRIC_ACCOUNT_EMAIL -e XYRIC_ACCOUNT_NAME -e XYRIC_ACCOUNT_ROLE -e XYRIC_ACCOUNT_PASSWORD backend npm run account:create --workspace '@xyric-sphere/api'
  Check 'Test account setup'
  node tests/integration/staging-acceptance.mjs write
  Check 'Staging HTTPS and authenticated workflows'

  Restart-Application $releaseImage
  if ($RollbackImage) {
    Restart-Application $RollbackImage
    Write-Host 'The previous release could sign in and read the staged stock and report.'
    Restart-Application $releaseImage
    Write-Host 'The candidate release passed again after rollback.'
  }
} finally {
  if ($fixtureStarted) {
    docker compose @compose down --volumes
  }
  foreach ($name in @('nginx.conf', 'fullchain.pem', 'privkey.pem', 'openssl.err', 'fixture.env')) {
    $file = Join-Path $temp $name
    if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
  }
  if (Test-Path -LiteralPath $temp -PathType Container) { Remove-Item -LiteralPath $temp }
  Pop-Location
}
