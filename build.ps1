param(
    # Package folder. Default: bin\Release\net9.0-windows\win-x86\publish-pc
    [string]$OutputDir
)

$ErrorActionPreference = 'Stop'
$sourceZip = Join-Path $PSScriptRoot 'ant-libs\ANT_Libraries.zip'
$libraryDir = Join-Path $PSScriptRoot 'ant-libs\pc'
$project = Join-Path $PSScriptRoot 'BrainWalk.csproj'
$output = if ($OutputDir) { [System.IO.Path]::GetFullPath($OutputDir) } else { Join-Path $PSScriptRoot 'bin\Release\net9.0-windows\win-x86\publish-pc' }

& (Join-Path $PSScriptRoot 'create-icon.ps1')

if (-not (Test-Path -LiteralPath $sourceZip)) {
    throw "ANT_Libraries.zip not found: $sourceZip"
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$outer = [System.IO.Compression.ZipFile]::OpenRead($sourceZip)
try {
    $sdkEntry = $outer.GetEntry('ANT_Libraries/ANT-SDK_PC.3.5.zip')
    if ($null -eq $sdkEntry) { throw 'PC ANT SDK archive is missing.' }
    $memory = [System.IO.MemoryStream]::new()
    $sdkStream = $sdkEntry.Open()
    try { $sdkStream.CopyTo($memory) } finally { $sdkStream.Dispose() }
    $memory.Position = 0
    $sdk = [System.IO.Compression.ZipArchive]::new($memory, [System.IO.Compression.ZipArchiveMode]::Read)
    try {
        New-Item -ItemType Directory -Path $libraryDir -Force | Out-Null
        foreach ($name in @('ANT_NET.dll', 'ANT_WrappedLib.dll', 'DSI_CP210xManufacturing_3_1.dll', 'DSI_SiUSBXp_3_1.dll')) {
            $entry = $sdk.GetEntry("ANT-SDK_PC.3.5/Bin/$name")
            if ($null -eq $entry) { throw "PC ANT SDK is missing $name" }
            $destination = Join-Path $libraryDir $name
            $source = $entry.Open()
            $target = [System.IO.File]::Create($destination)
            try { $source.CopyTo($target) } finally { $target.Dispose(); $source.Dispose() }
        }
    } finally { $sdk.Dispose(); $memory.Dispose() }
} finally { $outer.Dispose() }

dotnet publish $project -c Release -r win-x86 --self-contained true -p:PublishSingleFile=true -o $output
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed.' }
$runBat = Join-Path $output 'RUN.bat'
$runBatContent = @'
@echo off
cd /d "%~dp0"
"brainWALK-run.exe" -console
'@
[System.IO.File]::WriteAllText($runBat, $runBatContent, [System.Text.Encoding]::ASCII)

# ---------------------------------------------------------------------------
# Femto minigame: publish next to the launcher so it runs without FemtoSetup.exe.
#   - .NET 8 runtime included (self-contained)       -> no .NET install
#   - Body Tracking runtime (k4abt, onnxruntime, DirectML, models) from NuGet -> no Body Tracking SDK install
#   - Orbbec K4A Wrapper from minigame\orbbec          -> no wrapper download
#   - VC++ runtime DLLs copied app-local                -> no vc_redist install
#   - Orbbec metadata script; the launcher registers it once with admin rights on first use
# ---------------------------------------------------------------------------
$minigameRoot = Join-Path $PSScriptRoot 'minigame'
$minigameProject = Join-Path $minigameRoot 'agent\FemtoSkeletonAgent.csproj'
$minigameOutput = Join-Path $output 'minigame'
$orbbecDir = Join-Path $minigameRoot 'orbbec'

foreach ($required in @('k4a.dll', 'OrbbecSDK.dll', 'depthengine_2_0.dll')) {
    if (-not (Test-Path -LiteralPath (Join-Path $orbbecDir $required))) {
        throw "minigame\orbbec\$required not found. Copy the Orbbec K4A Wrapper 'bin' files into minigame\orbbec (FemtoSetup.exe on a dev PC does this)."
    }
}

if (Test-Path -LiteralPath $minigameOutput) { Remove-Item -LiteralPath $minigameOutput -Recurse -Force }
dotnet publish $minigameProject -c Release -r win-x64 --self-contained true -o $minigameOutput
if ($LASTEXITCODE -ne 0) { throw 'minigame dotnet publish failed.' }

# GPU mode uses DirectML; the CUDA/TensorRT providers (about 245 MB) are never loaded.
foreach ($unused in @('onnxruntime_providers_cuda.dll', 'onnxruntime_providers_tensorrt.dll')) {
    $path = Join-Path $minigameOutput $unused
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
}
Get-ChildItem -LiteralPath $minigameOutput -Filter *.pdb -Recurse | Remove-Item -Force

foreach ($required in @('FemtoSkeletonAgent.exe', 'k4abt.dll', 'onnxruntime.dll', 'directml.dll', 'dnn_model_2_0_op11.onnx', 'k4a.dll', 'OrbbecSDK.dll', 'wwwroot\index.html', 'games\index.html')) {
    if (-not (Test-Path -LiteralPath (Join-Path $minigameOutput $required))) {
        throw "minigame package is missing $required"
    }
}

# App-local Visual C++ runtime (x64) for k4a/OrbbecSDK/onnxruntime/k4abt.
$system64 = if ([Environment]::Is64BitProcess) { Join-Path $env:WINDIR 'System32' } else { Join-Path $env:WINDIR 'Sysnative' }
foreach ($dll in @('vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll', 'msvcp140_2.dll', 'concrt140.dll')) {
    $source = Join-Path $system64 $dll
    if (Test-Path -LiteralPath $source) { Copy-Item -LiteralPath $source -Destination $minigameOutput -Force }
    elseif ($dll -in @('vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll')) { throw "VC++ runtime $dll not found on the build PC. Install vc_redist.x64 on the build PC." }
}

Copy-Item -LiteralPath (Join-Path $minigameRoot 'tools\setup-src\obsensor_metadata_win10.ps1') -Destination $minigameOutput -Force

$minigameSize = (Get-ChildItem -LiteralPath $minigameOutput -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host "Published: $output"
Write-Host "Console launcher: $runBat"
Write-Host ("Minigame: {0} ({1:N0} MB)" -f $minigameOutput, $minigameSize)
