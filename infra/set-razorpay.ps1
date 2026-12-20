param(
  [Parameter(Mandatory)][string]$KeyId,
  [Parameter(Mandatory)][string]$KeySecret,
  [Parameter(Mandatory)][string]$WebhookSecret,
  [ValidateSet("test", "live")][string]$Mode = "test",
  [string]$Prefix = "/sabhahop/staging",
  [string]$Region = "ap-south-1"
)
$ErrorActionPreference = "Stop"
$expected = if ($Mode -eq "live") { "rzp_live_" } else { "rzp_test_" }
if (-not $KeyId.StartsWith($expected)) {
  throw "KeyId must start with '$expected' when Mode='$Mode'."
}
aws ssm put-parameter --name "$Prefix/rzp-mode" --type String --value $Mode --overwrite --region $Region --no-cli-pager | Out-Null
aws ssm put-parameter --name "$Prefix/rzp-key-id" --type SecureString --value $KeyId --overwrite --region $Region --no-cli-pager | Out-Null
aws ssm put-parameter --name "$Prefix/rzp-key-secret" --type SecureString --value $KeySecret --overwrite --region $Region --no-cli-pager | Out-Null
aws ssm put-parameter --name "$Prefix/rzp-webhook-secret" --type SecureString --value $WebhookSecret --overwrite --region $Region --no-cli-pager | Out-Null
Write-Host "Stored Razorpay ($Mode) parameters securely in AWS SSM under $Prefix/*"
