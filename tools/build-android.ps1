param([string[]]$Tasks = @('assembleDebug', 'assembleRelease', 'bundleRelease', 'lint'))
$ErrorActionPreference = 'Stop'
$taskBuildTemp = 'C:\PennyBuildTemp'
New-Item -ItemType Directory -Path $taskBuildTemp -Force | Out-Null
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr' }
if (-not $env:ANDROID_HOME -and (Test-Path "$env:LOCALAPPDATA\Android\Sdk")) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$taskPreviousJavaOptions = $env:JAVA_TOOL_OPTIONS
try {
    $env:JAVA_TOOL_OPTIONS = "$taskPreviousJavaOptions -Djdk.net.unixdomain.tmpdir=$taskBuildTemp".Trim()
    Push-Location (Split-Path $PSScriptRoot -Parent)
    try {
        # A fresh daemon reads private signing files reliably after creation or ACL changes.
        $taskExtraArguments = @()
        if (($Tasks | Where-Object { $_ -match 'Release' }) -and '--no-daemon' -notin $Tasks) {
            $taskExtraArguments += '--no-daemon'
        }
        if (($Tasks | Where-Object { $_ -match '(assemble|bundle)Release' }) -and 'clean' -notin $Tasks) {
            $Tasks = @('clean') + $Tasks
        }
        & .\gradlew.bat @Tasks @taskExtraArguments --console=plain
        if ($LASTEXITCODE -ne 0) { throw "Gradle failed: $LASTEXITCODE" }
    } finally { Pop-Location }
} finally { $env:JAVA_TOOL_OPTIONS = $taskPreviousJavaOptions }
