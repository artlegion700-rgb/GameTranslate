$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$version = (Get-Content 'GameTranslate/manifest.json' -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a three-part version' }
python tools/build.py dist
if ($LASTEXITCODE) { throw 'Packaging failed' }
$zip = "dist/GameTranslate-$version-Chrome.zip"
$exe = 'dist/GameTranslate-Setup.exe'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$versionSource = '[assembly: System.Reflection.AssemblyVersion("' + $version + '.0")]'
Set-Content dist/Version.cs $versionSource -Encoding Ascii
$icon = [IO.File]::ReadAllBytes((Resolve-Path 'GameTranslate/icon128.png').Path)
$header = [byte[]](0,0,1,0,1,0,128,128,0,0,1,0,32,0)
[IO.File]::WriteAllBytes((Join-Path $PWD 'dist/icon.ico'),[byte[]]($header + [BitConverter]::GetBytes([int]$icon.Length) + [BitConverter]::GetBytes([int]22) + $icon))
& $compiler /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 /win32icon:dist/icon.ico "/out:$exe" "/resource:$zip,extension.zip" /reference:System.IO.Compression.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll installer/Setup.cs dist/Version.cs
if ($LASTEXITCODE) { throw 'Compilation failed' }
$result = Start-Process -FilePath (Resolve-Path $exe).Path -ArgumentList '--self-test' -Wait -PassThru
if ($result.ExitCode -ne 0) { throw 'Installer file comparison or update tests failed' }
Write-Host 'Passed installation, update, file comparison and unrelated-file protection checks.'
Get-FileHash $exe,$zip -Algorithm SHA256 | Format-List
