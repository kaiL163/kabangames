using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Windows.Forms;

class KabanUpdate {
    static Process Run(string args){
        return Process.Start(new ProcessStartInfo(Release.Target,args){UseShellExecute=false,WorkingDirectory=Release.Root});
    }
    static void Main(string[] args){
        if(args.Length!=1)return;
        var backup=Path.Combine(Release.Root,"SiGame.previous");
        bool swapped=false;
        try{
            try{using(var parent=Process.GetProcessById(int.Parse(args[0])))if(!parent.WaitForExit(30000))return;}
            catch(ArgumentException){}
            if(!Release.Ready())return;
            string name="KabanReady"+Guid.NewGuid().ToString("N");
            using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,name)){
                File.Replace(Release.Pending,Release.Target,backup);
                swapped=true;
                using(var child=Run("--updated "+name)){
                    while(!child.HasExited){
                        if(ready.WaitOne(250)){
                            swapped=false;
                            File.Delete(Release.Manifest);
                            File.Delete(backup);
                            return;
                        }
                    }
                    if(ready.WaitOne(0))return;
                }
                throw new IOException("Не удалось открыть новую версию");
            }
        }catch(Exception e){
            try{
                if(swapped)File.Replace(backup,Release.Target,null);
                if(File.Exists(Release.Manifest))File.Copy(Release.Manifest,Release.Failed,true);
                File.Delete(Release.Manifest);
                MessageBox.Show("Обновление отложено. "+e.Message,"SiGame");
                Run("--skip-update");
            }catch(Exception failure){MessageBox.Show(failure.Message,"SiGame");}
        }
    }
}
