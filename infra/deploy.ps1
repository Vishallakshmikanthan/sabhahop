param(
 [string]$Stack='sabhahop-staging',
 [string]$Region='ap-south-1',
 [string]$Origin='http://127.0.0.1:5198',
 [switch]$PermissionRecorded,
 [switch]$Schedule,
 [switch]$Proof
)
$ErrorActionPreference='Stop'
if (($Schedule -or $Proof) -and !$PermissionRecorded) {throw 'Record Academy reuse permission first.'}
if ($Origin -notmatch '^https://[a-zA-Z0-9.-]+$|^http://127\.0\.0\.1:5198$') {throw 'Provide a single HTTPS origin without a trailing slash.'}
$allow=if ($PermissionRecorded) {'yes'} else {'no'}
$state=if ($Schedule) {'ENABLED'} else {'DISABLED'}
function Assert-Success {if ($LASTEXITCODE -ne 0) {throw "Previous command failed with code $LASTEXITCODE"}}
Push-Location "$PSScriptRoot/.."
try {
 aws sts get-caller-identity --region $Region --no-cli-pager
 Assert-Success
 npm.cmd run build
 Assert-Success
 sam.cmd validate --lint -t infra/template.yaml --region $Region
 Assert-Success
 sam.cmd deploy -t infra/template.yaml --resolve-s3 --stack-name $Stack --region $Region --capabilities CAPABILITY_IAM --confirm-changeset --no-fail-on-empty-changeset --parameter-overrides "WebsiteOrigin=$Origin" "AcademyAllowed=$allow" "ScheduleEnabled=$state"
 Assert-Success
 $outputs=aws cloudformation describe-stacks --stack-name $Stack --region $Region --query 'Stacks[0].Outputs' --output json --no-cli-pager | ConvertFrom-Json
 Assert-Success
 $api=($outputs | Where-Object OutputKey -eq Endpoint).OutputValue
 $importer=($outputs | Where-Object OutputKey -eq ImportFunction).OutputValue
 Write-Host "VITE_API_URL=$api"
 $before=Invoke-RestMethod "$api/events?limit=500"
 Write-Host "Before import $($before.total)"
 if ($Proof) {
  New-Item -ItemType Directory -Force .local | Out-Null
  foreach ($i in 1,2) {
   $response=aws lambda invoke --function-name $importer --region $Region --output json --no-cli-pager ".local/import-$i.json" | ConvertFrom-Json
   Assert-Success
   if ($response.FunctionError) {throw 'Import failed. See CloudWatch and the local result.'}
   $run=Get-Content ".local/import-$i.json" -Raw | ConvertFrom-Json
   $after=Invoke-RestMethod "$api/events?limit=500"
   if (!$after.total -or $after.run -ne $run.run -or $after.stale -or ($after.events.id | Sort-Object -Unique).Count -ne $after.total) {throw 'Read-back does not match run.'}
   if ($i -eq 2 -and (Compare-Object $previous $after.events.id)) {throw 'Source identities changed. Review the diff.'}
   $previous=$after.events.id
   Write-Host "Run $($run.run) returned $($after.total) events."
  }
  $shows=$after.events | Where-Object date -eq '2026-12-26'
  $duo=($shows | Where-Object artist -match 'Anahita').id
  $pin=($shows | Where-Object artist -match 'Jayanthi').id
  if (!$duo -or !$pin) {throw 'Programme changed. Review the demo date.'}
  $plan=@{date='2026-12-26';from=660;pin=$pin;previous=@($duo,$pin);sandbox=$true}
  $initial=Invoke-RestMethod "$api/plans" -Method Post -ContentType application/json -Body ($plan | ConvertTo-Json)
  $plan.delay=$duo
  $repair=Invoke-RestMethod "$api/plans/replan" -Method Post -ContentType application/json -Body ($plan | ConvertTo-Json)
  if ($initial.shows[0].id -ne $duo -or $repair.shows[1].id -ne $pin -or $repair.shows[0].artist -notmatch 'Vignesh') {throw 'Check planner result.'}
  $initial.shows.artist
  $repair.shows.artist
 }
} finally {Pop-Location}
