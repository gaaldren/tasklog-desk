using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class Release {
    internal const int Limit = 32 * 1024 * 1024;
    internal string VersionText, Url, Digest;
    internal long Size;
    const string Api = "https://api.github.com/repos/" + Product.Repo;
    const string Site = "https://github.com/" + Product.Repo;
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer {MaxJsonLength=1048576};

    public class Repository { public Owner owner {get;set;} public string full_name {get;set;} }
    public class Owner { public long id {get;set;} }
    public class Info {
        public string tag_name {get;set;}
        public bool? draft {get;set;}
        public bool? prerelease {get;set;}
        public Asset[] assets {get;set;}
    }
    public class Asset {
        public string name {get;set;}
        public string browser_download_url {get;set;}
        public string digest {get;set;}
        public long size {get;set;}
        public string state {get;set;}
    }

    internal static Release Parse(Repository repo, Info r) {
        if(repo == null || repo.owner == null || repo.owner.id != Product.OwnerId || repo.full_name != Product.Repo)
            throw new InvalidDataException("Владелец или адрес репозитория изменился.");
        Version version;
        if(r == null || r.draft != false || r.prerelease != false ||
           !Regex.IsMatch(r.tag_name ?? "", @"\Av(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\z") ||
           !Version.TryParse(r.tag_name.Substring(1), out version))
            throw new InvalidDataException("Нет подходящего стабильного выпуска.");
        if(version <= new Version(Product.Current)) return null;
        string url = Site + "/releases/download/" + r.tag_name + "/" + Product.Asset;
        foreach(var a in r.assets ?? new Asset[0]) {
            if(a.name == Product.Asset && a.state == "uploaded" && a.browser_download_url == url &&
               a.size > 0 && a.size <= Limit && Regex.IsMatch(a.digest ?? "", @"\Asha256:[0-9a-f]{64}\z"))
                return new Release { VersionText=version.ToString(), Url=url, Digest=a.digest.Substring(7), Size=a.size };
        }
        throw new InvalidDataException("В выпуске пока нет проверяемой сборки для Windows x64.");
    }

    static async Task<byte[]> Get(string url, bool asset) {
        using(var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect=false, UseCookies=false })) {
            client.Timeout = TimeSpan.FromSeconds(asset ? 75 : 12);
            client.MaxResponseContentBufferSize = asset ? Limit : 1048576;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("JournalDesktop/"+Product.Current);
            using(var response = await client.GetAsync(url)) {
                if(response.StatusCode == HttpStatusCode.NotFound)
                    throw new InvalidDataException("Репозиторий или выпуск пока недоступен.");
                if(asset && response.StatusCode == HttpStatusCode.Found) {
                    var next = response.Headers.Location;
                    if(next == null || !next.IsAbsoluteUri || next.Scheme != "https" || !next.IsDefaultPort ||
                       next.UserInfo != "" || (next.Host != "release-assets.githubusercontent.com" && next.Host != "objects.githubusercontent.com"))
                        throw new InvalidDataException("Неизвестный адрес загрузки.");
                    return await client.GetByteArrayAsync(next);
                }
                response.EnsureSuccessStatusCode();
                return await response.Content.ReadAsByteArrayAsync();
            }
        }
    }

    internal static async Task<Release> Latest() {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        var repo = Json.Deserialize<Repository>(Encoding.UTF8.GetString(await Get(Api,false)));
        var info = Json.Deserialize<Info>(Encoding.UTF8.GetString(await Get(Api+"/releases/latest",false)));
        return Parse(repo,info);
    }

    internal async Task<byte[]> Download() {
        var bytes = await Get(Url,true);
        if(bytes.LongLength != Size || Package.Hash(bytes) != Digest)
            throw new InvalidDataException("Загрузка повреждена. Обновление отменено.");
        return bytes;
    }
}
