import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
if (args.some(arg => arg !== '--force')) throw Error('Usage: npm run thumbnails -- [--force]');
if (process.platform !== 'win32') throw Error('Thumbnail generation uses Windows System.Drawing.');

const generator = String.raw`$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = (Get-Location).Path
$catalogPath = Join-Path $root 'data/assets.json'
$catalog = Get-Content -LiteralPath $catalogPath -Raw -Encoding UTF8 | ConvertFrom-Json
New-Item -ItemType Directory -Force -Path (Join-Path $root 'assets/thumbs') | Out-Null
$changed = $false
foreach ($asset in $catalog.assets) {
    if ($asset.parent -or $asset.category -eq 'effect' -or $asset.path -notlike '*.png') { continue }
    if ($asset.id -notmatch '^[\w-]+$' -or $asset.path -notmatch '^assets/[\w./-]+\.png$' -or ($asset.path.Split('/') -contains '..')) {
        throw "Invalid asset path: $($asset.path)"
    }
    $thumbnail = 'assets/thumbs/' + $asset.id + '.png'
    if ($asset.thumbnail -and $asset.thumbnail -notmatch '^assets/thumbs/[\w-]+\.png$') {
        throw "Invalid thumbnail path: $($asset.thumbnail)"
    }
    if ($asset.thumbnail) { $thumbnail = $asset.thumbnail }
    $sourcePath = Join-Path $root $asset.path
    $targetPath = Join-Path $root $thumbnail
    if ($Force -or !(Test-Path -LiteralPath $targetPath) -or
        (Get-Item -LiteralPath $sourcePath).LastWriteTimeUtc -gt (Get-Item -LiteralPath $targetPath).LastWriteTimeUtc) {
        $source = [System.Drawing.Image]::FromFile($sourcePath)
        $bitmap = [System.Drawing.Bitmap]::new(144, 108)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $width = $asset.crop[2] - $asset.crop[0]
            $height = $asset.crop[3] - $asset.crop[1]
            if ($width -le 0 -or $height -le 0 -or $asset.crop[2] -gt $source.Width -or $asset.crop[3] -gt $source.Height) {
                throw "Invalid crop: $($asset.id)"
            }
            $scale = [Math]::Min(140 / $width, 104 / $height)
            $w = [Math]::Max(1, [int]($width * $scale))
            $h = [Math]::Max(1, [int]($height * $scale))
            $dst = [System.Drawing.Rectangle]::new((144 - $w) / 2, (108 - $h) / 2, $w, $h)
            $graphics.DrawImage($source, $dst, $asset.crop[0], $asset.crop[1], $width, $height, [System.Drawing.GraphicsUnit]::Pixel)
            $bitmap.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $graphics.Dispose()
            $bitmap.Dispose()
            $source.Dispose()
        }
        Write-Output $thumbnail
    }
    if (!$asset.thumbnail) {
        $asset | Add-Member -NotePropertyName thumbnail -NotePropertyValue $thumbnail -Force
        $changed = $true
    }
}
if ($changed) {
    $json = ConvertTo-Json -InputObject $catalog -Depth 40
    [IO.File]::WriteAllText($catalogPath, $json + [Environment]::NewLine)
}
`;

const result = spawnSync('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-Command',
  (args.includes('--force') ? '$Force = $true; ' : '$Force = $false; ') + generator
], {cwd:fileURLToPath(new URL('../',import.meta.url)),stdio:'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
