using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Reflection;

using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("SiGame")]
[assembly: AssemblyCompany("Kaban Games")]
[assembly: AssemblyProduct("Kaban Games • SiGame")]
[assembly: AssemblyVersion("1.8.0.0")]

partial class Client : Form {
    const string OriginUrl = "https://games.kaban4ik.xyz";
    const string MenuUrl=OriginUrl+"/";
    readonly WebView2 web=new WebView2();
    bool full;
    readonly Panel surface=new Panel { Dock=DockStyle.Fill,BackColor=Color.Black };
    string resolution="auto";
    bool preferred=true;
    static readonly string SettingsFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Kaban Games","SiGame","display.txt");
    string DisplayValue(){return (preferred?"full:":"window:")+resolution;}
    Size TargetSize(){
        if(resolution=="auto")return Size.Empty;
        var parts=resolution.Split('x');
        return new Size(int.Parse(parts[0]),int.Parse(parts[1]));
    }
    void LayoutGame(){
        if(surface.Width<1||surface.Height<1)return;
        var wanted=TargetSize();
        var area=surface.ClientRectangle;
        double zoom=1;
        if(!wanted.IsEmpty){
            double factor=Math.Min((double)area.Width/wanted.Width,(double)area.Height/wanted.Height);
            if(full){
                int w=(int)Math.Round(factor*wanted.Width),h=(int)Math.Round(factor*wanted.Height);
                area=new Rectangle((area.Width-w)/2,(area.Height-h)/2,w,h);
            }
            using(var g=CreateGraphics())zoom=Math.Max(.25,Math.Min(5,factor*96/g.DpiX));
        }
        web.Bounds=area;
        if(web.CoreWebView2!=null&&Math.Abs(web.ZoomFactor-zoom)>.001)web.ZoomFactor=zoom;
    }
    void ApplyDisplay(bool on){
        var screen=Screen.FromControl(this);
        full=on;
        WindowState=FormWindowState.Normal;
        FormBorderStyle=on?FormBorderStyle.None:FormBorderStyle.Sizable;
        if(on)Bounds=screen.Bounds;
        else{
            var work=screen.WorkingArea;
            var size=TargetSize();
            if(size.IsEmpty)size=new Size(1180,720);
            double scale=Math.Min(1,Math.Min((work.Width-Width+ClientSize.Width)/(double)size.Width,(work.Height-Height+ClientSize.Height)/(double)size.Height));
            ClientSize=new Size((int)(scale*size.Width),(int)(scale*size.Height));
            Location=new Point(work.Left+(work.Width-Width)/2,work.Top+(work.Height-Height)/2);
        }
        LayoutGame();
    }
    void SetDisplay(string value,bool save){
        if(!System.Text.RegularExpressions.Regex.IsMatch(value,@"\A(full|window):(auto|960x540|1024x576|1280x720|1366x768|1440x900|1600x900|1920x1080|1920x1200|2560x1440|3440x1440|3840x2160)\z"))return;
        preferred=value.StartsWith("full:");
        resolution=value.Split(':')[1];
        ApplyDisplay(preferred);
        if(save){
            try{
                Directory.CreateDirectory(Path.GetDirectoryName(SettingsFile));
                File.WriteAllText(SettingsFile,DisplayValue());
            }catch(IOException){MessageBox.Show("Не удалось сохранить режим экрана");}
            web.CoreWebView2.PostWebMessageAsString("display:"+DisplayValue());
        }
    }
    void ConfigureDisplay(){
        string value="full:auto";
        try{if(File.Exists(SettingsFile))value=File.ReadAllText(SettingsFile);}catch(IOException){}
        SetDisplay(value,false);
    }

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    [STAThread] static void Main(string[] args){
        if(args.Length==0&&StartUpdate())return;
        if(args.Length==2&&args[0]=="--updated")readyEvent=args[1];
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.Run(new Client());
    }

    public Client(){
        Text="SiGame  •  Kaban Games";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(850,540);
        ClientSize=new Size(1180,720);
        Controls.Add(surface);
        surface.Controls.Add(web);
        surface.Resize+=delegate{LayoutGame();};
        web.DefaultBackgroundColor=Color.FromArgb(24,57,47);
        Shown+=delegate{ConfigureDisplay();Open();};
        KeyPreview=true;
        KeyDown+=(s,e)=>{if(!web.ContainsFocus)e.Handled=Shortcut(e.KeyCode);};
    }
    bool Shortcut(Keys k){
        if(k==Keys.F11){SetDisplay((full?"window:":"full:")+resolution,true);return true;}
        if(k==Keys.F5){if(web.CoreWebView2!=null)web.Reload();return true;}
        return false;
    }
    static bool Trusted(string url){
        Uri u;
        return Uri.TryCreate(url,UriKind.Absolute,out u)&&u.GetLeftPart(UriPartial.Authority)==OriginUrl;
    }
    void External(string url){
        Uri u;
        if(Uri.TryCreate(url,UriKind.Absolute,out u)&&u.Scheme=="https"&&MessageBox.Show(this,"Открыть "+u.Host+" в браузере?","Kaban Games",MessageBoxButtons.YesNo)==DialogResult.Yes)
            Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});
    }
    async void Open(){
        try{
                var path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Kaban Games","SiGame","Profile");
                CoreWebView2Environment env=null;
                try{
                    env=await CoreWebView2Environment.CreateAsync(null,path);
                    await web.EnsureCoreWebView2Async(env);
                }catch(System.Runtime.InteropServices.COMException ex){
                    if(ex.HResult!=unchecked((int)0x8007139F))throw;
                    env=null;
                }
                if(env==null){
                    env=await CoreWebView2Environment.CreateAsync(null,path+"-Desktop");
                    await web.EnsureCoreWebView2Async(env);
                }
                var core=web.CoreWebView2;
                core.AddWebResourceRequestedFilter(OriginUrl+"/*",CoreWebView2WebResourceContext.All);
                EventHandler<CoreWebView2WebResourceRequestedEventArgs> serve=(sender,args)=>{
                    if(args.Request.Method!="GET")return;
                    string pathName=new Uri(args.Request.Uri).AbsolutePath;
                    if(args.ResourceContext==CoreWebView2WebResourceContext.Document &&
                       (pathName=="/"||pathName=="/local"||pathName=="/display"||pathName=="/sigame"||pathName=="/desktop-profile"||pathName=="/profile"||pathName.StartsWith("/account/")||pathName.StartsWith("/lobby/")||pathName.StartsWith("/game/")))
                        pathName="/index.html";
                    var bytes=Assembly.GetExecutingAssembly().GetManifestResourceStream("site"+pathName);
                    if(bytes==null)return;
                    string mime;
                    switch(Path.GetExtension(pathName)){
                        case ".html": mime="text/html; charset=utf-8";break;
                        case ".js": mime="text/javascript; charset=utf-8";break;
                        case ".css": mime="text/css; charset=utf-8";break;
                        default: mime="image/png";break;
                    }
                    args.Response=env.CreateWebResourceResponse(bytes,200,"OK","Content-Type: "+mime+"\r\nCache-Control: no-store");
                };
                core.WebResourceRequested+=serve;
                FormClosed+=delegate{quitting=true;if(audience!=null)audience.Close();};
                new System.Threading.Thread(Presence){IsBackground=true}.Start();
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.AreHostObjectsAllowed=false;
                core.NavigationStarting+=(s,e)=>{if(!Trusted(e.Uri)){e.Cancel=true;External(e.Uri);}};
                core.NewWindowRequested+=(s,e)=>{e.Handled=true;if(e.IsUserInitiated)External(e.Uri);};
                core.Settings.IsZoomControlEnabled=false;
                LayoutGame();
                core.ContainsFullScreenElementChanged+=delegate{ApplyDisplay(core.ContainsFullScreenElement||preferred);};
                core.WebMessageReceived+=(s,e)=>{
                    if(!Trusted(e.Source))return;
                    string msg;
                    try{msg=e.TryGetWebMessageAsString();}catch(ArgumentException){return;}
                    if(msg=="screen"){BeginInvoke(new Action(()=>ShowBoard(env,serve)));return;}
                    if(msg=="playing"){activity=e.Source.Contains("/local")?"Локальная игра":"Сетевая игра";return;}
                    if(msg=="menu"){activity="Главное меню";if(audience!=null&&!audience.IsDisposed)audience.Close();return;}
                    if(e.Source!=MenuUrl&&e.Source!=OriginUrl+"/desktop-menu.html")return;
                    if(msg!=null&&msg.StartsWith("discord:")){
                        string id=msg.Substring(8);
                        discordId=System.Text.RegularExpressions.Regex.IsMatch(id,"^[0-9]{17,20}$")?id:"";
                        return;
                    }
                    if(msg=="exit")BeginInvoke(new Action(Close));
                    else if(msg=="display")core.PostWebMessageAsString("display:"+DisplayValue());
                    else if(msg!=null)BeginInvoke(new Action(()=>SetDisplay(msg,true)));
                };
                web.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.F11||e.KeyCode==Keys.F5){e.Handled=true;BeginInvoke(new Action(()=>Shortcut(e.KeyCode)));}};
                core.NavigationCompleted+=async delegate{
                    if(readyEvent==null)return;
                    try{
                        for(int i=0;i<80&&!IsDisposed;i++){
                            if(await web.ExecuteScriptAsync("!!document.querySelector('#root > *')")=="true"){
                                using(var ev=System.Threading.EventWaitHandle.OpenExisting(readyEvent))ev.Set();
                                readyEvent=null;
                                return;
                            }
                            await System.Threading.Tasks.Task.Delay(250);
                        }
                        if(!IsDisposed)Close();
                    }catch(Exception e){Debug.WriteLine(e.Message);}
                };
                core.Navigate(MenuUrl);
                WatchUpdates();
                web.Focus();
        }catch(WebView2RuntimeNotFoundException){
            MessageBox.Show(this,"Установи Microsoft Edge WebView2 Runtime",Text);
            External("https://developer.microsoft.com/microsoft-edge/webview2/");
            Close();
        }catch(Exception ex){
            MessageBox.Show(this,ex.Message,Text);
            Close();
        }
    }
}






