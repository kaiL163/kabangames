using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Drawing;
using System.Windows.Forms;
using System.Reflection;
using System.Text;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Threading.Tasks;

partial class Client {
    const string Channel=OriginUrl+"/images/si-desktop/";
    readonly Timer updateTimer=new Timer{Interval=120000};
    bool checking;
    string pending, digest;
    bool installed;
    bool installNow;
    void WatchUpdates(){
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        installed=File.Exists(Path.Combine(Application.StartupPath,"installed.flag"));
        updateTimer.Tick+=async delegate{await CheckUpdate();};
        FormClosed+=delegate{
            updateTimer.Dispose();
            if(pending!=null&&(installed||installNow))LaunchUpdate();
        };
        updateTimer.Start();
        CheckOnStart();
    }
    async void CheckOnStart(){await CheckUpdate();}
    static string HashFile(string file){
        using(var sha=SHA256.Create())
        using(var input=File.OpenRead(file))
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","");
    }
    static bool ValidRelease(string version,string hash,string signature){
        using(var key=new RSACryptoServiceProvider())
        using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("release-key"))){
            key.PersistKeyInCsp=false;
            key.FromXmlString(reader.ReadToEnd().Trim());
            return key.VerifyData(Encoding.UTF8.GetBytes(version+"|"+hash),"SHA256",Convert.FromBase64String(signature));
        }
    }
    async Task CheckUpdate(){
        if(checking||pending!=null||IsDisposed)return;
        checking=true;
        try{
            using(var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false})){
                http.Timeout=TimeSpan.FromSeconds(80);
                http.MaxResponseContentBufferSize=4096;
                var fields=(await http.GetStringAsync(Channel+"latest.txt?t="+DateTime.UtcNow.Ticks)).Trim().Split('|');
                if(fields.Length!=3||!ValidRelease(fields[0],fields[1],fields[2]))return;
                var next=new Version(fields[0]);
                if(next<=Assembly.GetExecutingAssembly().GetName().Version)return;
                string path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Kaban Games","SiGame","Updates");
                Directory.CreateDirectory(path);
                string file=Path.Combine(path,"SiGame-"+next+".exe");
                if(!File.Exists(file)||HashFile(file)!=fields[1]){
                    using(var download=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false})){
                        download.MaxResponseContentBufferSize=128*1024*1024;
                        var bytes=await download.GetByteArrayAsync(Channel+"setup.exe?v="+next);
                        using(var sha=SHA256.Create()){
                            if(BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","")!=fields[1])return;
                        }
                        File.WriteAllBytes(file,bytes);
                    }
                }
                if(IsDisposed)return;
                pending=file;
                digest=fields[1];
                updateTimer.Stop();
                var notice=new Button{Dock=DockStyle.Bottom,Height=34,BackColor=Color.FromArgb(24,57,47),ForeColor=Color.Cornsilk,FlatStyle=FlatStyle.Flat,
                    Text="SiGame "+next+"  •  "+(installed?"Обновится после выхода. Установить сейчас?":"Обновление готово. Установить приложение?")};
                notice.Click+=delegate{
                    if(MessageBox.Show(this,"Закрыть игру и запустить установщик?","SiGame",MessageBoxButtons.YesNo)==DialogResult.Yes){
                        installNow=true;Close();
                    }
                };
                Controls.Add(notice);
                notice.SendToBack();
            }
        }catch(Exception e){Debug.WriteLine(e.Message);}
        finally{checking=false;}
    }
    void LaunchUpdate(){
        try{
            if(HashFile(pending)!=digest)return;
            string args=installed?"/CURRENTUSER /VERYSILENT /NORESTART /SUPPRESSMSGBOXES /DIR=\""+Application.StartupPath+"\"":"";
            Process.Start(new ProcessStartInfo(pending,args){UseShellExecute=true});
        }catch(Exception e){MessageBox.Show("Не удалось запустить обновление: "+e.Message);}
    }
}

