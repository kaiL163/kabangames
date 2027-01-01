$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$p=[Security.Cryptography.CspParameters]::new(24)
$p.KeyContainerName='KabanGames.SiGame.Release.v1'
$p.Flags='UseExistingKey'
$key=[Security.Cryptography.RSACryptoServiceProvider]::new(3072,$p)
try {
 if($key.ToXmlString($false) -cne (Get-Content update-public.xml -Raw).Trim()){throw 'Release key mismatch'}
 $version=[Reflection.AssemblyName]::GetAssemblyName("$PWD\build\app\SiGame.exe").Version.ToString()
 $dir='../frontend/public/images/si-desktop'
 New-Item -ItemType Directory -Force $dir | Out-Null
 $file='release/Kaban-SiGame-Setup-x64.exe'
 $payload="$version|$((Get-FileHash $file).Hash)"
 $sig=[Convert]::ToBase64String($key.SignData([Text.Encoding]::UTF8.GetBytes($payload),'SHA256'))
 Copy-Item $file "$dir/setup.exe"
 "$payload|$sig"|Set-Content "$dir/latest.txt" -Encoding ascii
 $hash=(Get-FileHash build/app/SiGame.exe).Hash
 $bytes=[Text.Encoding]::UTF8.GetBytes("SiGame.exe|$version|$hash")
 $signature=[Convert]::ToBase64String($key.SignData($bytes,'SHA256'))
 Copy-Item build/app/SiGame.exe "$dir/client.bin"
 "$version|$hash|$signature"|Set-Content "$dir/client.txt" -Encoding ascii
}finally{$key.Dispose()}
