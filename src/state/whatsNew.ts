import { version } from "../../package.json";
import { t } from "../lib/i18n";
import { isStr, load, save } from "../lib/storage";
import { createStore } from "../lib/store";
import { unseenNotes } from "../lib/unseenNotes";
import type { SettingsTab } from "../shell/panels";
import type { IconName } from "../ui/Icon";

/** `setup`: the settings section where it is turned on. */
export type Notes = { version: string; items: { icon: IconName; title: string; text: string; setup?: SettingsTab }[] };

/** Newest first. Every release adds its own on top; without them nothing is announced. */
const NOTES: Notes[] = [
  {
    version: "0.3.5",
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
    items: [
      { icon: "star", title: t("A new logo", "Yeni logo"),
        text: t("KickFlex has its own pixel mark now, on the taskbar and in the setup. The name at the top is drawn the same way: the second K reaches out and becomes the F.", "KickFlex'in artık kendi piksel logosu var; görev çubuğunda ve kurulumda onu görürsün. Üstteki yazı da aynı dille çizildi: ikinci K kolunu uzatıp F'ye dönüşüyor.") },
      { icon: "chat", title: t("New messages stays on top", "Yeni mesajlar düğmesi hep üstte"),
        text: t("While you read back in chat, the message under the pointer covered the button. It no longer does.", "Sohbette geriye bakarken fareyle üstüne geldiğin mesaj bu düğmeyi örtüyordu. Artık örtmüyor.") },
    ],
  },
  {
    version: "0.2.0",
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
