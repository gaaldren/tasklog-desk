$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $meta = Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    & $csc /nologo /target:exe /codepage:65001 /out:dist\UpdateTests.exe /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:System.IO.Compression.dll dist\Product.cs windows\Release.cs windows\Package.cs tests\UpdateTests.cs
    if ($LASTEXITCODE) {throw 'Update test compilation failed'}
    & .\dist\UpdateTests.exe "dist\$($meta.name)-windows-x64.zip"
    if ($LASTEXITCODE) {throw 'Update tests failed'}
} finally { Pop-Location }
