<#
.SYNOPSIS
    构建《水渠大作战》单文件版 HTML。

.DESCRIPTION
    把 src/assets 下的地块、管道、水流帧、高亮素材统一转为 base64，
    注入 tools/single-file/template.html 的 __ASSET_JSON__ 占位符，
    输出到 release/ 目录。产物不依赖任何外部文件，双击即可运行。

    地块原图为 1024px，默认压缩到 64px（最近邻缩放，像素风无损），
    以控制单文件体积；管道、水流帧、高亮原图已是 32px，直接内联。

.PARAMETER TerrainSize
    地块缩放后的边长（像素），默认 64。调大更清晰但体积上升。

.PARAMETER OutFile
    输出文件路径，默认 release/水渠大作战-单文件版.html。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\build-single-file.ps1

.EXAMPLE
    npm run build:single
#>
[CmdletBinding()]
param(
    [int]$TerrainSize = 64,
    [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$toolDir = $PSScriptRoot
$root = Split-Path -Parent $toolDir
$assetRoot = Join-Path $root 'src\assets'
$templatePath = Join-Path $toolDir 'single-file\template.html'

if (-not $OutFile) {
    $OutFile = Join-Path $root 'release\水渠大作战-单文件版.html'
}

foreach ($path in @($assetRoot, $templatePath)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "缺少必需路径: $path"
    }
}

$workDir = Join-Path ([IO.Path]::GetTempPath()) ('shuiqu-single-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $workDir | Out-Null

try {
    $sources = [ordered]@{}

    # 地块需要缩放，先输出到临时目录
    $terrainOut = Join-Path $workDir 'terrain'
    New-Item -ItemType Directory -Path $terrainOut | Out-Null

    $terrainNames = @('farmland', 'wet', 'irrigated', 'rock', 'roots', 'reservoir', 'spring', 'wasteland')
    foreach ($name in $terrainNames) {
        $source = Join-Path $assetRoot ("terrain\{0}.png" -f $name)
        if (-not (Test-Path -LiteralPath $source)) { throw "缺少地块素材: $source" }

        $target = Join-Path $terrainOut ("{0}.png" -f $name)
        $image = [System.Drawing.Image]::FromFile($source)
        try {
            $bitmap = New-Object System.Drawing.Bitmap $TerrainSize, $TerrainSize
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
                $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
                $graphics.DrawImage($image, 0, 0, $TerrainSize, $TerrainSize)
            } finally {
                $graphics.Dispose()
            }
            $bitmap.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
            $bitmap.Dispose()
        } finally {
            $image.Dispose()
        }

        $sources['terrain:' + $name] = $target
    }

    # 管道与水流帧
    foreach ($index in 1..11) {
        $id = 'P' + $index.ToString('00')

        $pipePath = Join-Path $assetRoot ("pipes\{0}.png" -f $id)
        if (-not (Test-Path -LiteralPath $pipePath)) { throw "缺少管道素材: $pipePath" }
        $sources['pipe:' + $id] = $pipePath

        foreach ($frame in 1..4) {
            $framePath = Join-Path $assetRoot ("water\{0}_{1}.png" -f $id, $frame)
            if (-not (Test-Path -LiteralPath $framePath)) { throw "缺少水流素材: $framePath" }
            $sources[('water:{0}_{1}' -f $id, $frame)] = $framePath
        }
    }

    # 高亮
    foreach ($highlight in @('available', 'conflict', 'match', 'selected')) {
        $highlightPath = Join-Path $assetRoot ("highlights\{0}.png" -f $highlight)
        if (-not (Test-Path -LiteralPath $highlightPath)) { throw "缺少高亮素材: $highlightPath" }
        $sources['hl:' + $highlight] = $highlightPath
    }

    # 转 base64
    $encoded = [ordered]@{}
    foreach ($key in $sources.Keys) {
        $bytes = [IO.File]::ReadAllBytes($sources[$key])
        $encoded[$key] = 'data:image/png;base64,' + [Convert]::ToBase64String($bytes)
    }
    $json = $encoded | ConvertTo-Json -Compress

    # 注入模板
    $template = [IO.File]::ReadAllText($templatePath, [Text.Encoding]::UTF8)
    if ($template.IndexOf('__ASSET_JSON__') -lt 0) {
        throw '模板缺少 __ASSET_JSON__ 占位符'
    }
    $html = $template.Replace('__ASSET_JSON__', $json)
    if ($html.IndexOf('__ASSET_JSON__') -ge 0) {
        throw '占位符替换失败，请检查模板'
    }

    # 输出
    $outDir = Split-Path -Parent $OutFile
    if (-not (Test-Path -LiteralPath $outDir)) {
        New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    }
    [IO.File]::WriteAllText($OutFile, $html, (New-Object Text.UTF8Encoding($false)))

    $sizeKb = [Math]::Round((Get-Item -LiteralPath $OutFile).Length / 1KB, 1)
    Write-Host '构建完成'
    Write-Host ("  输出: {0}" -f $OutFile)
    Write-Host ("  体积: {0} KB" -f $sizeKb)
    Write-Host ("  内联资源: {0} 个" -f $encoded.Keys.Count)
    Write-Host ("  地块尺寸: {0}px" -f $TerrainSize)
}
finally {
    if (Test-Path -LiteralPath $workDir) {
        Remove-Item -LiteralPath $workDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
