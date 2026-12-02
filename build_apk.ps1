# Script PowerShell untuk Build APK Release Asset Tracker
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "    MEMULAI PROSES BUILD APK RELEASE (ASSET TRACKER)" -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host ""

$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"

Write-Host "Menggunakan Java dari: $env:JAVA_HOME" -ForegroundColor Yellow
& "$env:JAVA_HOME\bin\java.exe" -version

Write-Host ""
Write-Host "Sedang mengompilasi APK Release via Gradle, mohon tunggu..." -ForegroundColor Yellow

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -Path "$scriptDir\android"

.\gradlew.bat assembleRelease

if ($LASTEXITCODE -eq 0) {
    Copy-Item "$scriptDir\android\app\build\outputs\apk\release\app-release.apk" "$scriptDir\AssetTracker.apk" -Force
    Write-Host ""
    Write-Host "===================================================" -ForegroundColor Green
    Write-Host "          BUILD APK RELEASE BERHASIL! (SUKSES)      " -ForegroundColor Green
    Write-Host "===================================================" -ForegroundColor Green
    Write-Host "File APK siap di-install ke HP:" -ForegroundColor White
    Write-Host "$scriptDir\android\app\build\outputs\apk\release\app-release.apk" -ForegroundColor Cyan
    Write-Host "$scriptDir\AssetTracker.apk" -ForegroundColor Cyan
} else {
    Write-Host ""
    Write-Host "===================================================" -ForegroundColor Red
    Write-Host "           BUILD GAGAL! TERJADI ERROR              " -ForegroundColor Red
    Write-Host "===================================================" -ForegroundColor Red
}

Set-Location -Path $scriptDir
