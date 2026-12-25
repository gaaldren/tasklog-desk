using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

// Shared by the running app and the small installer embedded at build time.
internal static class Package {
    internal sealed class RollbackFailed : IOException {
        internal RollbackFailed(string stage) : base("Не удалось полностью отменить замену. Копии файлов программы остались в "+stage) {}
    }
    const string Exe = "Журнал.exe";
    static readonly string[] Required = {
        Exe, Exe+".config", "lib/LICENSE.txt", "lib/NOTICE.txt",
        "lib/Microsoft.Web.WebView2.Core.dll", "lib/Microsoft.Web.WebView2.WinForms.dll",
        "lib/WebView2Loader.dll", "lib/ui/index.html", "lib/ui/app.js"
    };

    internal static string Hash(byte[] bytes) {
        using(var sha=SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
    }

    static void CheckPath(string path) {
        try {
            if((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("Ссылки в папке приложения не поддерживаются.");
        } catch(FileNotFoundException) {} catch(DirectoryNotFoundException) {}
    }

    static string Destination(string root,string name) {
        CheckPath(root);
        string path=root;
        foreach(string part in name.Split('/')) {
            path=Path.Combine(path,part);
            CheckPath(path);
        }
        return path;
    }

    internal static Dictionary<string,byte[]> Read(byte[] zip) {
        var files=new Dictionary<string,byte[]>(StringComparer.OrdinalIgnoreCase);
        using(var archive=new ZipArchive(new MemoryStream(zip),ZipArchiveMode.Read)) {
            long left=64*1024*1024;
            if(archive.Entries.Count>512) throw new InvalidDataException("Слишком много файлов.");
            foreach(var entry in archive.Entries) {
                var name=entry.FullName;
                if((Array.IndexOf(Required,name)<0 && !Regex.IsMatch(name,@"\Alib/ui/(?:[a-zA-Z0-9_-]+/){0,5}[a-zA-Z0-9_-]+\.(?:js|html|css|svg)\z")) ||
                    files.ContainsKey(name) || entry.Length<=0 || entry.Length>left)
                    throw new InvalidDataException("Неверный состав обновления.");
                left-=entry.Length;
                byte[] data=new byte[(int)entry.Length];
                using(var input=entry.Open()) {
                    int pos=0;
                    while(pos<data.Length) {
                        int n=input.Read(data,pos,data.Length-pos);
                        if(n==0) throw new InvalidDataException("Файл неполный.");
                        pos+=n;
                    }
                    if(input.ReadByte()!=-1) throw new InvalidDataException("Неверный размер файла.");
                }
                files.Add(name,data);
            }
        }
        foreach(string name in Required) if(!files.ContainsKey(name)) throw new InvalidDataException("Не хватает файла "+name);
        return files;
    }

    internal static string Stage(string root,Guid id) {
        string path=Path.Combine(root,".journal-update-"+id.ToString("N"));
        CheckPath(path);
        return path;
    }

    internal static void Cleanup(string stage) {
        try {
            CheckPath(stage);
            foreach(string name in new[]{"package.zip","Apply.exe"}) File.Delete(Path.Combine(stage,name));
            Directory.Delete(stage,false);
        } catch(IOException) {} catch(UnauthorizedAccessException) {}
    }

    // Write all temporary files first. Change the executable last.
    internal static void Install(string root,string stage,Dictionary<string,byte[]> files,string expected) {
        var names=new List<string>(files.Keys);
        names.Remove(Exe);
        names.Add(Exe);
        var undo=new Stack<Action>();
        var temps=new List<string>();
        bool retain=false;
        try {
            for(int i=0;i<names.Count;i++) {
                string dest=Destination(root,names[i]);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                string temp=Path.Combine(stage,i+".new");
                using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                    temps.Add(temp);
                    var bytes=files[names[i]];
                    stream.Write(bytes,0,bytes.Length);
                }
                if(names[i]==Exe && FileVersionInfo.GetVersionInfo(temp).ProductVersion!=expected)
                    throw new InvalidDataException("Версия программы не совпадает с выпуском.");
            }
            for(int i=0;i<names.Count;i++) {
                string dest=Destination(root,names[i]), old=Path.Combine(stage,i+".old");
                if(File.Exists(dest)) {
                    File.Replace(temps[i],dest,old);
                    undo.Push(()=>File.Replace(old,dest,null));
                    temps.Add(old);
                } else {
                    File.Move(temps[i],dest);
                    undo.Push(()=>File.Delete(dest));
                }
            }
        } catch {
            while(undo.Count>0) {
                try {undo.Pop()();} catch {retain=true;}
            }
            if(retain) throw new RollbackFailed(stage);
            throw;
        } finally {
            if(!retain) foreach(var file in temps) {
                try {File.Delete(file);} catch(IOException) {} catch(UnauthorizedAccessException) {}
            }
        }
    }
}
