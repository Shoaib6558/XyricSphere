[CmdletBinding()]
param([string]$ObjectStoreImage = "")

$ErrorActionPreference='Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
$id=[guid]::NewGuid().ToString('N').Substring(0,10)
$pg="xyric-release-db-$id"
$redis="xyric-release-redis-$id"
$started=@()
$fixtureContainers=@($redis,$pg)
$env:XYRIC_API_ORIGIN = "http://127.0.0.1:4100"
foreach ($name in @("XYRIC_S3_BUCKET","XYRIC_S3_REGION","XYRIC_S3_ENDPOINT","XYRIC_S3_ACCESS_KEY","XYRIC_S3_SECRET_KEY","XYRIC_FIXTURE_TLS_CERT","XYRIC_FIXTURE_TLS_KEY")) {
  [Environment]::SetEnvironmentVariable($name, $null, "Process")
}
$env:POSTGRES_PASSWORD=[guid]::NewGuid().ToString('N')
$env:XYRIC_TEST_PASSWORD=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')
$logs=Join-Path ([IO.Path]::GetTempPath()) "xyric-release-$id"
New-Item -ItemType Directory -Path $logs | Out-Null
$certs = Join-Path $logs "certs"
New-Item -ItemType Directory -Path $certs | Out-Null
function Check { param([string]$step) if ($LASTEXITCODE -ne 0) { throw "$step failed ($LASTEXITCODE)." } }
try {
  docker run -d --rm --label xyric-sphere.test=release --name $pg -p '127.0.0.1::5432' -e POSTGRES_PASSWORD -e POSTGRES_DB=xyric_sphere_test_upgrade postgres:18.7-alpine | Out-Null
  Check 'PostgreSQL startup'
  docker run -d --rm --label xyric-sphere.test=release --name $redis -p '127.0.0.1::6379' redis:8.4-alpine | Out-Null
  Check 'Redis startup'
  $pgPort=((docker port $pg 5432/tcp) -split ':')[-1].Trim()
  $redisPort=((docker port $redis 6379/tcp) -split ':')[-1].Trim()
  $dbRoot=('postgresql://postgres:{0}@127.0.0.1:{1}/' -f $env:POSTGRES_PASSWORD,$pgPort)
  $env:XYRIC_TEST_DATABASE_URL=$dbRoot+'xyric_sphere_test_upgrade'
  $env:XYRIC_TEST_REDIS_URL="redis://127.0.0.1:$redisPort"
  for ($i=0; $i -lt 20; $i++) {
    docker exec $pg pg_isready -h 127.0.0.1 -U postgres -d xyric_sphere_test_upgrade | Out-Null
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Milliseconds 400
  }
  Check 'PostgreSQL readiness'
  npm.cmd test
  Check 'Unit and frontend model tests'
  npm.cmd run typecheck
  Check 'Type checking'
  npm.cmd run build:web
  Check 'Web production build'
  npm.cmd run test:integration
  Check 'Database/API integration'

  # An isolated restore verifies the migration history, stock ledger and workflow data.
  docker exec $pg pg_dump -U postgres -Fc -f /tmp/xyric-release.dump xyric_sphere_test_upgrade
  Check 'Database backup'
  docker exec $pg createdb -U postgres xyric_sphere_test_restore
  Check 'Recovery database creation'
  docker exec $pg pg_restore -U postgres --exit-on-error --no-owner -d xyric_sphere_test_restore /tmp/xyric-release.dump
  Check 'Database restore'
  $signatureSql = @'
select json_build_array(
  (select count(*) from drizzle.__drizzle_migrations),
  (select sum(quantity) from stock_movements),
  (select count(*) from asset_lifecycle_events),
  (select count(*) from goods_receipt_lines),
  (select count(*) from media_attachments),
  (select count(*) from audit_events),
  (select count(*) from accounts)
);
'@
  $source = docker exec $pg psql -X -v ON_ERROR_STOP=1 -At -U postgres -d xyric_sphere_test_upgrade -c $signatureSql
  Check 'Source recovery signature'
  $restored = docker exec $pg psql -X -v ON_ERROR_STOP=1 -At -U postgres -d xyric_sphere_test_restore -c $signatureSql
  Check 'Restored recovery signature'
  if (-not $source -or $source -cne $restored) { throw 'Recovered records did not reconcile.' }
  Write-Host 'Restored migration, ledger, lifecycle, procurement, media metadata, and audit counts reconcile.'
  docker exec $pg createdb -U postgres xyric_sphere_test_browser
  Check 'Fresh database'
  $env:DATABASE_URL=$dbRoot+'xyric_sphere_test_browser'
  npm.cmd run db:migrate
  Check 'Fresh migration'
  $env:XYRIC_TEST_ORIGIN='http://127.0.0.1:13103'
  $env:XYRIC_WEB_ORIGIN=$env:XYRIC_TEST_ORIGIN
  $env:XYRIC_REDIS_URL=$env:XYRIC_TEST_REDIS_URL
  $env:XYRIC_SESSION_SECRET=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')
  $env:XYRIC_TEST_ADMIN_EMAIL='browser-admin@example.test'
  $env:XYRIC_TEST_VIEWER_EMAIL='browser-viewer@example.test'
  $env:XYRIC_ACCOUNT_PASSWORD=$env:XYRIC_TEST_PASSWORD
  foreach ($role in @('super_admin','viewer')) {
    $env:XYRIC_ACCOUNT_ROLE=$role
    $env:XYRIC_ACCOUNT_EMAIL=if ($role -eq 'viewer') { $env:XYRIC_TEST_VIEWER_EMAIL } else { $env:XYRIC_TEST_ADMIN_EMAIL }
    $env:XYRIC_ACCOUNT_NAME="Browser $role"
    npm.cmd run account:create --workspace @xyric-sphere/api
    Check 'Test account setup'
  }

  $tool=Get-Command openssl -ErrorAction SilentlyContinue
  $openssl=if ($tool) { $tool.Source } else { Join-Path $env:ProgramFiles 'Git/usr/bin/openssl.exe' }
  if (-not (Test-Path -LiteralPath $openssl -PathType Leaf)) { throw 'OpenSSL is needed for the disposable HTTPS fixture.' }
  $env:XYRIC_FIXTURE_TLS_CERT=Join-Path $certs 'public.crt'
  $env:XYRIC_FIXTURE_TLS_KEY=Join-Path $certs 'private.key'
  $opensslArgs = @('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1',
    '-keyout', ('"' + $env:XYRIC_FIXTURE_TLS_KEY + '"'), '-out', ('"' + $env:XYRIC_FIXTURE_TLS_CERT + '"'))
  $certificate = Start-Process -FilePath $openssl -ArgumentList $opensslArgs -WindowStyle Hidden -Wait -PassThru -RedirectStandardError (Join-Path $logs 'openssl.err')
  if ($certificate.ExitCode -ne 0) { throw 'Could not generate the HTTPS test certificate.' }
  node --test tests/integration/release-transport.test.mjs
  Check 'HTTPS secure session verification'
  if ($ObjectStoreImage) {
    $sourceStore="xyric-release-objects-source-$id"
    $restoreStore="xyric-release-objects-restore-$id"
    $fixtureContainers=@($restoreStore,$sourceStore)+$fixtureContainers
    $env:MINIO_ROOT_USER="xyric-$id"
    $env:MINIO_ROOT_PASSWORD=[guid]::NewGuid().ToString("N")+[guid]::NewGuid().ToString("N")
    $env:XYRIC_S3_ACCESS_KEY=$env:MINIO_ROOT_USER
    $env:XYRIC_S3_SECRET_KEY=$env:MINIO_ROOT_PASSWORD
    $env:XYRIC_S3_BUCKET="xyric-fixture-evidence"
    $env:XYRIC_S3_REGION="us-east-1"
    $env:XYRIC_RECOVERY_WORKDIR=$logs
    $env:XYRIC_RECOVERY_REDIS_URL=$env:XYRIC_TEST_REDIS_URL+"/1"
    $env:NODE_EXTRA_CA_CERTS=$env:XYRIC_FIXTURE_TLS_CERT
    foreach ($name in @($sourceStore,$restoreStore)) {
      docker run -d --rm --label xyric-sphere.test=release --name $name -p "127.0.0.1::9000" -e MINIO_ROOT_USER -e MINIO_ROOT_PASSWORD --mount "type=bind,src=$certs,dst=/certs,readonly" $ObjectStoreImage server /data --certs-dir /certs --address ":9000" | Out-Null
      Check "Private object store startup"
    }
    docker exec $pg createdb -U postgres -T xyric_sphere_test_browser xyric_sphere_test_media
    Check "Media fixture database"
    $sourcePort=((docker port $sourceStore 9000/tcp) -split ":")[-1].Trim()
    $env:XYRIC_S3_ENDPOINT="https://127.0.0.1:$sourcePort"
    $env:XYRIC_RECOVERY_DATABASE_URL=$dbRoot+"xyric_sphere_test_media"
    node tests/integration/object-recovery.mjs capture
    Check "Private object backup"
    docker exec $pg pg_dump -U postgres -Fc -f /tmp/xyric-release-media.dump xyric_sphere_test_media
    Check "Attachment metadata backup"
    docker exec $pg createdb -U postgres xyric_sphere_test_media_restore
    Check "Media recovery database creation"
    docker exec $pg pg_restore -U postgres --exit-on-error --no-owner -d xyric_sphere_test_media_restore /tmp/xyric-release-media.dump
    Check "Attachment metadata restore"
    $restoredPort=((docker port $restoreStore 9000/tcp) -split ":")[-1].Trim()
    $env:XYRIC_S3_ENDPOINT="https://127.0.0.1:$restoredPort"
    $env:XYRIC_RECOVERY_DATABASE_URL=$dbRoot+"xyric_sphere_test_media_restore"
    node tests/integration/object-recovery.mjs restore
    Check "Private object recovery through the API"
    foreach ($name in @("XYRIC_S3_BUCKET","XYRIC_S3_REGION","XYRIC_S3_ENDPOINT","XYRIC_S3_ACCESS_KEY","XYRIC_S3_SECRET_KEY","NODE_EXTRA_CA_CERTS")) {
      [Environment]::SetEnvironmentVariable($name, $null, "Process")
    }
  }
  foreach ($port in @(4100,13103)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is occupied." }
  }
  $node=(Get-Command node.exe).Source
  $env:API_PORT='4100'
  $started+=Start-Process -FilePath $node -ArgumentList 'backend/dist/server.js' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'api.out') -RedirectStandardError (Join-Path $logs 'api.err') -PassThru
  $started+=Start-Process -FilePath $node -ArgumentList @('../node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','13103') -WorkingDirectory (Join-Path (Get-Location).Path 'frontend') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'web.out') -RedirectStandardError (Join-Path $logs 'web.err') -PassThru
  for ($i=0; $i -lt 20; $i++) {
    curl.exe --fail --silent --max-time 2 --output NUL 'http://127.0.0.1:4100/api/v1/health/ready'
    if ($LASTEXITCODE -eq 0) {
      curl.exe --fail --silent --max-time 2 --output NUL 'http://127.0.0.1:13103/shared-workspace'
      if ($LASTEXITCODE -eq 0) { break }
    }
    Start-Sleep -Milliseconds 400
  }
  if ($i -eq 20) { throw 'Test services did not become ready.' }
  npm.cmd run test:browser:shared
  Check 'Shared browser checks'
  npm.cmd run test:smoke
  Check 'Private preview smoke checks'
  npm.cmd run test:browser
  Check 'Prototype browser checks'
} catch {
  foreach ($name in @('api.err','web.err')) {
    $log=Join-Path $logs $name
    if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log | Select-Object -Last 10 }
  }
  throw
} finally {
  foreach ($proc in $started) { if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -ErrorAction SilentlyContinue } }
  foreach ($name in $fixtureContainers) {
    if (docker ps --filter "name=^/$name$" --filter "label=xyric-sphere.test=release" --format "{{.Names}}") { docker stop $name | Out-Null }
  }
  foreach ($file in @($env:XYRIC_FIXTURE_TLS_CERT,$env:XYRIC_FIXTURE_TLS_KEY,(Join-Path $logs "attachment.bin"),(Join-Path $logs "attachment.json"))) {
    if ($file -and (Test-Path -LiteralPath $file -PathType Leaf)) { Remove-Item -LiteralPath $file }
  }
  Pop-Location
}
