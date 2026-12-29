// Chrome starts this for one message, {"url":"https://kick.com/…"}, and it opens the address in KickFlex.
// Messages are UTF-8 JSON behind a 4-byte length, both ways.
// Started by hand it tells Chrome and Edge where it is; `--register` does that without a window.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

static class Host {
#if TEST
    const string Scheme = "kickflex-test";
#else
    const string Scheme = "kickflex";
#endif
    const string Name = "com.kickflex.link";
    // The extension's id; it follows from "key" in manifest.json.
    const string Origin = "chrome-extension://ggdmpbfeifmdlgokajfgbjfbiaocdhog/";
    const int MaxLength = 4096;
    // No quotes, spaces or backslashes: the address becomes a command line argument.
    static readonly Regex Message = new Regex(
        @"^\{""url"":""(https?://(?:www\.|m\.|player\.)?kick\.com/[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]{1,1900})""\}$", RegexOptions.CultureInvariant);

    [STAThread]
    static int Main(string[] args) {
        // Chrome names the extension that calls.
        if (args.Length > 0 && args[0] == Origin) return Answer();
        if (args.Length > 0 && args[0] == "--register") { Register(); return 0; }
        return Setup();
    }

    static int Setup() {
        bool turkish = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "tr";
        string folder = Path.Combine(Application.StartupPath, "uzanti");
        if (!File.Exists(Path.Combine(folder, "manifest.json")))
            return Say(turkish ? "Önce zip'i bir klasöre çıkar, sonra Kur.exe'yi o klasörden çalıştır."
                : "Extract the zip to a folder first, then run Kur.exe from that folder.", MessageBoxIcon.Warning);
        try {
            Register();
        } catch (Exception e) {
            return Say((turkish ? "Kurulamadı: " : "Setup failed: ") + e.Message, MessageBoxIcon.Error);
        }
        string steps = turkish
            ? "Hazır. Şimdi uzantıyı tarayıcına ekle:\n\n1. Chrome'da chrome://extensions, Edge'de edge://extensions adresini aç.\n2. Geliştirici modu'nu aç.\n"
                + "3. \"Paketlenmemiş öğe yükle\"ye bas ve şu klasörü seç:\n" + folder + "\n\nBu klasörü sonra silme veya taşıma."
            : "Ready. Now add the extension to your browser:\n\n1. Open chrome://extensions in Chrome or edge://extensions in Edge.\n2. Turn on Developer mode.\n"
                + "3. Press \"Load unpacked\" and choose this folder:\n" + folder + "\n\nDon't delete or move this folder afterwards.";
        if (!Installed())
            steps += turkish ? "\n\nKickFlex bu bilgisayarda bulunamadı. Önce onu kurup bir kez aç:\nhttps://ademiru.github.io/kickflex/"
                : "\n\nKickFlex was not found on this computer. Install it and open it once first:\nhttps://ademiru.github.io/kickflex/";
        Say(steps, MessageBoxIcon.Information);
        return 0;
    }

    static int Say(string text, MessageBoxIcon icon) {
        MessageBox.Show(text, "KickFlex", MessageBoxButtons.OK, icon);
        return 1;
    }

    static void Register() {
        string entry = Path.Combine(Application.StartupPath, Name + ".json");
        File.WriteAllText(entry, "{\n  \"name\": \"" + Name + "\",\n  \"description\": \"Opens Kick links in KickFlex\",\n  \"path\": \""
            + Application.ExecutablePath.Replace("\\", "\\\\") + "\",\n  \"type\": \"stdio\",\n  \"allowed_origins\": [\"" + Origin + "\"]\n}\n");
        foreach (string browser in new[] { @"Google\Chrome", @"Microsoft\Edge" })
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\" + browser + @"\NativeMessagingHosts\" + Name))
                key.SetValue("", entry);
    }

    static int Answer() {
        string address = Read(Console.OpenStandardInput());
        bool ok = address != null && Installed() && Open(address);
        byte[] reply = Encoding.UTF8.GetBytes(ok ? "{\"ok\":true}" : "{\"ok\":false}");
        using (Stream output = Console.OpenStandardOutput()) {
            output.Write(BitConverter.GetBytes(reply.Length), 0, 4);
            output.Write(reply, 0, reply.Length);
        }
        return ok ? 0 : 1;
    }

    static string Read(Stream input) {
        byte[] head = Fill(input, 4);
        int length = head == null ? 0 : BitConverter.ToInt32(head, 0);
        byte[] body = length > 0 && length <= MaxLength ? Fill(input, length) : null;
        Match match = body == null ? Match.Empty : Message.Match(Encoding.UTF8.GetString(body));
        return match.Success ? match.Groups[1].Value : null;
    }

    static byte[] Fill(Stream input, int length) {
        byte[] bytes = new byte[length];
        for (int at = 0, read; at < length; at += read)
            if ((read = input.Read(bytes, at, length - at)) == 0) return null;
        return bytes;
    }

    // Without this Windows would offer to search the store for an app.
    static bool Installed() {
        using (RegistryKey key = Registry.ClassesRoot.OpenSubKey(Scheme + @"\shell\open\command")) {
            string command = key == null ? null : key.GetValue("") as string;
            string[] parts = command == null ? new string[0] : command.Split('"');
            return parts.Length > 1 && File.Exists(parts[1]);
        }
    }

    static bool Open(string address) {
        try {
            using (Process.Start(new ProcessStartInfo(Scheme + ":" + address) { UseShellExecute = true })) return true;
        } catch (Exception) {
            return false;
        }
    }
}
