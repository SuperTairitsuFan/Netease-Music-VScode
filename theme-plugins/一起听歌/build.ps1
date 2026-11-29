$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

node .\validate.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$manifestText = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot "plugin.json"), [System.Text.Encoding]::UTF8)
$manifest = $manifestText | ConvertFrom-Json
$version = $manifest.version
$root = Split-Path (Split-Path $PSScriptRoot)
$outDir = Join-Path $root "dist-vsix"
New-Item -ItemType Directory -Force $outDir | Out-Null
$out = Join-Path $outDir ($manifest.name + "-" + $version + ".zip")

$temp = Join-Path $env:TEMP ("theme-plugin-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force $temp | Out-Null
try {
  Copy-Item .\plugin.json $temp
  Copy-Item .\webview.js $temp
  Copy-Item .\style.css $temp
  Copy-Item .\README.md $temp
  if (Test-Path .\host.js) { Copy-Item .\host.js $temp }
  if (Test-Path $out) { Remove-Item $out -Force }
  Compress-Archive -Path (Join-Path $temp "*") -DestinationPath $out -CompressionLevel Optimal
  Write-Host "打包完成：$out"
} finally {
  Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
}
