@echo off
title Build Asset Tracker Release APK
echo ===================================================
echo     MEMULAI PROSES BUILD APK RELEASE (ASSET TRACKER)
echo ===================================================
echo.

:: 1. Atur lokasi JDK Android Studio
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "PATH=%JAVA_HOME%\bin;%PATH%"

:: 2. Tampilkan versi Java
echo Menggunakan Java dari: %JAVA_HOME%
java -version
echo.

:: 3. Masuk ke direktori android dan jalankan gradlew
echo Sedang mengompilasi APK Release, mohon tunggu beberapa menit...
cd /d "%~dp0android"
call gradlew.bat assembleRelease

if %ERRORLEVEL% EQU 0 goto :success
goto :failed

:success
echo.
echo ===================================================
echo           BUILD APK RELEASE BERHASIL! [SUKSES]
echo ===================================================
echo File APK siap di-install ke HP:
echo %~dp0android\app\build\outputs\apk\release\app-release.apk
echo ===================================================
goto :end

:failed
echo.
echo ===================================================
echo            BUILD GAGAL! TERJADI ERROR
echo ===================================================
goto :end

:end
echo.
pause
