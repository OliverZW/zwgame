@echo off
setlocal
set "EXCFG_ROOT=%~dp0"
set "EXCFG_CONFIG=%~1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$text = [IO.File]::ReadAllText((Join-Path $env:EXCFG_ROOT 'export.bat')); & ([scriptblock]::Create(($text -split ':__POWERSHELL__\r?\n', 2)[1]))"
set "EXCFG_EXIT_CODE=%errorlevel%"
echo.
echo Export finished. Exit code: %EXCFG_EXIT_CODE%
if not "%EXCFG_NO_PAUSE%"=="1" pause
exit /b %EXCFG_EXIT_CODE%
:__POWERSHELL__
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
try {
    $configPath = $env:EXCFG_CONFIG
    if ([string]::IsNullOrEmpty($configPath)) { $configPath = Join-Path $env:EXCFG_ROOT 'export.json' }
    $configPath = [IO.Path]::GetFullPath($configPath)
    $raw = [IO.File]::ReadAllText($configPath, [Text.Encoding]::UTF8)
    $config = ConvertFrom-Json -InputObject $raw
    $keys = @($config.PSObject.Properties.Name)
    $required = @('language','side','input','bin_output','code_output')
    if ($keys.Count -ne 5 -or @($keys | Where-Object { $_ -cnotin $required }).Count -ne 0) { throw 'Expected exactly: language, side, input, bin_output, code_output' }
    foreach ($key in $required) {
        if ($config.$key -isnot [string] -or [string]::IsNullOrEmpty($config.$key)) { throw "Invalid config field: $key" }
    }
    $base = [IO.Path]::GetDirectoryName($configPath)
    $inputPath = $config.input
    $binPath = $config.bin_output
    $codePath = $config.code_output
    if (-not [IO.Path]::IsPathRooted($inputPath)) { $inputPath = Join-Path $base $inputPath }
    if (-not [IO.Path]::IsPathRooted($binPath)) { $binPath = Join-Path $base $binPath }
    if (-not [IO.Path]::IsPathRooted($codePath)) { $codePath = Join-Path $base $codePath }
    $exe = Join-Path $env:EXCFG_ROOT 'excfg.exe'
    if (-not [IO.File]::Exists($exe)) { throw "Executable not found: $exe" }
    # --config preserves strict duplicate-key validation in Rust.
    # Native output goes directly to the console; no capture, filters or formatting.
    & $exe --config $configPath --language $config.language --side $config.side --input $inputPath --bin-output $binPath --code-output $codePath
    $code = $LASTEXITCODE
    exit $code
} catch {
    [Console]::Error.WriteLine('CONFIG: ' + $_.Exception.Message)
    exit 1
}
