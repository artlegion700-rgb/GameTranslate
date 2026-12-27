using System;
using System.Drawing;
using System.IO;
using System.Diagnostics;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;

internal static class Setup {
    const string Name = "GameTranslate";
    const string Title = "GameTranslate  ·  Установка для Chrome";
    const string Marker = "GameTranslate Windows setup v1";
    static readonly string[] Files = {
        "cache.html","cache.js","game.js","icon128.png","icon16.png","icon32.png","icon48.png",
        "manifest.json","popup.html","popup.js","shared.js","style.css","web.js","worker.js"
    };
    static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
    static string Target(string root) { return Path.Combine(root, "Extension"); }
    static void CheckDirectory(string path) {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Выберите обычную папку без перенаправления.");
    }
    static void Extract(string dest) {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("extension.zip"))
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Read)) {
            if (zip.Entries.Count != Files.Length) throw new InvalidDataException();
            foreach (string name in Files) {
                var item = zip.GetEntry(name);
                if (item == null || item.Length == 0) throw new InvalidDataException(name);
                var path = Path.Combine(dest, name);
                using (var input = item.Open())
                using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write))
                    input.CopyTo(output);
                if (new FileInfo(path).Length != item.Length) throw new InvalidDataException(name);
            }
        }
    }
    static void Install(string root) {
        Directory.CreateDirectory(root);
        CheckDirectory(root);
        string dest = Target(root), marker = Path.Combine(root, "setup.id");
        bool update = Directory.Exists(dest);
        if (File.Exists(marker) && ((File.GetAttributes(marker) & FileAttributes.ReparsePoint) != 0 ||
            new FileInfo(marker).Length > 100 || File.ReadAllText(marker) != Marker))
            throw new IOException("В папке уже есть файлы другой программы.");
        if (update) {
            CheckDirectory(dest);
            if (!File.Exists(marker)) throw new IOException("Папка уже занята. Установщик не заменяет чужие файлы.");
            foreach (string file in Directory.GetFileSystemEntries(dest))
                if (!Files.Contains(Path.GetFileName(file)) ||
                    (File.GetAttributes(file) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                    throw new IOException("В папке расширения есть посторонние файлы. Установка остановлена.");
        }
        string temp = Path.Combine(root, "new-" + Guid.NewGuid().ToString("N"));
        string backup = Path.Combine(root, "previous-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            Extract(temp);
            if (!File.Exists(marker))
                using (var writer = new StreamWriter(new FileStream(marker, FileMode.CreateNew, FileAccess.Write)))
                    writer.Write(Marker);
            if (update) Directory.Move(dest, backup);
            try { Directory.Move(temp, dest); }
            catch {
                if (update && !Directory.Exists(dest)) Directory.Move(backup, dest);
                throw;
            }
        } finally {
            if (Directory.Exists(temp)) {
                foreach (string file in Files) File.Delete(Path.Combine(temp, file));
                Directory.Delete(temp);
            }
        }
    }
    static void Test() {
        string root = Path.Combine(Path.GetTempPath(), "gt-test-" + Guid.NewGuid().ToString("N"));
        try {
            Install(root);
            Install(root);
            var ext = Target(root);
            if (Directory.GetFiles(ext).Length != Files.Length) throw new Exception("File count");
            foreach (var name in Files)
                if (!File.ReadAllBytes(Path.Combine(ext, name)).SequenceEqual(File.ReadAllBytes(Path.Combine("GameTranslate", name))))
                    throw new Exception(name);
            var extra = Path.Combine(ext, "keep.txt");
            File.WriteAllText(extra,"keep");
            bool stopped = false;
            try { Install(root); } catch (IOException) { stopped = true; }
            if (!stopped || File.ReadAllText(extra) != "keep") throw new Exception("Unsafe update");
        } finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }
    static void OpenChrome() {
        foreach (var dir in new [] {Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.LocalApplicationData}) {
            string baseDir = Environment.GetFolderPath(dir);
            if (String.IsNullOrEmpty(baseDir)) continue;
            var exe = Path.Combine(baseDir, @"Google\Chrome\Application\chrome.exe");
            if (!File.Exists(exe)) continue;
            try { Process.Start(exe, "chrome://extensions/"); return; } catch { }
        }
        MessageBox.Show("Откройте Chrome и введите в адресную строку chrome://extensions/", Title);
    }
    static Button ActionButton(string text, int x, int w, bool main, EventHandler click) {
        var b = new Button {Text=text, Location=new Point(x, 338), Size=new Size(w, 45),
            FlatStyle=FlatStyle.Flat, BackColor=main ? Color.FromArgb(9,102,78) : Color.White,
            ForeColor=main ? Color.White : Color.FromArgb(9,102,78), Cursor=Cursors.Hand};
        b.FlatAppearance.BorderColor = Color.FromArgb(9,102,78);
        b.Click += click;
        return b;
    }
    [STAThread]
    static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--self-test") {
            try { Test(); return 0; } catch (Exception e) { Console.Error.WriteLine(e); return 1; }
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (String.IsNullOrEmpty(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData))) {
            MessageBox.Show("Не удалось определить локальную папку пользователя.", Title);
            return 1;
        }
        bool update = Directory.Exists(Target(Root));
        using (var f = new Form {Text=Title, ClientSize=new Size(650,410), BackColor=Color.White,
            FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, StartPosition=FormStartPosition.CenterScreen,
            Font=new Font("Segoe UI", 10), ForeColor=Color.FromArgb(23,46,41)}) {
            f.AutoScaleDimensions = new SizeF(96,96);
            f.AutoScaleMode = AutoScaleMode.Dpi;
            var heading = new Label {Text="GameTranslate   /   " + Assembly.GetExecutingAssembly().GetName().Version.ToString(3),
                Font=new Font("Segoe UI",19,FontStyle.Bold), ForeColor=Color.FromArgb(9,102,78), Bounds=new Rectangle(28,22,596,48)};
            var note = new Label {Bounds=new Rectangle(30,83,590,154), Text=update ?
                "Установщик заменит файлы расширения. Предыдущая копия останется в папке GameTranslate. Сохраните игру перед обновлением.\r\n\r\nПосле обновления нажмите значок перезагрузки на карточке расширения в Chrome." :
                "Переводчик HTML-игр для Chrome\r\n\r\nУстановщик сохранит расширение в папку ниже. В Chrome потребуется включить режим разработчика и один раз выбрать эту папку.\r\n\r\nЕсли вы уже пользовались переводчиком из ZIP, экспортируйте словарь перед переходом на новую установку."};
            var path = new TextBox {ReadOnly=true,Text=Target(Root), Multiline=true, Bounds=new Rectangle(32,251,586,60),
                BackColor=Color.FromArgb(242,248,245), BorderStyle=BorderStyle.FixedSingle};
            var close = ActionButton("Закрыть", 486,132,false,delegate {f.Close();});
            var copy = ActionButton("Скопировать путь",32,214,true,delegate {
                try {Clipboard.SetText(path.Text); ((Button)f.Controls["copy"]).Text="Путь скопирован";}
                catch {path.Focus();path.SelectAll();MessageBox.Show("Нажмите Ctrl+C, чтобы скопировать путь.",Title);}
            });
            copy.Name="copy"; copy.Visible=false;
            var chrome = ActionButton("Открыть Chrome",260,210,false,delegate {OpenChrome();});
            chrome.Visible=false;
            var start = ActionButton(update ? "Обновить файлы" : "Сохранить файлы",32,220,true,delegate(object sender, EventArgs e) {
                var b=(Button)sender;
                b.Enabled=false;
                try { Install(Root); }
                catch(Exception ex) {MessageBox.Show("Не удалось сохранить файлы.\r\n"+ex.Message,Title);b.Enabled=true;return;}
                b.Visible=false;copy.Visible=true;chrome.Visible=true;
                heading.Text="Файлы готовы";
                note.Text=update ?
                    "Откройте chrome://extensions/ и нажмите значок перезагрузки на карточке «Перевод игр». Если карточки нет, включите режим разработчика и загрузите папку ниже как распакованное расширение." :
                    "1. Скопируйте путь и откройте chrome://extensions/ в Chrome.\r\n2. Включите «Режим разработчика».\r\n3. Нажмите «Загрузить распакованное расширение», вставьте путь в поле «Папка» и подтвердите выбор.\r\n\r\nДля игр с диска в сведениях расширения разрешите доступ к локальным файлам. Оставьте папку на месте.";
                f.AcceptButton=copy;copy.Focus();
            });
            f.Controls.AddRange(new Control[]{heading,note,path,close,copy,chrome,start});
            f.AcceptButton=start;f.CancelButton=close;
            Application.Run(f);
        }
        return 0;
    }
}
