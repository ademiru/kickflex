import { version } from "../../package.json";
import { t } from "../lib/i18n";
import { isStr, load, save } from "../lib/storage";
import { createStore } from "../lib/store";
import { unseenNotes } from "../lib/unseenNotes";
import type { NoteArtName } from "../shell/NoteArt";
import type { SettingsTab } from "../shell/panels";
import type { IconName } from "../ui/Icon";

/** `setup`: the settings section where it is turned on. `art`: its picture. */
export type Notes = { version: string; date: string; items: { icon: IconName; title: string; text: string; setup?: SettingsTab; art?: NoteArtName }[] };

/** Newest first. Every release adds its own on top; without them nothing is announced. */
export const NOTES: Notes[] = [
  {
    version: "0.4.0",
    date: "2027-01-01",
    items: [
      { icon: "gift", title: t("Make your channel rewards here", "Kanal ödüllerini buradan kur"),
        text: t("Create, change, pause and delete rewards in Controls. Pick the color, the cost and whether the viewer writes something, and see it as your viewers will.", "Kumanda'da ödül oluştur, düzenle, duraklat, sil. Rengini, puanını, izleyicinin yazı yazıp yazmayacağını seç, izleyicinin göreceği halini anında gör.") },
      { icon: "stats", title: t("Polls inside the chat", "Anket artık sohbette"), setup: "chat",
        text: t("A poll or prediction now stands above the messages, and you vote or bet points right there. Make it small, hide that one or turn them off for good.", "Anket ve tahminler mesajların üstünde görünür, oradan oy verir veya puan yatırırsın. İstersen küçült, o anketi gizle ya da tamamen kapat.") },
      { icon: "list", title: t("A line for every option", "Her seçeneğe ayrı satır"),
        text: t("Write the question and fill in the options one by one; Enter moves to the next. Pasting “What shall we play? CS2, Valorant” still fills them all.", "Soruyu yaz, seçenekleri tek tek doldur, Enter bir sonrakine geçer. “Ne oynayalım? CS2, Valorant” yapıştırınca hepsi kendiliğinden dolar.") },
      { icon: "tv", title: t("Ad breaks have a page", "Reklam arası paneli"),
        text: t("On your own channel, Controls shows how many breaks are left, starts a 7 or 15 second one and counts it down.", "Kendi kanalında Kumanda kaç hakkın kaldığını gösterir, 7 veya 15 saniyelik arayı başlatır ve geri sayar.") },
      { icon: "chat", title: t("Message cards, redrawn", "Kutucuklu mesajlar yenilendi"), setup: "moderation",
        text: t("Cards fill the panel, names stand on a small line and the message is large. Someone writing several times stays in one card.", "Kartlar paneli doldurur, isim küçük satırda, mesaj büyük durur. Art arda yazan kişi tek kartta kalır.") },
      { icon: "ban", title: t("Calmer bans and timeouts", "Yasak ve susturmalar sadeleşti"),
        text: t("Bans no longer paint the chat red and green. In someone's card, choose how long and why, and the button says exactly what it will do.", "Yasaklar sohbeti kırmızıya yeşile boyamaz. Kişinin kartında süreyi ve gerekçeyi seç, düğme tam olarak ne yapacağını söyler.") },
    ],
  },
  {
    version: "0.3.9",
    date: "2027-01-01",
    items: [
      { icon: "sliders", title: t("Run the stream from one panel", "Yayını tek panelden yönet"),
        text: t("Controls keeps everything one press away: title, chat rules, a shield against bots, rewards, bans, goals, blocked words and, on your own channel, raids and your team. Moderators get everything Kick allows them.", "Kumanda her şeyi tek basış uzağına koyar: başlık, sohbet kuralları, botlara karşı kalkan, ödüller, yasaklılar, hedefler, yasak kelimeler; kendi kanalında raid ve ekibin de. Moderatörler Kick'in izin verdiği her şeyi görür.") },
      { icon: "film", title: t("Your broadcasts and clips", "Yayınların ve kliplerin"),
        text: t("All in one place: My videos in the account menu, or Videos in streamer mode. Hide a broadcast, keep it to subscribers, rename, pin, download or delete it.", "Hepsi tek yerde: hesap menüsünde Videolarım, yayıncı modunda Videolar. Yayınını gizle, yalnız abonelere aç, adını değiştir, sabitle, indir veya sil.") },
      { icon: "stats", title: t("Polls and predictions in one sentence", "Tek cümleyle anket ve tahmin"),
        text: t("Write “What shall we play? CS2, Valorant” and press Start. Votes fill in live. If chat is already writing the same answers, they are offered as options.", "“Ne oynayalım? CS2, Valorant” yaz, Başlat'a bas. Oylar canlı dolar. Sohbet zaten aynı cevapları yazıyorsa sana seçenek olarak önerilir.") },
      { icon: "multi", title: t("Templates, and your own", "Hazır ve kendi şablonların"),
        text: t("The Moderator template puts the stream large in the middle with the chat beside it. Arrange the panels as you like and save them under a name of your own in Panels.", "Moderatör şablonu yayını ortada büyük, sohbeti yanında açar. Panelleri istediğin gibi diz, Paneller'den kendi adınla kaydet.") },
      { icon: "broadcast", title: t("A new top for streamer mode", "Yayıncı modunun üstü baştan çizildi"),
        text: t("Your title and category stand next to your name. Follows, subs, gifts, KICKs and raids have their own pictures; click one to see who. Chat's last minutes show as small bars.", "Başlığın ve kategorin adının yanında. Takip, abone, hediye, KICKs ve baskınların kendi resmi var, tıklayınca kimden geldiği açılır. Sohbetin son dakikaları küçük çubuklarla görünür.") },
      { icon: "eyeOff", title: t("Hide your viewer count", "İzleyici sayını gizle"), setup: "moderation",
        text: t("Click the count to blur it, click again to bring it back. Other digits lie under the blur, so it can't be read from your stream either.", "Sayıya tıkla, bulanıklaşsın; yeniden tıkla, geri gelsin. Altında başka rakamlar durur, yayından bakan da okuyamaz.") },
      { icon: "bell", title: t("Events that stay", "Kaçmayan etkinlikler"),
        text: t("The newest lights up at the left. When the line is full it moves by itself so you see every one; hold the pointer on it to stop it.", "En yenisi solda parlar. Sıra dolunca kendi kendine akar, hepsini görürsün; üstüne gelince durur.") },
      { icon: "stats", title: t("A goal for the session", "Oturum hedefi"),
        text: t("Set a follow, sub or KICKs goal and watch it fill. The session panel also graphs your viewers with their peak and average.", "Takip, abone veya KICKs hedefi koy, doldukça izle. Oturum panelinde izleyici grafiği, en yüksek ve ortalama sayı da var.") },
    ],
  },
  {
    version: "0.3.8",
    date: "2027-01-01",
    items: [
      { icon: "podcast", title: t("Podcast mode, out of its box", "Podcast modu kutusundan çıktı"),
        text: t("The sound now plays from a bar along the bottom that covers nothing. Prefer the card? It is redrawn, and one button switches between the bar, the card, the desktop and the whole page.", "Ses artık hiçbir şeyin üstünü kapatmayan alt çubuktan çalar. Kartı seviyorsan o da yenilendi. Tek düğmeyle çubuk, kart, masaüstü ve tüm sayfa arasında geçersin.") },
      { icon: "maximize", title: t("A clear theme", "Şeffaf tema"), setup: "view",
        text: t("The whole app turns into dark glass and your desktop shows through it, blurred. Pick Clear under Appearance.", "Bütün uygulama koyu bir cama döner, masaüstün arkasından bulanık görünür. Görünüm’den Şeffaf’ı seç.") },
      { icon: "microphone", title: t("Words appear as you speak", "Konuştukça yazar"), setup: "chat",
        text: t("The microphone now opens Windows voice typing, and your words land straight in the message box. No download and no 30-second limit. Microsoft now processes the audio online instead of your computer, so the button is off until you turn it on.", "Mikrofon artık Windows’un sesle yazmasını açar, söylediklerin doğrudan mesaj kutusuna düşer. İndirme ve 30 saniye sınırı yok. Sesi artık bilgisayarın değil, çevrimiçi olarak Microsoft işler. Bu yüzden düğme, sen açana kadar kapalı.") },
      { icon: "eye", title: t("Previews on demand", "İstediğinde önizle"),
        text: t("Move the pointer over a featured stream or channel cover to preview it. Switching windows stops the preview. Your stream keeps playing.", "Ana sayfadaki yayının ya da kanal kapağının üzerine gelince önizleme başlar. Başka pencereye geçtiğinde önizleme durur. İzlediğin yayın devam eder.") },
      { icon: "play", title: t("Streams open sooner", "Yayınlar daha çabuk açılır"),
        text: t("Rest the pointer on a channel and KickFlex gets it ready before you click. After your computer wakes from sleep, the stream reconnects at once.", "İmleç kanalın üzerinde durunca KickFlex sen tıklamadan hazırlığa başlar. Bilgisayar uykudan uyanınca yayın hemen yeniden bağlanır.") },
      { icon: "stats", title: t("Lighter after the New Year", "Yılbaşı bitti, KickFlex hafifledi"),
        text: t("The snow, countdown and decorations are gone. The Christmas theme stays all year under a new name, Pine. Memory goes back to Windows sooner when you switch away.", "Kar, geri sayım ve süsler kaldırıldı. Noel teması Çam adıyla yıl boyu kalıyor. Başka pencereye geçince bellek Windows’a daha erken geri verilir.") },
    ],
  },
  {
    version: "0.3.7",
    date: "2026-12-31",
    items: [
      { icon: "play", title: t("See the quality playing now", "Oynayan çözünürlüğü gör"),
        text: t("The player shows the quality on screen and remembers your manual choice through connection errors. On a slow connection, choose Auto to step down sooner when playback stalls.", "Oynatıcı ekranda gördüğün çözünürlüğü gösterir. Elle seçtiğin kalite bağlantı hatalarında korunur. İnternet yavaşsa Otomatik’i seç, yayın takılınca kalite daha hızlı düşer.") },
    ],
  },
  {
    version: "0.3.6",
    date: "2026-12-31",
    items: [
      { icon: "play", art: "channel", title: t("Channel pages come alive", "Kanal sayfaları canlandı"),
        text: t("Click a channel's name to open its page. The stream plays right in the cover, and Home gathers the latest broadcast, socials, categories, past streams and clips. Everything the streamer wrote is under About.", "Kanal adına tıkla, sayfası açılsın. Yayın doğrudan kapakta oynar. Ana sayfa son yayını, sosyal hesapları, kategorileri, geçmiş yayınları ve klipleri toplar, yayıncının yazdıkları Hakkında’da durur.") },
      { icon: "camera", art: "editor", title: t("Edit your channel without opening Kick", "Kanalını Kick’e girmeden düzenle"),
        text: t("Change your profile picture, banner and offline screen, your bio and social accounts, and the panels under About. Drop a picture in, set the frame and save. It opens with Edit channel on your own page or in the account menu.", "Profil fotoğrafını, banner’ı, yayın yok ekranını, biyografini, sosyal hesaplarını ve Hakkında panellerini buradan değiştir. Resmi bırak, kadrajını ayarla, kaydet. Kendi kanal sayfandaki Kanalı düzenle düğmesinden veya hesap menüsünden açılır.") },
      { icon: "multi", art: "desk", title: t("A streamer desk that moves like bricks", "Parça parça dizilen yayıncı masası"),
        text: t("Pick a panel up by its header and it comes into your hand while the others slide aside and show where it will land. Double-click the gap between two panels to make them equal.", "Paneli başlığından tut, eline gelsin. Diğerleri kayarak yer açar ve nereye ineceğini gösterir. İki panelin arasındaki boşluğa çift tıklayınca boyları eşitlenir.") },
      { icon: "user", title: t("Menus and profile cards, redrawn", "Yenilenen menüler ve profil kartı"),
        text: t("Right-click a message to reply, mention, copy or see the profile in one move, with timeouts in a row below if you moderate. A name opens a card with how long they have followed, their subscription and their latest messages.", "Mesaja sağ tıkla: yanıtla, bahset, kopyala ve profil tek hamlede. Moderatörsen susturma süreleri hemen altında. İsme tıklayınca ne zamandır takip ettiğini, aboneliğini ve son mesajlarını gösteren kart açılır.") },
      { icon: "star", art: "level", title: t("Your level fills up", "Seviyen gözünün önünde dolar"),
        text: t("The badge takes the shape and color of your Kick level and holds the XP you have collected toward the next one. When XP arrives, a drop falls in.", "Rozet, Kick seviyenin şeklini ve rengini alır. İçindeki sıvı sonraki seviyeye giden yoldur, XP geldikçe bir damla düşer ve yükselir.") },
      { icon: "record", art: "record", title: t("Recordings you can just play", "Doğrudan açılan kayıtlar"),
        text: t("The record button now asks for the quality, a time to stop and whether to keep the 20 seconds before you pressed it. It saves a normal MP4, and pausing leaves no gap in the file.", "Kayıt düğmesi artık kaliteyi, ne zaman duracağını ve basmadan önceki 20 saniyeyi alıp almayacağını sorar. Dosya normal bir MP4 olur, duraklatınca içinde boşluk kalmaz.") },
      { icon: "emote", art: "message", title: t("A new message box and About section", "Yeni mesaj kutusu ve Hakkında bölümü"),
        text: t("The message box has clearer icons and more room to write. About shows socials by name, categories with their covers and the streamer's panels in even columns.", "Mesaj kutusunun simgeleri netleşti, yazma alanı genişledi. Hakkında bölümünde sosyal hesaplar adıyla, kategoriler kapağıyla, yayıncının panelleri düzgün sütunlarda durur.") },
      { icon: "settings", art: "settings", title: t("Settings, made to measure", "Baştan tasarlanan ayarlar"),
        text: t("Pick a section and it opens in a panel of its own size. Layout choices are drawn as small windows, and chat settings open beside the chat with a sample.", "Bölümü seç, kendi ölçüsündeki panelde açılsın. Yerleşim seçenekleri küçük pencereler olarak çizildi. Sohbet ayarları örneğiyle birlikte sohbetin yanında açılır.") },
      { icon: "sidebar", art: "bar", title: t("A new top bar and frame", "Yeni üst çubuk ve çerçeve"), setup: "view",
        text: t("Slimmer, with a larger logo and everyone you follow who is live one click away. Appearance has the old height too. The sidebar slides open without moving the page, and it and the chat can be dragged wider by their edges again.", "İnceldi, logo büyüdü. Takip ettiklerinden canlı olanlar artık her sayfada tek tık uzağında. Eski kalınlık Görünüm’de duruyor. Kenar çubuğu sayfayı oynatmadan kayarak açılır, sohbetle birlikte yeniden kenarından genişletilebilir.") },
      { icon: "play", art: "preview", title: t("Sharper previews", "Daha net önizlemeler"),
        text: t("Previews pick the quality that fits their size on your screen, start sooner and recover by themselves when they stall.", "Önizleme, ekranındaki boyuna uygun kaliteyi seçer, daha çabuk başlar ve takılırsa kendini toparlar.") },
      { icon: "stats", art: "rest", title: t("Lighter in the background", "Arka planda daha hafif"),
        text: t("Pages you rarely open load when needed. Minimized, KickFlex gives memory back to Windows while the sound goes on.", "Seyrek açtığın bölümler gerektiğinde yüklenir. Simge durumundayken bellek Windows’a geri verilir, ses devam eder.") },
    ],
  },
  {
    version: "0.3.5",
    date: "2026-12-31",
    items: [
      { icon: "sidebar", title: t("A sidebar you build yourself", "Kenar çubuğunu kendin kur"), setup: "view",
        text: t("Drag pages, pinned channels and lists into any order. Click a heading to close its list, in compact view too. The sliders button at the foot hides pages and lists or tightens the rows.", "Sayfaları, sabitlediğin kanalları ve listeleri sürükleyip istediğin gibi diz. Başlığa tıklayınca liste kapanır, dar görünümde de. Alttaki ayar simgesinden sayfa ve liste gizleyebilir, satırları sıklaştırabilirsin.") },
      { icon: "split", title: t("Tabs that move like a browser's", "Tarayıcı gibi kayan sekmeler"),
        text: t("The tab you drag stays under the pointer while the others slide aside, then clicks into place.", "Sürüklediğin sekme imlecin altında kalır, diğerleri kayarak yer açar. Bırakınca yerine oturur.") },
      { icon: "podcast", title: t("Podcast mode at full sound quality", "Podcast modunda tam ses kalitesi"),
        text: t("You now hear the streamer's own sound instead of a squeezed copy, and the picture is no longer decoded. It downloads more than before, about 1.4 Mbps, because Kick has no stream with sound alone.", "Artık sıkıştırılmış kopyayı değil, yayıncının özgün sesini duyarsın ve görüntü hiç çözülmez. Kick yalnızca ses veren bir akış sunmadığı için eskisinden fazla veri iner: yaklaşık 1,4 Mbps.") },
      { icon: "broadcast", title: t("A calmer live mark", "Yeni canlı işareti"),
        text: t("It now matches the player's glass. In theater it joins the title bar and counts how long the stream has been on.", "Kırmızı kutu yerine oynatıcının camıyla uyumlu bir işaret geldi. Sinemada başlık çubuğunda durur ve yayın süresini sayar.") },
    ],
  },
  {
    version: "0.3.4",
    date: "2026-12-30",
    items: [
      { icon: "download", title: t("Save a clip without opening it", "Klibi açmadan indir"),
        text: t("Click the arrow on a clip card or in the player. Click again to pause or resume, then click the check mark to find the file.", "Klip kartının sağ üstündeki veya oynatıcıdaki oka bas. Aynı düğmeyle duraklatıp sürdürebilir, bitince onay işaretine basarak dosyayı bulabilirsin.") },
      { icon: "clip", title: t("Original quality, no repeated scenes", "Orijinal kalitede, tekrarsız klipler"),
        text: t("KickFlex now saves just the selected parts of each video file, without re-encoding. Cancelling removes the partial clip.", "KickFlex artık video dosyalarının yalnızca klibe ait bölümlerini yeniden kodlamadan kaydediyor. İptal edersen yarım dosya siliniyor.") },
      { icon: "pin", title: t("Pin a message for everyone", "Mesajı herkes için sabitle"),
        text: t("Broadcasters and moderators can right-click a message in live chat or the streamer log and pick a duration. The × on the banner unpins it for everyone.", "Yayıncı veya moderatörsen canlı sohbette ya da yayıncı panelindeki mesaj kaydında sağ tıkla, Mesajı sabitle’yi seç ve süreyi belirle. Üst karttaki × herkes için kaldırır.") },
    ],
  },
  {
    version: "0.3.3",
    date: "2026-12-30",
    items: [
      { icon: "microphone", title: t("A microphone when you want it", "Mikrofon artık isteğe bağlı"), setup: "chat",
        text: t("The microphone is hidden by default. Turn on Show dictation microphone under Chat look. Recording only starts when you click it.", "Mikrofon simgesi varsayılan olarak gizli. Sohbet görünümü’nde Dikte mikrofonunu göster’i aç. Kayıt yalnızca simgeye bastığında başlar.") },
      { icon: "chat", title: t("Read as you speak", "Konuşurken metni gör"),
        text: t("See a live preview in chat. Confirm to put the final text in your draft, or cancel to keep what you typed.", "Konuşurken metin sohbet kutusunda güncellenir. Onaylarsan son metin taslağına eklenir. İptal edersen önceki taslağın korunur.") },
      { icon: "broadcast", title: t("LIVE fades with the controls", "CANLI rozeti görüntüyü kapatmasın"),
        text: t("Move the pointer over the video to see the new broadcast icon. The badge fades with the controls, including in the mini player.", "Fareyi videonun üzerine getirince yeni yayın simgesini görürsün. Rozet, mini oynatıcıda da denetimlerle birlikte kaybolur.") },
    ],
  },
  {
    version: "0.3.2",
    date: "2026-12-30",
    items: [
      { icon: "microphone", title: t("Speak your message", "Mesajını söyle"),
        text: t("Click the microphone, choose TR or EN and speak for up to 30 seconds. Confirm to add the text to your draft. Only you send it.", "Mikrofona bas, TR veya EN seç ve 30 saniyeye kadar konuş. Onayladığında metin taslağına eklenir. Mesajı sen gönderirsin.") },
      { icon: "shield", title: t("Your voice stays on your device", "Sesin cihazında kalır"),
        text: t("The first transcription downloads a 60 MB Whisper model. After that, dictation works offline. KickFlex never uploads or saves your audio.", "İlk kullanımda yaklaşık 60 MB’lık Whisper modeli indirilir. Sonrasında dikte internetsiz de çalışır. KickFlex sesini sunucuya göndermez, diske yazmaz.") },
      { icon: "chat", title: t("Room for longer messages", "Uzun mesajlara daha çok yer"),
        text: t("The message box wraps long links and grows up to five lines. Shift+Enter adds a line. Enter sends.", "Uzun bağlantılar bile alt satıra geçer. Mesaj kutusu beş satıra kadar büyür. Shift+Enter ile satır ekle, Enter ile gönder.") },
    ],
  },
  {
    version: "0.3.1",
    date: "2026-12-29",
    items: [
      { icon: "heart", title: t("Beyond the first five", "İlk beşle sınırlı değil"),
        text: t("The sidebar now shows all visible live channels you follow. Choose Show less for a shorter list. KickFlex remembers your choice.", "Yan menü artık takip ettiğin tüm görünür canlı kanalları gösteriyor. İlk beşle yetinmek istersen Daha az göster’i seç. KickFlex seçimini hatırlar.") },
      { icon: "search", title: t("Find an offline channel", "Çevrimdışı kanalları da bul"),
        text: t("Open All channels to search by name or filter by status. Use the refresh button in Following to sync changes made on Kick.", "Tüm kanallar’dan isimle ara veya canlı ve çevrimdışı kanalları ayrı gör. Web’deki değişiklikleri almak için Takip edilenler’de yenile düğmesine bas.") },
      { icon: "play", title: t("Know when you’re live", "Canlı yayında mısın, geride mi?"),
        text: t("The LIVE badge stays visible at the live edge, even when controls fade. Hide it under Customize player → Live badge.", "Yayını canlı izlerken kontroller gizlense de CANLI rozeti kalır. Geriden izlerken kaybolur. Oynatıcıyı özelleştir → Canlı rozeti ile kapatabilirsin.") },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-12-29",
    items: [
      { icon: "shield", title: t("Quick moderation", "Hızlı moderasyon"),
        text: t("Press Ctrl+Shift+M in a chat you moderate. Right-click a message or press Shift+F10 on a name to review messages, time out with a reason or lift a restriction.", "Yetkili olduğun sohbette Ctrl+Shift+M ile paneli aç. Mesaja sağ tıkla veya isimde Shift+F10 kullan: geçmişi incele, gerekçeli sustur ya da kısıtlamayı kaldır.") },
      { icon: "search", title: t("Find a chat message", "Sohbette mesaj bul"),
        text: t("Use the magnifier in chat to search by name or message. Enter and Shift+Enter move between matches.", "Sohbette büyütece basıp isim veya mesaj ara. Enter ve Shift+Enter ile sonuçlar arasında gez.") },
      { icon: "gift", title: t("Pixel event cards", "Piksel etkinlik kartları"),
        text: t("Spot KICKs, subs, gifts, rewards and raids in chat. Streamer mode also shows follows in Channel events.", "KICKs, abonelikler, hediyeler, ödüller ve baskınlar artık küçük piksel kartlarında. Yayıncı modunda takipleri Kanal etkinlikleri’nde gör.") },
      { icon: "multi", title: t("Save a multi-view group", "Çoklu izleme grubu kaydet"),
        text: t("Press G in Multi-view to save your channels and layout together. Choose the group to open them again.", "Çoklu izlemede G tuşuyla kanalları ve düzenini birlikte kaydet. Tekrar açmak için grubu seç.") },
    ],
  },
  {
    version: "0.2.3",
    date: "2026-12-29",
    items: [
      { icon: "history", title: t("Reopen a closed tab", "Kapattığın sekmeyi geri aç"),
        text: t("Press Ctrl+Shift+T to bring back a tab and its back and forward history. Press again for the one before it.", "Ctrl+Shift+T ile sekmeyi geri ve ileri geçmişiyle birlikte aç. Bir kez daha basarsan önceki sekme gelir.") },
      { icon: "search", title: t("Find where you left off", "Kaldığın yayını bul"),
        text: t("Search Recently watched by channel or title. Choose Continue watching to see only unfinished broadcasts.", "Son izlenenler’de kanal veya başlık ara. Yarım kalanlar ile sadece bitirmediğin yayınları gör.") },
      { icon: "play", title: t("A lighter start", "Daha hafif açılış"),
        text: t("The video engine now loads on demand. Busy chats and updates to followed channels also take less work.", "Video motoru artık ihtiyaç olduğunda yüklenir. Yoğun sohbette ve takip listen yenilenirken uygulama daha az işlem yapar.") },
    ],
  },
  {
    version: "0.2.2",
    date: "2026-12-29",
    items: [
      { icon: "link", title: t("Kick links from Discord open here", "Discord'daki Kick bağlantıları burada açılır"), setup: "app",
        text: t("Turn it on once and Kick links you click in any app open in KickFlex. Everything else still goes to your browser.", "Bir kez aç; hangi uygulamada olursa olsun tıkladığın Kick bağlantıları KickFlex'te açılsın. Diğer her şey yine tarayıcına gider.") },
      { icon: "heartFill", title: t("Follow in an instant", "Takip artık anında"),
        text: t("The button changes the moment you press it, and Kick hears about it in the background. Your followed list no longer waits when Kick is being difficult.", "Düğme bastığın anda değişir, Kick'e arka planda iletilir. Kick zorluk çıkarınca takip listen de artık bekletmiyor.") },
      { icon: "star", title: t("Subscribe without leaving", "Uygulamadan çıkmadan abone ol"),
        text: t("Subscribe shows the price, the emotes and the badges first, then brings up Kick's own payment form. The window closes by itself when you're in.", "Abone ol, önce fiyatı, emote'ları ve rozetleri gösterir, sonra Kick'in kendi ödeme formunu açar. Ödeme onaylanınca pencere kendiliğinden kapanır.") },
    ],
  },
  {
    version: "0.2.1",
    date: "2026-12-26",
    items: [
      { icon: "star", title: t("A new logo", "Yeni logo"),
        text: t("KickFlex has its own pixel mark now, on the taskbar and in the setup. The name at the top is drawn the same way: the second K reaches out and becomes the F.", "KickFlex'in artık kendi piksel logosu var; görev çubuğunda ve kurulumda onu görürsün. Üstteki yazı da aynı dille çizildi: ikinci K kolunu uzatıp F'ye dönüşüyor.") },
      { icon: "chat", title: t("New messages stays on top", "Yeni mesajlar düğmesi hep üstte"),
        text: t("While you read back in chat, the message under the pointer covered the button. It no longer does.", "Sohbette geriye bakarken fareyle üstüne geldiğin mesaj bu düğmeyi örtüyordu. Artık örtmüyor.") },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-12-26",
    items: [
      { icon: "podcast", title: t("Podcast mode", "Podcast modu"),
        text: t("Press A or the headphones: the picture goes and a small card you can drag anywhere plays the sound, using about 97% less data than 1080p. It can also leave the app and float over your desktop.", "A tuşuna veya kulaklığa bas: görüntü gider, sesi istediğin yere sürükleyebildiğin küçük bir kart çalar. 1080p'ye göre yaklaşık %97 daha az internet kullanır. İstersen uygulamadan çıkıp masaüstünde yüzer.") },
      { icon: "star", title: t("Highlights", "Öne çıkan anlar"),
        text: t("When chat suddenly speeds up, the moment is kept behind the star on the player. Click it to watch it again.", "Sohbet birden hızlanınca o an oynatıcıdaki yıldızın altında saklanır. Tıklayıp yeniden izle.") },
      { icon: "check", title: t("Lighter on your computer", "Bilgisayarını daha az yorar"),
        text: t("Small animations kept the whole page redrawing. Watching now takes clearly less of the processor.", "Küçük animasyonlar bütün sayfayı durmadan yeniden çizdiriyordu. İzlerken işlemci artık belirgin biçimde daha az çalışıyor.") },
      { icon: "eye", title: t("No more brightness jumps", "Parlaklık artık zıplamıyor"),
        text: t("On HDR screens the picture changed brightness whenever the controls appeared. It stays the same now.", "HDR ekranlarda denetimler belirince görüntünün parlaklığı değişiyordu. Artık sabit kalıyor.") },
      { icon: "user", title: t("Straight to the channel", "Tek tıkla kanala"),
        text: t("Click a streamer's name or picture in theater, chat, podcast or multi-view to open their channel.", "Sinemada, sohbette, podcast'te veya çoklu izlemede yayıncının adına ya da resmine tıklayınca kanalı açılır.") },
    ],
  },
  {
    version: "0.1.20",
    date: "2026-12-26",
    items: [
      { icon: "play", title: t("A new player", "Yeni oynatıcı"),
        text: t("Controls float in separate pieces of glass with play in the middle. A click pauses at once, and a paused picture stays clear.", "Denetimler ayrı cam adacıklarda, oynat düğmesi ortada. Tıklayınca video hemen durur, durdurduğun kare açık kalır.") },
      { icon: "sliders", title: t("Make it yours", "Kendine göre ayarla"),
        text: t("The button at the end of the timeline changes its place and color, the size of the buttons, which of them show, and the glass. The arrow beside it hides the timeline.", "Zaman çizgisinin ucundaki düğmeyle çizginin yerini ve rengini, düğmelerin boyunu, hangilerinin görüneceğini ve camı değiştir. Yanındaki ok çizgiyi gizler.") },
      { icon: "stats", title: t("Chat pulse", "Sohbet nabzı"),
        text: t("Turn it on in the same panel: a wave rises on the live timeline where chat got busy. Click it to go back.", "Aynı panelden aç: sohbet hareketlenince canlı çizgide bir dalga yükselir. Tıklayıp o ana dön.") },
      { icon: "clock", title: t("Sleep timer", "Uyku zamanlayıcısı"),
        text: t("The gear on the player can pause it after 15 minutes to 2 hours.", "Oynatıcıdaki dişliden 15 dakika ile 2 saat arasında seç, süre dolunca video durur.") },
      { icon: "sidebar", title: t("A tidier sidebar", "Derli toplu sol panel"),
        text: t("Everything lines up, every group folds, and previews no longer close before they load.", "Her şey aynı hizada, bütün gruplar katlanıyor. Önizlemeler artık yüklenmeden kapanmıyor.") },
      { icon: "settings", title: t("New settings, search and profile card", "Yeni ayarlar, arama ve profil kartı"),
        text: t("Settings can be searched and reset by section. Menus stay open until you close them.", "Ayarlarda arama yapabilir, bölümleri tek tek sıfırlayabilirsin. Menüler sen kapatana kadar açık kalır.") },
    ],
  },
];

export const appVersion = version;
export const whatsNew = createStore({ open: unseenNotes(NOTES, version, load("seenVersion", "", isStr)) });

export const showWhatsNew = () => whatsNew.set({ open: NOTES.slice(0, 1) });
export function closeWhatsNew() {
  save("seenVersion", version);
  whatsNew.set({ open: [] });
}
