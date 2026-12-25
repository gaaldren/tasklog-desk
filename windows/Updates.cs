using System;
using System.IO;
using System.Diagnostics;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

internal partial class JournalWindow {
    Release offer;
    bool checking;
    async Task<object> CheckUpdate() {
        if(checking) throw new IOException("Проверка уже идёт.");
        checking=true;
        try {
            offer=await Release.Latest();
            return new {version=offer==null ? null : offer.VersionText};
        } catch(InvalidDataException) {throw;}
          catch(Exception) {throw new IOException("Не удалось связаться с GitHub. Повторите проверку позже.");}
        finally {checking=false;}
    }

    async Task StartUpdate(string version) {
        if(checking || offer==null || version!=offer.VersionText)
            throw new IOException("Сначала проверьте наличие обновлений.");
        if(!Application.ExecutablePath.Equals(Path.Combine(Root,"Журнал.exe"),StringComparison.OrdinalIgnoreCase))
            throw new IOException("Для обновления верните программе имя Журнал.exe.");
        if(MessageBox.Show(this,"Загрузить версию "+version+" из "+Product.Repo+" на GitHub и перезапустить приложение?\n\nЖурнал и резервная копия останутся на месте.",
            Product.Name,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
        byte[] zip;
        try {zip=await offer.Download();}
        catch(InvalidDataException) {throw;}
        catch(Exception) {throw new IOException("Не удалось скачать обновление. Повторите попытку позже.");}
        await Task.Run(()=>Package.Read(zip));
        string stage=Package.Stage(Root,Guid.NewGuid());
        Directory.CreateDirectory(stage);
        try {
            string tool=Path.Combine(stage,"Apply.exe");
            using(var file=new FileStream(Path.Combine(stage,"package.zip"),FileMode.CreateNew,FileAccess.Write))
                file.Write(zip,0,zip.Length);
            using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("Installer"))
            using(var file=new FileStream(tool,FileMode.CreateNew,FileAccess.Write))
                input.CopyTo(file);
            string args=Process.GetCurrentProcess().Id+" "+version+" "+offer.Digest;
            Process.Start(new ProcessStartInfo(tool,args){WorkingDirectory=stage,UseShellExecute=false});
        } catch {Package.Cleanup(stage);throw;}
        BeginInvoke(new Action(Close));
    }

    static async Task FinishUpdate(string[] args) {
        Guid id;
        if(args.Length!=3 || args[1]!="--updated" || !Guid.TryParseExact(args[2],"N",out id)) return;
        for(int i=0;i<10;i++) {
            await Task.Delay(350);
            try {
                var stage=Package.Stage(Root,id);
                if(!Directory.Exists(stage)) break;
                Package.Cleanup(stage);
            } catch(IOException) {break;} catch(UnauthorizedAccessException) {break;}
        }
    }
}
