using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal partial class JournalWindow : Form {
    const string Home = "https://journal.invalid/index.html";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Lib = Path.Combine(Root, "lib");
    readonly JournalStore store = new JournalStore(Root);
    readonly JavaScriptSerializer json = new JavaScriptSerializer {MaxJsonLength = 64000000};
    readonly WebView2 web = new WebView2 {Dock = DockStyle.Fill};
    bool busy;

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int attr,ref int value,int size);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] static void Main(){
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new JournalWindow());
    }
    public JournalWindow(){
        Text=Product.Name;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(400,460);
        Rectangle area=Screen.FromPoint(Cursor.Position).WorkingArea;
        using(var g=CreateGraphics()){
            var scale=g.DpiX/96f;
            Size=new Size(Math.Min((int)(1110*scale),(int)(area.Width*.94)),Math.Min((int)(920*scale),(int)(area.Height*.93)));
        }
        BackColor=Color.FromArgb(247,247,250);
        Controls.Add(web);
        Shown+=Initialize;
        FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
    }
    protected override void OnHandleCreated(EventArgs e){
        base.OnHandleCreated(e);
        int color=ColorTranslator.ToWin32(Color.FromArgb(244,244,250));
        try { DwmSetWindowAttribute(Handle,35,ref color,4); }catch(DllNotFoundException){}
    }
    async void Initialize(object sender,EventArgs args){
        try {
            await FinishUpdate(Environment.GetCommandLineArgs());
            CoreWebView2Environment.SetLoaderDllFolderPath(Lib);
            // Existing portable installations can keep their local draft storage.
            string setting=Path.Combine(Lib,"profile.local"), profileName="WorkJournal";
            if(File.Exists(setting)){
                string local=File.ReadAllText(setting).Trim();
                if(System.Text.RegularExpressions.Regex.IsMatch(local,@"\A[A-Za-z0-9_-]{1,60}TimeJournal\z"))
                    profileName=local;
            }
            string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),profileName,"WebView");
            var env=await CoreWebView2Environment.CreateAsync(null,profile);
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("journal.invalid",Path.Combine(Lib,"ui"),CoreWebView2HostResourceAccessKind.Deny);
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=Home;};
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri url;
                if(e.IsUserInitiated && Uri.TryCreate(e.Uri,UriKind.Absolute,out url) &&
                   (url.Scheme=="http"||url.Scheme=="https") && url.UserInfo==""){
                    try{Process.Start(new ProcessStartInfo(url.AbsoluteUri){UseShellExecute=true});}
                    catch(Exception err){MessageBox.Show(err.Message,Text);}
                }
            };
            core.WebMessageReceived+=Receive;
            core.Navigate(Home);
        }catch(Exception err){
            if(!IsDisposed){MessageBox.Show("Не удалось открыть журнал. Проверьте WebView2 и папку lib.\n"+err.Message,Text); Close();}
        }
    }
    async Task<bool> Export(bool pdf,Dictionary<string,object> req){
        using(var dlg=new SaveFileDialog()){
            dlg.DefaultExt=pdf?"pdf":"json";
            dlg.Filter=pdf?"Документ PDF|*.pdf":"Журнал JSON|*.json";
            dlg.FileName=pdf?"Отчёт о работах "+(string)req["period"]+".pdf":"Журнал-"+DateTime.Now.ToString("yyyy-MM-dd")+".json";
            if(dlg.ShowDialog(this)!=DialogResult.OK)return false;
            string dest=Path.GetFullPath(dlg.FileName);
            if(store.IsReserved(dest)||
               !Path.GetExtension(dest).Equals("."+dlg.DefaultExt,StringComparison.OrdinalIgnoreCase))
                throw new IOException("Выберите отдельный файл с расширением ."+dlg.DefaultExt);
            if(!pdf){store.Export(dest,(string)req["data"]);return true;}
            return await PrintReport(dest);
        }
    }
    internal async Task<bool> PrintReport(string dest){
        var core=web.CoreWebView2;
        var settings=core.Environment.CreatePrintSettings();
        settings.ShouldPrintHeaderAndFooter=false;
        settings.ShouldPrintBackgrounds=true;
        settings.PageWidth=210/25.4;settings.PageHeight=297/25.4;
        string temp=dest+"."+Guid.NewGuid().ToString("N")+".pdf";
        try{
            if(!await core.PrintToPdfAsync(temp,settings))throw new IOException("Не удалось сформировать PDF.");
            if(File.Exists(dest))File.Replace(temp,dest,null);else File.Move(temp,dest);
            return true;
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e){
        if(e.Source!=Home)return;
        int id=0;object reply;
        try{
            var req=json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson);
            id=Convert.ToInt32(req["id"]);
            string op=(string)req["op"];object result;
            if(busy)throw new IOException("Дождитесь окончания операции.");
            if(op=="about")result=new {name=Product.Name, version=Product.Current, repo=Product.Repo};
            else if(op=="checkUpdate")result=await CheckUpdate();
            else if(op=="installUpdate"){
                busy=true;
                try{await Task.Yield();await StartUpdate((string)req["version"]);result=true;}finally{busy=false;}
            }else if(op=="pdf"||op=="export"){
                busy=true;
                try{await Task.Yield();result=await Export(op=="pdf",req);}finally{busy=false;}
            }else if(op=="load"||op=="save"||op=="backup"||op=="recover")result=store.Access(op,req);
            else throw new InvalidOperationException("Неизвестная операция.");
            reply=new {id,result};
        }catch(Exception ex){reply=new {id,error=ex.Message};}
        if(!web.IsDisposed && web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsJson(json.Serialize(reply));
    }
}
