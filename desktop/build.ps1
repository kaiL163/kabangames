param([string]$Compiler = "$PSScriptRoot\build\compiler\ISCC.exe")
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force build/app,release | Out-Null
if(!(Test-Path build/w.zip)){
 Invoke-WebRequest https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg -OutFile build/w.zip
}
if((Get-FileHash build/w.zip).Hash -ne '5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA'){throw 'SDK checksum'}
if(!(Test-Path build/w/LICENSE.txt)){Expand-Archive build/w.zip -Force}
Copy-Item build/w/lib/net462/Microsoft.Web.WebView2.Core.dll,build/w/lib/net462/Microsoft.Web.WebView2.WinForms.dll,build/w/build/native/x64/WebView2Loader.dll,build/w/LICENSE.txt,build/w/NOTICE.txt build/app
Add-Type -AssemblyName System.Drawing
$portrait=[Drawing.Bitmap]::FromFile((Resolve-Path ../frontend/public/images/si-professor.png))
foreach($size in 328,110){
 $height=if($size -eq 328){628}else{110}
 $canvas=[Drawing.Bitmap]::new($size,$height,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
 $g=[Drawing.Graphics]::FromImage($canvas)
 $g.Clear([Drawing.Color]::FromArgb(24,57,47))
 $g.DrawImage($portrait,0,($height-$size)/2,$size,$size)
 if($size -eq 328){
   $g.DrawString('K A B A N   G A M E S',[Drawing.Font]::new('Segoe UI',15,[Drawing.FontStyle]::Bold),[Drawing.Brushes]::Cornsilk,36,55)
   $g.DrawString('SiGame',[Drawing.Font]::new('Segoe UI',46,[Drawing.FontStyle]::Bold),[Drawing.Brushes]::White,38,478)
 }
 $canvas.Save("$PSScriptRoot\build\wizard$size.bmp",[Drawing.Imaging.ImageFormat]::Bmp)
 $g.Dispose();$canvas.Dispose()
}
$ico=[IO.BinaryWriter]::new([IO.File]::Create("$PSScriptRoot\build\app\SiGame.ico"))
$sizes=16,24,32,48,64,128,256
$ico.Write([uint16]0);$ico.Write([uint16]1);$ico.Write([uint16]$sizes.Count)
$offset=6+16*$sizes.Count
$payload=[IO.MemoryStream]::new()
foreach($n in $sizes){
 $img=[Drawing.Bitmap]::new($portrait,$n,$n)
 $buf=[IO.MemoryStream]::new()
 $img.Save($buf,[Drawing.Imaging.ImageFormat]::Png)
 $ico.Write([byte]($n%256));$ico.Write([byte]($n%256));$ico.Write([uint16]0)
 $ico.Write([uint16]1);$ico.Write([uint16]32);$ico.Write([int]$buf.Length);$ico.Write([int]$offset)
 $offset+=$buf.Length;$buf.WriteTo($payload);$buf.Dispose();$img.Dispose()
}
$ico.Write($payload.ToArray());$ico.Dispose();$portrait.Dispose()
Push-Location ../frontend
try {
 node --input-type=module -e "import {build} from 'vite'; await build({mode:'desktop',publicDir:false,build:{outDir:'../desktop/build/site',emptyOutDir:true}})"
 if($LASTEXITCODE){throw 'Vite'}
}finally{Pop-Location}
$html=(Get-Content build/site/index.html -Raw) -replace '<link [^>]*https://fonts[^>]+>',''
$html.Replace('KABAN GAMES — игры для компании','SiGame · Kaban Games') | Set-Content build/site/index.html -Encoding utf8
Copy-Item menu.html build/site/desktop-menu.html
New-Item -ItemType Directory -Force build/site/images | Out-Null
Copy-Item ../frontend/public/images/si-*.png,../frontend/public/images/winter-hall.png,../frontend/public/images/kaban-favicon-v2.png build/site/images
$site=(Resolve-Path build/site).Path
$resources=Get-ChildItem build/site -File -Recurse | ForEach-Object {
 $rel=$_.FullName.Substring($site.Length).Replace('\','/')
 "/resource:build/site$rel,site$rel"
}
$resources | Set-Content build/resources.rsp -Encoding ascii
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /win32icon:build/app/SiGame.ico /reference:build/app/Microsoft.Web.WebView2.Core.dll /reference:build/app/Microsoft.Web.WebView2.WinForms.dll @resources /out:build/app/SiGame.exe /reference:System.Net.Http.dll /resource:update-public.xml,release-key Client.cs Extras.cs Updates.cs Release.cs
if($LASTEXITCODE){throw 'Client'}
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /win32icon:build/app/SiGame.ico /out:build/app/KabanUpdate.exe /resource:update-public.xml,release-key KabanUpdate.cs Release.cs
if($LASTEXITCODE){throw 'C#'}
Compress-Archive build/app/* release/Kaban-SiGame-Portable-x64.zip -Force
Set-Content build/installed.flag 'SiGame'
& $Compiler /Qp setup.iss
if($LASTEXITCODE){throw 'Inno Setup'}




