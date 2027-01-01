using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

partial class Client {
    Form audience;
    async void ShowBoard(CoreWebView2Environment env, EventHandler<CoreWebView2WebResourceRequestedEventArgs> serve){
        if(audience!=null&&!audience.IsDisposed){audience.Activate();return;}
        var display=new Form{Text="Kaban SiGame · Табло",StartPosition=FormStartPosition.Manual,BackColor=System.Drawing.Color.Black};
        audience=display;
        var target=Screen.FromControl(this);
        foreach(var monitor in Screen.AllScreens) if(monitor.DeviceName!=target.DeviceName){
            target=monitor;display.FormBorderStyle=FormBorderStyle.None;break;
        }
        display.Bounds=display.FormBorderStyle==FormBorderStyle.None?target.Bounds:target.WorkingArea;
        var view=new WebView2{Dock=DockStyle.Fill};
        display.Controls.Add(view);
        display.KeyPreview=true;
        display.KeyDown+=(s,k)=>{if(k.KeyCode==Keys.Escape)display.Close();};
        display.Show();
        try{
            await view.EnsureCoreWebView2Async(env);
            if(display.IsDisposed)return;
            var browser=view.CoreWebView2;
            browser.AddWebResourceRequestedFilter(OriginUrl+"/*",CoreWebView2WebResourceContext.All);
            browser.WebResourceRequested+=serve;
            browser.NavigationStarting+=(s,e)=>{if(e.Uri!=OriginUrl+"/display")e.Cancel=true;};
            view.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape)display.Close();};
            browser.Navigate(OriginUrl+"/display");
        }catch(Exception ex){Debug.WriteLine(ex.Message);display.Close();}
    }

    volatile string activity="Главное меню";
    volatile string discordId="";
    volatile bool quitting;
    static void Frame(Stream pipe,int opcode,byte[] data){
        var w=new BinaryWriter(pipe);
        w.Write(opcode);w.Write(data.Length);w.Write(data);w.Flush();
    }
    void Presence(){
        int pid=Process.GetCurrentProcess().Id;
        while(!quitting){
            string id=discordId;
            if(id==""){Thread.Sleep(800);continue;}
            for(int i=0;i<10&&!quitting&&discordId==id;i++){
                try{
                    using(var pipe=new NamedPipeClientStream(".","discord-ipc-"+i,PipeDirection.InOut,PipeOptions.Asynchronous,System.Security.Principal.TokenImpersonationLevel.Identification)){
                        pipe.Connect(120);
                        Frame(pipe,0,Encoding.UTF8.GetBytes("{\"v\":1,\"client_id\":\""+id+"\"}"));
                        var reader=new BinaryReader(pipe);
                        string sent=null;
                        while(!quitting&&discordId==id&&pipe.IsConnected){
                            var wait=System.Threading.Tasks.Task.Run(()=>reader.ReadInt32());
                            while(!wait.Wait(500)){
                                if(quitting||discordId!=id)break;
                                if(sent!=null&&sent!=activity){
                                    sent=activity;
                                    Frame(pipe,1,Encoding.UTF8.GetBytes("{\"cmd\":\"SET_ACTIVITY\",\"args\":{\"pid\":"+pid+",\"activity\":{\"details\":\""+sent+"\",\"state\":\"Kaban Games\",\"assets\":{\"large_image\":\"https://games.kaban4ik.xyz/images/kaban-discord.png\",\"large_text\":\"Kaban SiGame\"}}},\"nonce\":\""+Guid.NewGuid()+"\"}"));
                                }
                            }
                            if(quitting||discordId!=id)break;
                            int op=wait.Result,n=reader.ReadInt32();
                            if(n<0||n>65536||op==2)break;
                            var bytes=reader.ReadBytes(n);
                            if(op==3)Frame(pipe,4,bytes);
                            if(op==1&&Encoding.UTF8.GetString(bytes).Contains("\"READY\""))sent="";
                        }
                    }
                    break;
                }catch(Exception ex){Debug.WriteLine(ex.Message);}
            }
            for(int n=0;n<16&&!quitting&&discordId==id;n++)Thread.Sleep(500);
        }
    }
}
