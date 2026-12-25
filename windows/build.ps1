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
foreach ($file in Get-ChildItem -LiteralPath $shared -Recurse -File) {
    if ($file.Extension -notin @('.html','.js','.css','.svg')) {continue}
    $relative = $file.FullName.Substring($shared.Length+1)
    $dest = Join-Path (Join-Path $lib 'ui') $relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $dest -Force
}
& $csc /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$target\Журнал.exe" "/win32icon:$PSScriptRoot\Journal.ico" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" (Join-Path $PSScriptRoot 'Journal.cs') (Join-Path $PSScriptRoot 'JournalStore.cs')
if ($LASTEXITCODE) {throw 'Ошибка сборки приложения.'}
Write-Output "Готово — $target\Журнал.exe"
