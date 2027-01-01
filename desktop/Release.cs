using System;
using System.IO;
using System.Text;
using System.Reflection;
using System.Security.Cryptography;

static class Release {
    internal static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
    internal static readonly string Target=Path.Combine(Root,"SiGame.exe");
    internal static readonly string Pending=Path.Combine(Root,"SiGame.next");
    internal static readonly string Manifest=Path.Combine(Root,"SiGame.release");
    internal static readonly string Failed=Path.Combine(Root,"SiGame.failed");
    internal static readonly string Helper=Path.Combine(Root,"KabanUpdate.exe");

    internal static string Hash(Stream stream){
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","");
    }
    internal static string[] Parse(string text){
        var f=text.Trim().Split('|');
        if(f.Length!=3||f[1].Length!=64)throw new InvalidDataException();
        using(var key=new RSACryptoServiceProvider())
        using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("release-key"))){
            key.PersistKeyInCsp=false;
            key.FromXmlString(reader.ReadToEnd().Trim());
            if(!key.VerifyData(Encoding.UTF8.GetBytes("SiGame.exe|"+f[0]+"|"+f[1]),"SHA256",Convert.FromBase64String(f[2])))
                throw new InvalidDataException("Неверная подпись обновления");
        }
        return f;
    }
    internal static bool Ready(){
        if(!File.Exists(Pending)||!File.Exists(Manifest))return false;
        var f=Parse(File.ReadAllText(Manifest));
        if(new Version(f[0])<=AssemblyName.GetAssemblyName(Target).Version)return false;
        using(var file=File.OpenRead(Pending))return Hash(file)==f[1];
    }
}
