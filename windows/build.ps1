[CmdletBinding()]
param(
    [string]$WebView2Dir,
    [switch]$FetchWebView2
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'dist\windows'
$lib = Join-Path $target 'lib'
$version = '1.0.3537.50'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $csc)) {throw 'Нужен компилятор .NET Framework 4.x для Windows x64.'}
if ($WebView2Dir -and $FetchWebView2) {throw 'Выберите один источник библиотек WebView2.'}
$cache = Join-Path $root ".cache\webview2-$version"
if ($FetchWebView2) {
    $package = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    $archive = Join-Path $cache 'sdk.zip'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri $package -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $cache -Force
}
if (!$WebView2Dir) { $WebView2Dir = $cache }
if (!(Test-Path -LiteralPath $WebView2Dir -PathType Container)) {
    throw 'Укажите -WebView2Dir с библиотеками или -FetchWebView2 для загрузки SDK из NuGet.'
}
$hashes = @{
    'Microsoft.Web.WebView2.Core.dll' = 'E6C517412C245C0F0D65FC494D4F7BF883EBA3CFD7023C3F66CC1FE774EC0A22'
    'Microsoft.Web.WebView2.WinForms.dll' = '362EDE7ADC427FF631CD313418D6D331C01EB1F7874A5CA54911130739792145'
    'WebView2Loader.dll' = '2F965E10AED3B356A408978A0E6D74EB86E3E722DD008FA9AD39F68884479E85'
}
New-Item -ItemType Directory -Force -Path (Join-Path $lib 'ui') | Out-Null
foreach ($name in $hashes.Keys) {
    $match = Get-ChildItem -LiteralPath $WebView2Dir -Filter $name -Recurse -File |
        Where-Object { (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash -eq $hashes[$name] } |
        Select-Object -First 1
    if (!$match) { throw "Нет подходящей библиотеки $name из WebView2 $version для Windows x64." }
    Copy-Item -LiteralPath $match.FullName -Destination $lib -Force
}
foreach ($name in @('NOTICE.txt','LICENSE.txt')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $lib -Force
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Журнал.exe.config') -Destination $target -Force
$shared = Join-Path $root 'shared'
$uiFiles = @()
foreach ($file in Get-ChildItem -LiteralPath $shared -Recurse -File) {
    if ($file.Extension -notin @('.html','.js','.css','.svg')) {continue}
    $relative = $file.FullName.Substring($shared.Length+1)
    $uiFiles += "lib/ui/" + $relative.Replace("\","/")
    $dest = Join-Path (Join-Path $lib 'ui') $relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $dest -Force
}
$meta = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json
if ($meta.version -cnotmatch '^\d{1,5}\.\d{1,5}\.\d{1,5}$' -or $meta.name -cnotmatch '^[a-z0-9-]+$' -or
    $meta.releaseOwner -notmatch '^[a-z0-9-]+$' -or $meta.releaseOwnerId -notmatch '^\d+$' -or
    $meta.productName -notmatch '^[a-zа-яё0-9 -]+$') { throw 'Проверьте параметры выпуска в package.json.' }
$asset = "$($meta.name)-windows-x64.zip"
$generated = Join-Path $root 'dist\Product.cs'
@"
using System.Reflection;
[assembly: AssemblyTitle("$($meta.productName)")]
[assembly: AssemblyProduct("$($meta.productName)")]
[assembly: AssemblyVersion("$($meta.version).0")]
[assembly: AssemblyInformationalVersion("$($meta.version)")]
internal static class Product {
    internal const string Name = "$($meta.productName)";
    internal const string Current = "$($meta.version)";
    internal const string Repo = "$($meta.releaseOwner)/$($meta.name)";
    internal const long OwnerId = $($meta.releaseOwnerId);
    internal const string Asset = "$asset";
}
"@ | Set-Content -Encoding UTF8 -LiteralPath $generated
$installer = Join-Path $root 'dist\Apply.exe'
$common = @('/nologo','/codepage:65001','/target:winexe','/platform:x64','/optimize+',"/win32icon:$PSScriptRoot\Journal.ico",
    '/r:System.Windows.Forms.dll','/r:System.IO.Compression.dll',$generated,"$PSScriptRoot\Package.cs")
& $csc "/out:$installer" @common "$PSScriptRoot\Installer.cs"
if ($LASTEXITCODE) {throw 'Ошибка сборки установщика.'}
& $csc "/out:$target\Журнал.exe" @common "/resource:$installer,Installer" /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\Journal.cs" "$PSScriptRoot\JournalStore.cs" "$PSScriptRoot\Release.cs" "$PSScriptRoot\Updates.cs"
if ($LASTEXITCODE) {throw 'Ошибка сборки приложения.'}
Write-Output "Готово — $target\Журнал.exe"

# Package only build inputs, never a recursive copy of the running application.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archivePath = Join-Path $root "dist\$asset"
$items = @('Журнал.exe','Журнал.exe.config','lib/LICENSE.txt','lib/NOTICE.txt') +
    @($hashes.Keys | ForEach-Object {"lib/$_"}) + $uiFiles
$stream = [IO.File]::Open($archivePath,[IO.FileMode]::Create)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create,$true,[Text.Encoding]::UTF8)
    try {
        foreach ($item in $items) {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $target $item),$item) | Out-Null
        }
    } finally { $zip.Dispose() }
} finally { $stream.Dispose() }
Write-Output "Архив для выпуска — $archivePath"
