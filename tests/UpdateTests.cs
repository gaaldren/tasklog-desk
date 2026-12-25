using System;
using System.IO;
using System.IO.Compression;
using System.Collections.Generic;
using System.Web.Script.Serialization;

internal static class UpdateTests {
    static void Check(bool ok) { if(!ok) throw new Exception("Test failed"); }
    static void Reject(Action action) {
        try {action();} catch(InvalidDataException) {return;}
        throw new Exception("Unexpected acceptance");
    }
    static void Metadata() {
        var json=new JavaScriptSerializer();
        var repo=json.Deserialize<Release.Repository>(json.Serialize(new {owner=new {id=Product.OwnerId},full_name=Product.Repo}));
        var asset=new Release.Asset {name=Product.Asset, state="uploaded", size=1000, digest="sha256:"+new string('a',64),
            browser_download_url="https://github.com/"+Product.Repo+"/releases/download/v65000.0.0/"+Product.Asset};
        var info=new Release.Info {draft=false,prerelease=false,tag_name="v65000.0.0",assets=new[]{asset}};
        Check(Release.Parse(repo,json.Deserialize<Release.Info>(json.Serialize(info))).VersionText=="65000.0.0");
        info.tag_name="v"+Product.Current;
        Check(Release.Parse(repo,info)==null);
        info.tag_name="v0.0.0";
        Check(Release.Parse(repo,info)==null);
        info.tag_name="v65000.0.0";
        info.draft=true; Reject(()=>Release.Parse(repo,info)); info.draft=false;
        info.prerelease=true; Reject(()=>Release.Parse(repo,info)); info.prerelease=false;
        repo.owner.id++; Reject(()=>Release.Parse(repo,info)); repo.owner.id--;
        asset.browser_download_url+="?other"; Reject(()=>Release.Parse(repo,info));
        asset.browser_download_url=asset.browser_download_url.Split('?')[0];
        asset.digest=null; Reject(()=>Release.Parse(repo,info));
    }
    static byte[] WithFile(byte[] zip,string path) {
        using(var m=new MemoryStream()) {
            m.Write(zip,0,zip.Length);
            m.Position=0;
            using(var z=new ZipArchive(m,ZipArchiveMode.Update))
            using(var s=z.CreateEntry(path).Open()) s.WriteByte(42);
            return m.ToArray();
        }
    }
    static void Main(string[] args) {
        Metadata();
        byte[] zip=File.ReadAllBytes(args[0]);
        var payload=Package.Read(zip);
        foreach(var name in new[]{"Работы.json","lib/ui/../../Работы.json","lib/ui/app.js","lib/ui/a.exe","lib/ui/a.js:stream"})
            Reject(()=>Package.Read(WithFile(zip,name)));
        string root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"test-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        string stage=Package.Stage(root,Guid.NewGuid());
        Directory.CreateDirectory(stage);
        try {
            string book=Path.Combine(root,"Работы.json"), back=Path.Combine(root,"Работы.backup.json");
            string exe=Path.Combine(root,"Журнал.exe"), config=exe+".config";
            File.WriteAllText(book,"sample"); File.WriteAllText(back,"old");
            File.WriteAllText(exe,"locked"); File.WriteAllText(config,"previous");
            Reject(()=>Package.Install(root,stage,payload,"0.0.0"));
            using(var s=File.Open(exe,FileMode.Open,FileAccess.Read,FileShare.None)) {
                bool failed=false;
                try {Package.Install(root,stage,payload,Product.Current);} catch(IOException) {failed=true;}
                Check(failed && File.ReadAllText(config)=="previous" && !File.Exists(Path.Combine(root,"lib/ui/index.html")));
            }
            Package.Install(root,stage,payload,Product.Current);
            Check(Package.Hash(File.ReadAllBytes(exe))==Package.Hash(payload["Журнал.exe"]));
            Check(File.ReadAllText(book)=="sample" && File.ReadAllText(back)=="old");
            Check(Directory.GetFiles(stage).Length==0);
            Console.WriteLine("Passed: release selection, archive boundaries, version, rollback, installation and data preservation.");
        } finally {Directory.Delete(root,true);}
    }
}
