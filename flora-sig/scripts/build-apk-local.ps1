# FloraSIG — Script Automático de Compilação Local do APK (sem precisar do Android Studio)
# Baixa Node 20, JDK 17 e Android SDK portáteis (~750 MB na 1ª execução) e gera FloraSIG.apk.
# Recomendado executar em uma conexão banda larga (a partir de 10 Mbps).

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ToolsDir = Join-Path (Split-Path -Parent $Root) '.android-build-tools'
New-Item -ItemType Directory -Force -Path $ToolsDir | Out-Null

# 1. Node.js 20 LTS
$NodeDir = Join-Path $ToolsDir 'node'
if (-not (Test-Path "$NodeDir\node.exe")) {
    Write-Host '[1/5] Baixando Node.js 20 LTS (~28 MB)...' -ForegroundColor Cyan
    $zip = Join-Path $ToolsDir 'node.zip'
    & curl.exe -fL -o $zip 'https://nodejs.org/dist/v20.18.1/node-v20.18.1-win-x64.zip'
    & tar.exe -xf $zip -C $ToolsDir
    Move-Item (Join-Path $ToolsDir 'node-v20.18.1-win-x64') $NodeDir -Force
    Remove-Item $zip -Force
}

# 2. OpenJDK 17 (Temurin)
$JdkDir = Join-Path $ToolsDir 'jdk17'
if (-not (Test-Path "$JdkDir\bin\javac.exe")) {
    Write-Host '[2/5] Baixando OpenJDK 17 (~190 MB)...' -ForegroundColor Cyan
    $zip = Join-Path $ToolsDir 'jdk17.zip'
    & curl.exe -fL -o $zip 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse'
    $tmp = Join-Path $ToolsDir 'jdk_tmp'
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    & tar.exe -xf $zip -C $tmp
    Move-Item (Get-ChildItem $tmp -Directory | Select-Object -First 1).FullName $JdkDir -Force
    Remove-Item $tmp -Recurse -Force
    Remove-Item $zip -Force
}

# 3. Android Command-Line Tools + Platform 34
$SdkDir = Join-Path $ToolsDir 'android-sdk'
$CmdLatest = Join-Path $SdkDir 'cmdline-tools\latest'
if (-not (Test-Path "$CmdLatest\bin\sdkmanager.bat")) {
    Write-Host '[3/5] Baixando Android Command-Line Tools (~150 MB)...' -ForegroundColor Cyan
    $zip = Join-Path $ToolsDir 'cmdline-tools.zip'
    & curl.exe -fL -o $zip 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip'
    $tmp = Join-Path $ToolsDir 'cli_tmp'
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    & tar.exe -xf $zip -C $tmp
    New-Item -ItemType Directory -Force -Path (Join-Path $SdkDir 'cmdline-tools') | Out-Null
    Move-Item (Join-Path $tmp 'cmdline-tools') $CmdLatest -Force
    Remove-Item $tmp -Recurse -Force
    Remove-Item $zip -Force
}

$env:JAVA_HOME = $JdkDir
$env:ANDROID_HOME = $SdkDir
$env:ANDROID_SDK_ROOT = $SdkDir
$env:PATH = "$NodeDir;$JdkDir\bin;$CmdLatest\bin;$SdkDir\platform-tools;$env:PATH"

if (-not (Test-Path "$SdkDir\platforms\android-34")) {
    Write-Host '[4/5] Instalando Android SDK Platform 34 e Build-Tools...' -ForegroundColor Cyan
    ('y' * 20) | & "$CmdLatest\bin\sdkmanager.bat" --licenses | Out-Null
    & "$CmdLatest\bin\sdkmanager.bat" 'platforms;android-34' 'build-tools;34.0.0' 'platform-tools'
}

# 4. Capacitor + Gradle Build
Write-Host '[5/5] Sincronizando Capacitor e compilando FloraSIG.apk...' -ForegroundColor Green
Push-Location $Root
try {
    Copy-Item "$Root\shared\*.js" "$Root\mobile\js\" -Force
    & "$NodeDir\npm.cmd" install
    if (-not (Test-Path "$Root\android")) {
        & "$NodeDir\npx.cmd" cap add android
    }
    & "$NodeDir\node.exe" "$Root\scripts\patch-android-manifest.js"
    & "$NodeDir\npx.cmd" cap sync android

    Push-Location "$Root\android"
    try {
        & .\gradlew.bat assembleDebug
    } finally {
        Pop-Location
    }

    $apkSrc = "$Root\android\app\build\outputs\apk\debug\app-debug.apk"
    $apkDst = "$Root\FloraSIG.apk"
    Copy-Item $apkSrc $apkDst -Force
    Write-Host ""
    Write-Host "SUCESSO! APK gerado em: $apkDst" -ForegroundColor Green
} finally {
    Pop-Location
}
