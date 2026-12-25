using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Security.Cryptography;
using System.Collections.Generic;

internal sealed class JournalStore {
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    readonly string file;
    readonly string backup;

    public JournalStore(string folder) {
        file = Path.Combine(folder,"Работы.json");
        backup = Path.Combine(folder,"Работы.backup.json");
    }

    public bool IsReserved(string path) {
        return path.Equals(file,StringComparison.OrdinalIgnoreCase) || path.Equals(backup,StringComparison.OrdinalIgnoreCase);
    }

    public void Export(string dest,string data) {
        if(IsReserved(dest)) throw new IOException("Выберите отдельный файл.");
        WriteFile(dest,Utf8.GetBytes(data),null);
    }
    static string Hash(byte[] bytes){
        using(var sha=SHA256.Create())return Convert.ToBase64String(sha.ComputeHash(bytes));
    }
    static void WriteFile(string path,byte[] bytes,string previous){
        string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                output.Write(bytes,0,bytes.Length);
                output.Flush(true);
            }
            if(File.Exists(path))File.Replace(temp,path,previous);
            else File.Move(temp,path);
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    // A previous version is created only after the new file is fully written.
    internal object Access(string op,Dictionary<string,object> req){
        string name=@"Local\WorkJournal-"+Hash(Utf8.GetBytes(file.ToUpperInvariant())).Replace('/','_');
        using(var guard=new Mutex(false,name)){
            try{if(!guard.WaitOne(3000))throw new IOException("Журнал занят. Повторите сохранение.");}
            catch(AbandonedMutexException){}
            try{
                if(op=="backup"){
                    if(!File.Exists(backup))throw new IOException("Копия появится после первого изменения.");
                    return new {data=File.ReadAllText(backup,Utf8)};
                }
                if(op=="load"&&!File.Exists(file)&&!File.Exists(backup))
                    WriteFile(file,Utf8.GetBytes("{\"format\":1,\"entries\":[],\"reports\":[],\"hourly\":0}"),null);
                var bytes=File.Exists(file)?File.ReadAllBytes(file):null;
                string stamp=bytes==null?"missing":Hash(bytes);
                if(op=="load"){
                    string data=null;
                    try{if(bytes!=null)data=Utf8.GetString(bytes).TrimStart('\uFEFF');}catch(DecoderFallbackException){}
                    return new {data,stamp,path=file,hasBackup=File.Exists(backup)};
                }
                if(stamp!=(string)req["stamp"])throw new IOException("Файл изменился в другом окне. Скопируйте несохранённый текст и откройте журнал заново.");
                var next=Utf8.GetBytes((string)req["data"]);
                if(stamp!=Hash(next))WriteFile(file,next,op=="recover"?null:backup);
                return new {stamp=Hash(next)};
            }finally{guard.ReleaseMutex();}
        }
    }
}
