using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading.Tasks;

partial class Client {
    const string Channel=OriginUrl+"/images/si-desktop/";
    readonly Timer updateTimer=new Timer{Interval=120000};
    static string readyEvent;
    bool checking;
    static bool StartUpdate(){
        try{
            if(!File.Exists(Release.Helper)||!Release.Ready())return false;
            Process.Start(new ProcessStartInfo(Release.Helper,Process.GetCurrentProcess().Id.ToString()){
                WorkingDirectory=Release.Root,UseShellExecute=false});
            return true;
        }catch(Exception e){Debug.WriteLine(e.Message);return false;}
    }
    void WatchUpdates(){
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        updateTimer.Tick+=async delegate{await CheckUpdate();};
        FormClosed+=delegate{updateTimer.Dispose();};
        updateTimer.Start();
        CheckOnStart();
    }
    async void CheckOnStart(){await CheckUpdate();}
    async Task CheckUpdate(){
        if(checking||IsDisposed)return;
        checking=true;
        try{
            using(var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false})){
                http.Timeout=TimeSpan.FromSeconds(90);
                http.MaxResponseContentBufferSize=64000000;
                var text=(await http.GetStringAsync(Channel+"client.txt?t="+DateTime.UtcNow.Ticks)).Trim();
                var f=Release.Parse(text);
                var version=new Version(f[0]);
                if(version<=typeof(Client).Assembly.GetName().Version)return;
                if(File.Exists(Release.Failed)&&File.ReadAllText(Release.Failed).Trim()==text)return;
                var bytes=await http.GetByteArrayAsync(Channel+"client.bin?v="+version);
                if(IsDisposed)return;
                if(Release.Hash(new MemoryStream(bytes))!=f[1])throw new InvalidDataException();
                File.WriteAllBytes(Release.Pending,bytes);
                File.WriteAllText(Release.Manifest,text);
                updateTimer.Stop();
                var notice=new Button{Dock=DockStyle.Bottom,Height=34,BackColor=Color.FromArgb(24,57,47),ForeColor=Color.Cornsilk,FlatStyle=FlatStyle.Flat,
                    Text="SiGame "+version.ToString(3)+" готова · Обновится при следующем запуске · Перезапустить сейчас"};
                notice.Click+=delegate{
                    if(MessageBox.Show(this,"Прервать текущую сессию и перезапустить SiGame?","SiGame",MessageBoxButtons.YesNo)==DialogResult.Yes&&StartUpdate())Close();
                };
                Controls.Add(notice);
                notice.SendToBack();
            }
        }catch(Exception e){Debug.WriteLine(e.Message);}
        finally{checking=false;}
    }
}
