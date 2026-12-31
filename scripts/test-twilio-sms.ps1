$ErrorActionPreference = 'Stop'

function Read-RequiredValue([string]$Prompt) {
  $value = Read-Host $Prompt
  if ([string]::IsNullOrWhiteSpace($value)) {
    throw "$Prompt is required."
  }
  return $value.Trim()
}

function ConvertTo-IndiaE164([string]$Phone) {
  $digits = $Phone -replace '\D', ''
  if ($digits.Length -eq 10) { return "+91$digits" }
  if ($digits.Length -eq 12 -and $digits.StartsWith('91')) { return "+$digits" }
  throw 'Enter a valid 10-digit Indian mobile number.'
}

$accountSid = Read-RequiredValue 'Twilio Account SID'
$authTokenSecure = Read-Host 'Twilio Auth Token' -AsSecureString
$messagingServiceSid = Read-RequiredValue 'Twilio Messaging Service SID'
$contentSid = Read-RequiredValue 'Approved test Content SID'
$recipients = @(
  Read-RequiredValue 'First test phone number'
  Read-RequiredValue 'Second test phone number'
)

$tokenPointer = [IntPtr]::Zero
$authBytes = $null

try {
  $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($authTokenSecure)
  $authToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
  $authBytes = [Text.Encoding]::ASCII.GetBytes("${accountSid}:${authToken}")
  $authorization = [Convert]::ToBase64String($authBytes)
  $headers = @{ Authorization = "Basic $authorization" }
  $uri = "https://api.twilio.com/2010-04-01/Accounts/$accountSid/Messages.json"
  $failed = 0

  foreach ($recipient in $recipients) {
    try {
      $to = ConvertTo-IndiaE164 $recipient
      $fields = @{
        To = $to
        MessagingServiceSid = $messagingServiceSid
        ContentSid = $contentSid
      }
      $body = ($fields.GetEnumerator() | ForEach-Object {
        '{0}={1}' -f [Uri]::EscapeDataString($_.Key), [Uri]::EscapeDataString([string]$_.Value)
      }) -join '&'

      $result = Invoke-RestMethod -Method Post -Uri $uri -Headers $headers `
        -ContentType 'application/x-www-form-urlencoded' -Body $body
      Write-Host "Twilio accepted SMS to $to (status: $($result.status), SID: $($result.sid))."
    } catch {
      $failed++
      Write-Host "SMS failed for one recipient: $($_.Exception.Message)" -ForegroundColor Red
    }
  }

  if ($failed -gt 0) { exit 1 }
} finally {
  if ($tokenPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
  }
  if ($authBytes) { [Array]::Clear($authBytes, 0, $authBytes.Length) }
  Remove-Variable authToken, authorization, headers -ErrorAction SilentlyContinue
  if ($authTokenSecure) { $authTokenSecure.Dispose() }
}
