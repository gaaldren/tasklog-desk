using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;

internal static class Installer {
    [STAThread] static void Main(string[] args) {
        string restart=null;
        try {
            if(args.Length!=3) return;
            var stage=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
            string root=stage.Parent.FullName, exe=Path.Combine(root,"Журнал.exe");
            Guid id;
            if(!stage.Name.StartsWith(".journal-update-") ||
               !Guid.TryParseExact(stage.Name.Substring(".journal-update-".Length),"N",out id) ||
               Package.Stage(root,id)!=stage.FullName.TrimEnd('\\')) return;
            var version=Version.Parse(args[1]);
            if(version<=new Version(Product.Current)) return;
            try {
                using(var app=Process.GetProcessById(int.Parse(args[0]))) {
                    if(!app.WaitForExit(20000)) throw new IOException("Закройте журнал и повторите обновление.");
                }
            } catch(ArgumentException) { /* Already closed. */ }
            var zip=File.ReadAllBytes(Path.Combine(stage.FullName,"package.zip"));
            if(Package.Hash(zip)!=args[2]) throw new InvalidDataException("Содержимое архива изменилось.");
            using(var guard=new FileStream(Path.Combine(stage.FullName,"package.zip"),FileMode.Open,FileAccess.Read,FileShare.None)) {
                if(FileVersionInfo.GetVersionInfo(exe).ProductVersion!=Product.Current)
                    throw new IOException("Версия уже изменилась. Проверьте обновления заново.");
                var payload=Package.Read(zip);
                restart=exe;
                try {Package.Install(root,stage.FullName,payload,args[1]);}
                catch(Package.RollbackFailed) {restart=null;throw;}
                restart=null;
            }
            Restart(exe);
        } catch(Exception e) {
            MessageBox.Show("Не удалось завершить обновление.\n"+e.Message,Product.Name,MessageBoxButtons.OK,MessageBoxIcon.Warning);
            if(restart!=null && File.Exists(restart)) {
                try {Restart(restart);} catch(Exception) { /* Leave files for manual recovery. */ }
            }
        }
    }
    static void Restart(string exe) {
        string folder=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory).Name;
        Process.Start(new ProcessStartInfo(exe,"--updated "+folder.Substring(".journal-update-".Length)){
            WorkingDirectory=Path.GetDirectoryName(exe),UseShellExecute=false
        });
    }
}
