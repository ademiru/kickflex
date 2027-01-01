import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { roleLabel } from "../chat/Badges";
import { FRAMES } from "../chat/frames";
import { minutesText } from "../chat/modActions";
import { UserCard } from "../chat/UserCard";
import { language, locale, t, type Language } from "../lib/i18n";
import { load, save } from "../lib/storage";
import { useStore } from "../lib/store";
import { copyText } from "../state/actions";
import { isActive, useGrabs } from "../state/grabs";
import { BOOKMARK } from "../state/kickLinks";
import { hideCategory, hideChannel, library } from "../state/library";
import { NOTIFICATION_DEFAULTS, notifications } from "../state/notifications";
import { picture, PICTURE_DEFAULTS } from "../state/player";
import { prefs, usePref, type Prefs } from "../state/prefs";
import { appVersion, showWhatsNew } from "../state/whatsNew";
import { LOOK_KEYS } from "../state/playerLook";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import { Chips, Field, FieldSearch, Group, Segmented, Switch, WordList } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { themeNames } from "../state/themes";
import { FontPicker } from "./FontPicker";
import { Grabs } from "./Grabs";
import { NetworkSettings } from "./NetworkSettings";
import { NotificationSettings } from "./NotificationSettings";
import { RAIL_KEYS } from "./RailEditor";
import { discordReady } from "../state/discord";
import { ThemeArt } from "./ThemeArt";
import { closePanel, editSidebar, panels, type SettingsTab } from "./panels";
import { MomentsPanel } from "./Moments";
import { LookFields, PlayerLookPanel } from "./PlayerLook";
import { PlayerPanel } from "./PlayerPanel";
import { Recorder } from "./Recorder";
import { Sketch } from "./Sketch";
import { WebLinks } from "./WebLinks";
import { Choice, DEFAULTS, FitField, LatencyField, pct, PictureFields, Slide, Toggle, type Setting } from "./settingFields";

// ---------------------------------------------------------------- sections

function LanguagePicker() {
  const [next, setNext] = useState<Language>(language);
  const active = useGrabs().some(isActive);
  const apply = () => {
    save("language", next);
    if (load("language", language, (v): v is Language => v === next) !== next) {
      toast(t("Could not save your language.", "Dil tercihi kaydedilemedi."));
      return;
    }
    window.location.reload();
  };
  return (
    <>
      <Field label={t("Language", "Dil")}>
        <Segmented<Language> label={t("Language", "Dil")} value={next}
          options={[["en", "English"], ["tr", "Türkçe"]]} onChange={setNext} />
      </Field>
      {next !== language && (
        <Field label={active ? t("Finish recordings and downloads first.", "Önce kayıt ve indirmeleri bitir.") :
          t("Reloading stops playback.", "Yenileme oynatmayı durdurur.")}>
          <button className="btn btn-primary" type="button" disabled={active} onClick={apply}>
            {t("Apply and reload", "Uygula ve yenile")}
          </button>
        </Field>
      )}
    </>
  );
}

function ThemePicker() {
  const current = useStore(prefs, (s) => s.theme);
  return (
    <div className="theme-picker" role="group" aria-label={t("Theme", "Tema")}>
      {themeNames.map(([theme, name]) => (
        <button key={theme} type="button" aria-pressed={current === theme} onClick={() => prefs.set({ theme })}>
          <ThemeArt theme={theme} />
          <span className="theme-name">{name}{current === theme && <Icon name="check" size={16} />}</span>
        </button>
      ))}
    </div>
  );
}

function View() {
  return (
    <>
      <Group title={t("Look", "Görünüş")}>
        <Field label={t("Theme", "Tema")} stack><ThemePicker /></Field>
        <LanguagePicker />
        <Choice k="zoom" label={t("Interface scale", "Arayüz boyutu")} options={[
          [0, t("Auto", "Otomatik")], [0.9, pct(0.9)], [1, pct(1)], [1.15, pct(1.15)], [1.3, pct(1.3)],
        ]} />
        <Choice k="topbar" label={t("Top bar", "Üst çubuk")} options={[["slim", t("Slim", "İnce")], ["tall", t("Tall", "Kalın")]]} />
      </Group>
      <Group title={t("Sidebar", "Kenar çubuğu")}>
        <Field label={t("Pages, lists and rows", "Sayfalar, listeler ve satırlar")} hint={t("Choose what is shown and drag it into place.", "Neyin görüneceğini seç, sürükleyerek diz.")}>
          <button type="button" className="btn btn-secondary" onClick={editSidebar}>{t("Arrange", "Düzenle")}</button>
        </Field>
      </Group>
      <Group title={t("Stream previews", "Yayın önizlemeleri")}>
        <Toggle k="livePreviews" label={t("On Home and stream cards", "Ana sayfada ve yayın kartlarında")}
          hint={t("Hover to preview. Switch windows to stop the preview.", "Üzerine gelince oynar. Başka pencereye geçince durur.")} />
        <Toggle k="sidebarPreviews" label={t("On the sidebar", "Kenar çubuğunda")}
          hint={t("Point at a live channel to see its stream, muted.", "Canlı bir kanalın üzerine gelince yayını sessiz gösterir.")} />
      </Group>
    </>
  );
}

function Player() {
  return (
    <>
      <Group title={t("Playback", "Oynatma")}>
        <LatencyField hint={t("Try Balanced or Stable if playback stutters.", "Takılma olursa Dengeli ya da Kararlı seç.")} />
        <Toggle k="statsOpen" label={t("Stream stats", "Yayın istatistikleri")} hint={t("Show latency, bitrate and dropped frames over the video.", "Gecikme, bit hızı ve atlanan kareleri videoda gösterir.")} />
      </Group>
      <Group title={t("Size", "Boyut")}>
        <Choice k="stageSize" stack label={t("Video on the channel page", "Kanal sayfasında video")} options={[
          ["fit", t("Fit to window", "Ekrana sığsın"), <Sketch rail video={[17, 5, 27, 16]} chat={[49, 2, 13, 32]} />],
          ["wide", t("Full width", "Tam genişlik"), <Sketch rail video={[14, 2, 33, 25]} chat={[49, 2, 13, 32]} />],
        ]} />
        <FitField />
      </Group>
      <Group title={t("Picture", "Görüntü")}>
        <Toggle k="ambientLight" label={t("Ambient light", "Ortam aydınlatması")}
          hint={t("Extend video colors softly around the player.", "Videonun renklerini oynatıcının çevresine hafifçe yansıt.")} />
        <PictureFields />
      </Group>
      <LookFields />
    </>
  );
}

function Theater() {
  const over = useStore(prefs, (s) => s.theaterChat);
  const mini = useStore(prefs, (s) => s.miniOnLeave);
  const label = t("Chat position", "Sohbetin yeri");
  return (
    <>
      <Group title={t("Theater and full screen", "Sinema ve tam ekran")}>
        <Toggle k="autoTheater" label={t("Open streams in theater mode", "Yayınları sinema modunda aç")} />
        <Field label={label} stack>
          <Segmented label={label} value={over} options={[
            ["side", t("Beside video", "Videonun yanında"), <Sketch video={[2, 2, 43, 32]} chat={[47, 2, 15, 32]} />],
            ["overlay", t("Over video", "Videonun üstünde"), <Sketch video={[2, 2, 60, 32]} chat={[44, 5, 15, 26]} />],
          ]}
            onChange={(theaterChat) => prefs.set({ theaterChat, theaterChatOpen: true })} />
        </Field>
        {over === "overlay" && <Slide k="overlayOpacity" label={t("Chat background", "Sohbet zemini")} min={0} max={1} step={0.05} format={pct} />}
      </Group>
      <Group title={t("Mini player", "Mini oynatıcı")}>
        <Toggle k="miniOnLeave" label={t("Keep playing when leaving a channel", "Kanaldan ayrılınca oynatmaya devam et")}
          hint={t("Turn off to stop playback when you leave.", "Kapalıysa sayfadan ayrıldığında oynatma durur.")} />
        {mini && <Choice k="miniDock" stack label={t("Position", "Yeri")} hint={t("Without room there, it moves to the corner.", "Orada yer yoksa köşeye geçer.")}
          options={[
            ["chat", t("Above chat", "Sohbetin üstü"), <Sketch rail video={[43, 2, 19, 12]} chat={[43, 16, 19, 18]} />],
            ["sidebar", t("Under sidebar", "Kenar çubuğu altı"), <Sketch rail video={[2, 23, 19, 11]} />],
            ["float", t("Floating", "Serbest"), <Sketch rail video={[34, 16, 24, 14]} />],
          ]} />}
      </Group>
    </>
  );
}

const SAMPLE: [string, string, string, string][] = [
  ["21:04", "deniz", "#ff8a5c", t("good evening everyone", "herkese iyi akşamlar")],
  ["21:04", "kuzey", "#6cc7ff", t("this song is great, what is it called? I have been looking for it for days", "bu şarkı çok iyi, adı ne? günlerdir arıyorum")],
  ["21:05", "mavi", "#b99cff", t("welcome back", "tekrar hoş geldin")],
];

/** Made-up messages in the chosen look. */
function ChatSample({ p }: { p: Prefs }) {
  if (useContext(FieldSearch)) return null;
  return (
    <div className="chat-sample" aria-hidden="true" data-density={p.chatDensity} style={{
      "--chat-font": `${p.chatFont}px`,
      ...(p.chatFontFamily ? { "--chat-family": `${JSON.stringify(p.chatFontFamily)}, var(--font)` } : {}),
    } as CSSProperties}>
      {SAMPLE.map(([time, name, color, text], i) => (
        <div key={name} className="msg" data-odd={p.chatStripes && i % 2 ? "" : undefined}>
          <div className="msg-body">
            <span className="msg-author">
              {p.chatTimes && <span className="msg-time tnum">{time}</span>}
              <span className="msg-name" style={p.chatColors ? { color } : undefined}>{name}</span>
            </span>
            <span className="msg-text">{text}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Chat() {
  const p = useStore(prefs, (s) => s);
  return (
    <>
      <ChatSample p={p} />
      <Group title={t("Text", "Yazı")}>
        <FontPicker value={p.chatFontFamily} onChange={(chatFontFamily) => prefs.set({ chatFontFamily })} />
        <Slide k="chatFont" label={t("Font size", "Yazı boyutu")} min={11} max={22} />
        <Slide k="chatEmote" label={t("Emote size", "Emote boyutu")} min={18} max={56} step={2} />
        <Choice k="chatDensity" label={t("Line spacing", "Satır aralığı")} options={[["tight", t("Compact", "Sıkı")], ["normal", "Normal"], ["airy", t("Spacious", "Ferah")]]} />
      </Group>
      <Group title={t("Names and rows", "İsimler ve satırlar")}>
        <Toggle k="chatColors" label={t("Colored usernames", "Renkli kullanıcı adları")} />
        <Toggle k="chatTimes" label={t("Timestamps", "Saat")} />
        <Toggle k="chatStripes" label={t("Alternate row colors", "Satırları tonla ayır")} />
        <Toggle k="chatBadges" label={t("Badges", "Rozetler")} />
        {p.chatBadges && <Choice k="chatBadgeLimit" label={t("Badges per message", "Mesaj başına rozet")} hint={t("The rest wait behind “+2”; point at it to see them.", "Kalanı “+2” olarak görünür; üzerine gelince adları çıkar.")}
          options={[[2, "2"], [3, "3"], [0, t("All", "Hepsi")]]} />}
      </Group>
      <Group title={t("Panel", "Panel")}>
        <Choice k="chatSide" stack label={t("Side", "Tarafı")} options={[
          ["left", t("Left", "Sol"), <Sketch video={[21, 2, 41, 24]} chat={[2, 2, 17, 32]} />], ["right", t("Right", "Sağ"), <Sketch video={[2, 2, 41, 24]} chat={[45, 2, 17, 32]} />],
        ]} />
        <Choice k="chatWidth" stack label={t("Width", "Genişlik")} hint={t("Drag the edge of the chat for any width between.", "Ara değerler için sohbetin kenarını sürükle.")}
          options={[[0, t("Auto", "Otomatik")], [300, t("Narrow", "Dar")], [380, t("Wide", "Geniş")], [480, t("Widest", "En geniş")]]} />
        <Toggle k="chatPinned" label={t("Pinned message", "Sabitlenmiş mesaj")} />
        <Toggle k="chatAsk" label={t("Polls and predictions", "Anket ve tahminler")} hint={t("Shown above the messages, where you can answer them.", "Mesajların üstünde görünür, oradan oy verirsin.")} />
        <Toggle k="chatGifters" label={t("Top sub gifters", "En çok abonelik hediye edenler")} />
        <Toggle k="chatComposer" label={t("Message box", "Mesaj yazma alanı")} />
        <Toggle k="chatVoice" label={t("Voice typing button", "Sesle yazma düğmesi")}
          hint={t("Opens Windows voice typing: your words appear in the message box as you speak, in your keyboard's language. Microsoft turns the speech into text online.", "Windows'un sesle yazmasını açar: konuştukça yazı mesaj kutusunda, klavyenin dilinde belirir. Sesi yazıya Microsoft çevrimiçi çevirir.")} />
      </Group>
    </>
  );
}

function Messages() {
  return (
    <>
      <Group title={t("Flow", "Akış")}>
        <Toggle k="chatQuiet" label={t("Quiet chat", "Sade sohbet")} hint={t("Hides one person's repeats within 15 seconds and messages of 5 or more emotes. Mentions, replies and friends stay.", "Aynı kişinin 15 saniye içindeki tekrarlarını ve 5'ten çok emoteden oluşan mesajları gizler. Bahsetmeler, yanıtlar ve arkadaşlar kalır.")} />
        <Toggle k="chatSync" label={t("Sync chat to video", "Sohbeti videoyla eşitle")} hint={t("Show each message when playback reaches that moment.", "Mesajlar, görüntüde o ana gelindiğinde görünür.")} />
      </Group>
      <Group title={t("Events", "Olaylar")}>
        <Toggle k="chatActivity" label={t("Rewards, subs and raids", "Ödül, abonelik ve baskınlar")} hint={t("Also shows gifted subs and KICKs.", "Hediye abonelikleri ve KICKs'leri de gösterir.")} />
        <Toggle k="chatNotices" label={t("Ban and moderation notices", "Yasaklama ve mod bildirimleri")} />
        <Choice k="chatDeleted" stack label={t("Deleted messages", "Silinen mesajlar")}
          options={[["label", t("Show “Deleted”", "“Silindi” yaz")], ["dim", t("Dim", "Soluk göster")], ["hide", t("Hide", "Gizle")]]} />
      </Group>
    </>
  );
}

function Moderation() {
  const p = useStore(prefs, (s) => s);
  const mods = t("Moderator messages", "Moderatör mesajları");
  const others = t("Other badges", "Diğer rozetler");
  const times = t("Timeouts offered (up to 3)", "Susturma süreleri (en çok 3)");
  return (
    <>
      <Group title={t("Framed messages", "Çerçeveli mesajlar")}>
        <Field label={mods} hint={t("A labelled frame, so they are never lost in a fast chat.", "Etiketli bir çerçeve; hızlı sohbette gözden kaçmaz.")}>
          <Switch label={mods} on={p.chatFrames.includes("moderator")}
            onChange={(on) => prefs.set({ chatFrames: on ? [...p.chatFrames, "moderator"] : p.chatFrames.filter((f) => f !== "moderator") })} />
        </Field>
        <Field label={others} hint={t("Off until you pick a badge.", "Rozet seçmedikçe kapalıdır.")} stack>
          <Chips label={others} values={p.chatFrames} options={FRAMES.filter((f) => f !== "moderator").map((f) => [f as string, roleLabel(f)] as const)}
            onChange={(chatFrames) => prefs.set({ chatFrames })} />
        </Field>
      </Group>
      <Group title={t("Moderating", "Moderatörlük")}>
        <Choice k="modButtons" stack label={t("Quick buttons on messages", "Mesajlarda hızlı düğmeler")} hint={t("Delete, time out or ban with one click. Only in channels you moderate.", "Tek tıkla sil, sustur ya da yasakla. Yalnızca moderatör olduğun kanallarda görünür.")}
          options={[["hover", t("On hover", "Üzerine gelince")], ["always", t("Always", "Her zaman")], ["off", t("Off", "Kapalı")]]} />
        {p.modButtons !== "off" && (
          <Field label={times} stack>
            <Chips label={times} values={p.modTimes} max={3} options={[1, 5, 10, 30, 60, 1440, 10080].map((m) => [m, minutesText(m)] as const)}
              onChange={(picked) => prefs.set({ modTimes: picked.sort((a, b) => a - b) })} />
          </Field>
        )}
      </Group>
      <Group title={t("Streamer mode", "Yayıncı modu")}>
        <Toggle k="streamerHideViewers" label={t("Hide the viewer count", "İzleyici sayısını gizle")}
          hint={t("Blurs it in streamer mode, so neither you nor anyone watching your screen can read it. The count itself opens it again.", "Yayıncı modunda bulanıklaştırır; ne sen ne de ekranını görenler okuyabilir. Sayıya tıklayınca yeniden açılır.")} />
        <Toggle k="streamerCards" label={t("Message cards", "Kutucuklu mesajlar")}
          hint={t("Large cards for reading at a distance. One person writing several times stays in one card. Regular chat stays unchanged.", "Uzaktan okumak için büyük kartlar. Art arda yazan kişi tek kartta kalır. Normal sohbet değişmez.")} />
        <Slide k="streamerFont" label={t("Card text size", "Kutucuk yazı boyutu")} min={14} max={30} />
      </Group>
    </>
  );
}

function Filters() {
  const p = useStore(prefs, (s) => s);
  const channels = useStore(library, (s) => s.hiddenChannels);
  const categories = useStore(library, (s) => s.hiddenCategories);
  const word = (name: string, label: string, show: () => void) => (
    <span key={label} className="word">{name}<button type="button" aria-label={label} onClick={show}><Icon name="x" size={10} /></button></span>
  );
  return (
    <>
      <Group title={t("Highlight", "Öne çıkar")}>
        <Field label={t("Words", "Kelimeler")} hint={t("Your name is always highlighted.", "Adın her zaman vurgulanır.")} stack>
          <WordList values={p.chatHighlights} placeholder={t("Add a word", "Kelime ekle")} onChange={(chatHighlights) => prefs.set({ chatHighlights })} />
        </Field>
        <Field label={t("Friends", "Arkadaşlar")} stack>
          <WordList lower values={p.chatFriends} placeholder={t("Add a username", "Kullanıcı adı ekle")} onChange={(chatFriends) => prefs.set({ chatFriends })} />
        </Field>
        <Toggle k="chatSound" label={t("Play a sound when mentioned", "Benden bahsedilince ses çal")} />
      </Group>
      <Group title={t("Hide", "Gizle")}>
        <Toggle k="chatHideBots" label={t("Bot messages", "Bot mesajları")} />
        <Toggle k="chatHideCommands" label={t("Commands", "Komutlar")} hint={t("Messages starting with “!”.", "“!” ile başlayan mesajlar.")} />
        <Field label={t("Words", "Kelimeler")} stack>
          <WordList values={p.chatMutedWords} placeholder={t("Add a word", "Kelime ekle")} onChange={(chatMutedWords) => prefs.set({ chatMutedWords })} />
        </Field>
        <Field label={t("Users", "Kullanıcılar")} stack>
          <WordList lower values={p.chatMutedUsers} placeholder={t("Add a username", "Kullanıcı adı ekle")} onChange={(chatMutedUsers) => prefs.set({ chatMutedUsers })} />
        </Field>
        {channels.length + categories.length > 0 && (
          <Field label={t("Hidden channels and categories", "Gizlenen kanal ve kategoriler")} stack>
            <div className="words">
              {channels.map((c) => word(c.name, t(`Show channel ${c.name}`, `${c.name} kanalını göster`), () => hideChannel(c, false)))}
              {categories.map((c) => word(c.name, t(`Show category ${c.name}`, `${c.name} kategorisini göster`), () => hideCategory(c, false)))}
            </div>
          </Field>
        )}
      </Group>
    </>
  );
}

function DiscordSettings() {
  const [ready, setReady] = useState(false);
  useEffect(() => void discordReady().then(setReady), []);
  if (!ready) return null;
  return (
    <Group title="Discord">
      <Toggle k="discord" label={t("Show what I watch", "İzlediğimi göster")}
        hint={t("Your Discord profile shows the channel, title and running time. Discord must be open on this computer.", "Discord profilinde kanal, başlık ve geçen süre görünür. Bu bilgisayarda Discord açık olmalı.")} />
    </Group>
  );
}

function App() {
  return (
    <>
      <Group title={t("Kick links", "Kick bağlantıları")}>
        <WebLinks />
        <Toggle k="kickLinksHere" label={t("Links in KickFlex", "KickFlex'teki bağlantılar")}
          hint={t("Kick links in chat and About open here too. Streamer mode always uses the browser.", "Sohbet ve Hakkında'daki Kick bağlantıları da burada açılır. Yayıncı modu hep tarayıcıyı kullanır.")} />
        <Field label={t("Button for your browser", "Tarayıcın için düğme")}
          hint={t("Add a bookmark in your browser and paste this as its address. Click it on any Kick page to continue here.", "Tarayıcında yer imi ekle, adresine bunu yapıştır. Bir Kick sayfasındayken tıklayınca burada açılır.")}>
          <button type="button" className="btn btn-secondary" onClick={() => void copyText(BOOKMARK, t("Copied. Paste it as the bookmark's address.", "Kopyalandı. Yer iminin adresine yapıştır."))}>
            <Icon name="copy" size={14} />{t("Copy", "Kopyala")}
          </button>
        </Field>
      </Group>
      <DiscordSettings />
      <NetworkSettings />
      <NotificationSettings />
    </>
  );
}

/** Every section with what its reset restores. Word lists took effort to build, so Filters keeps them. */
const SECTIONS: { id: SettingsTab; icon: IconName; name: string; about: string; body: () => ReactNode; keys: readonly Setting[] }[] = [
  { id: "view", icon: "sliders", name: t("Appearance", "Görünüm"), about: t("Theme, language, previews", "Tema, dil, önizlemeler"), body: View, keys: ["theme", "zoom", "topbar", ...RAIL_KEYS, "livePreviews"] },
  { id: "player", icon: "play", name: t("Player", "Oynatıcı"), about: t("Latency, picture, buttons", "Gecikme, görüntü, düğmeler"), body: Player, keys: [...LOOK_KEYS, "latency", "statsOpen", "stageSize", "fit", "ambientLight"] },
  { id: "theater", icon: "theater", name: t("Theater and mini", "Sinema ve mini"), about: t("Full screen, mini player", "Tam ekran, mini oynatıcı"), body: Theater, keys: ["autoTheater", "theaterChat", "overlayOpacity", "miniOnLeave", "miniDock", "miniBox", "miniWidth"] },
  { id: "chat", icon: "chat", name: t("Chat look", "Sohbet görünümü"), about: t("Font, spacing, side", "Yazı, aralık, konum"), body: Chat, keys: ["chatFontFamily", "chatFont", "chatEmote", "chatDensity", "chatColors", "chatTimes", "chatStripes", "chatBadges", "chatBadgeLimit", "chatSide", "chatWidth", "chatPinned", "chatAsk", "chatPinCollapsed", "chatGifters", "chatComposer", "chatVoice"] },
  { id: "messages", icon: "list", name: t("Messages", "Mesajlar"), about: t("Flow, events, deletions", "Akış, olaylar, silinenler"), body: Messages, keys: ["chatQuiet", "chatSync", "chatActivity", "chatNotices", "chatDeleted"] },
  { id: "moderation", icon: "shield", name: t("Mods and streamers", "Mod ve yayıncı"), about: t("Frames, quick buttons", "Çerçeveler, hızlı düğmeler"), body: Moderation, keys: ["chatFrames", "modButtons", "modTimes", "streamerCards", "streamerFont", "streamerEventTime", "streamerHideViewers", "songLimit"] },
  { id: "filters", icon: "eyeOff", name: t("Filters", "Filtreler"), about: t("Highlight, mute, hide", "Vurgula, sustur, gizle"), body: Filters, keys: ["chatSound", "chatHideBots", "chatHideCommands"] },
  { id: "app", icon: "globe", name: t("App and connection", "Uygulama ve bağlantı"), about: t("Links, network, alerts", "Bağlantı, ağ, bildirim"), body: App, keys: ["kickLinksHere", "discord"] },
];

function reset({ id, name, keys }: (typeof SECTIONS)[number]) {
  const pick = (from: typeof DEFAULTS) => Object.fromEntries(keys.map((k) => [k, from[k]]));
  const before = { prefs: pick(prefs.get()), picture: picture.get(), notifications: notifications.get() };
  prefs.set(pick(DEFAULTS));
  if (id === "player") picture.set(PICTURE_DEFAULTS);
  if (id === "app") notifications.set(NOTIFICATION_DEFAULTS);
  toast(t(`${name}: back to defaults`, `${name}: varsayılana döndü`), {
    label: t("Undo", "Geri al"),
    run: () => {
      prefs.set(before.prefs);
      if (id === "player") picture.set(before.picture);
      if (id === "app") notifications.set(before.notifications);
    },
  }, 8000);
}

/** Beside the chat when it was opened from there, wherever the chat stands and however wide it is. */
function useBesideChat(anchor: DOMRect) {
  const [beside] = useState(() => {
    const chat = document.querySelector(".chat")?.getBoundingClientRect();
    return !!chat && anchor.left >= chat.left && anchor.right <= chat.right && anchor.top >= chat.top;
  });
  const side = usePref("chatSide");
  const width = usePref("chatWidth");
  const [rect, setRect] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!beside) return;
    const chat = document.querySelector(".chat")?.getBoundingClientRect();
    if (chat) setRect(new DOMRect(chat.left, chat.top + 16, chat.width, 0));
  }, [beside, side, width]);
  return rect;
}

function Hub({ go }: { go: (tab: SettingsTab) => void }) {
  return (
    <>
      <div className="set-tiles">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" data-section={s.id} onClick={() => go(s.id)}>
            <Icon name={s.icon} size={18} /><strong>{s.name}</strong><span>{s.about}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** A list of sections, and for each a panel of its own size. */
function Settings({ tab, anchor }: { tab: SettingsTab | null; anchor: DOMRect }) {
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const find = tab ? "" : q.trim().toLocaleLowerCase(locale);
  const section = SECTIONS.find((s) => s.id === tab);
  const chat = useBesideChat(anchor);
  const from = useRef<SettingsTab | null>(tab);
  useEffect(() => {
    const trigger = document.activeElement;
    return () => { if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    // The portal is hidden until Popover measures and positions it.
    const frame = requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(
      tab ? ".set-back" : from.current ? `[data-section="${from.current}"]` : ".tool-search input")?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [tab]);
  const go = (next: SettingsTab | null) => {
    from.current = next ?? tab;
    panels.set({ open: { type: "settings", tab: next, anchor } });
  };
  return (
    <Popover anchor={chat ?? anchor} side={chat ? "left" : "top"} onClose={closePanel} className={`settings set-${tab ?? "hub"}`} label={section?.name ?? t("Settings", "Ayarlar")}>
      <div className="set-main" ref={box}>
        <header className="panel-head">
          {section && <IconButton variant="glyph" icon="back" className="set-back" tip={t("All settings", "Tüm ayarlar")} onClick={() => go(null)} />}
          <h2>{section?.name ?? t("Settings", "Ayarlar")}</h2>
          {section && <button type="button" className="link" onClick={() => reset(section)}>{t("Reset", "Sıfırla")}</button>}
          <IconButton variant="glyph" icon="close" tip={t("Close settings", "Ayarları kapat")} tipKey="Esc" onClick={closePanel} />
        </header>
        {!section && (
          <label className="tool-search">
            <Icon name="search" size={15} />
            <input value={q} placeholder={t("Find a setting", "Ayar bul")} spellCheck={false} onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
        <div className="set-body" data-find={find ? "" : undefined} key={find ? "find" : tab ?? "hub"}>
          {section ? <section.body /> : find ? (
            <FieldSearch.Provider value={find}>
              {SECTIONS.map(({ id, body: Body }) => <Body key={id} />)}
              <p className="set-none">{t("No setting matches.", "Eşleşen ayar yok.")}</p>
            </FieldSearch.Provider>
          ) : <Hub go={go} />}
        </div>
        {!section && (
          <footer className="set-foot">
            <span className="tnum">KickFlex {appVersion}</span>
            <button type="button" className="link" onClick={() => (closePanel(), showWhatsNew())}>{t("What's new", "Yenilikler")}</button>
          </footer>
        )}
      </div>
    </Popover>
  );
}

export function PanelHost() {
  const open = useStore(panels, (s) => s.open);
  if (!open) return null;
  if (open.type === "sidebar") return null;
  if (open.type === "settings") return <Settings tab={open.tab} anchor={open.anchor} />;
  if (open.type === "moments") return <MomentsPanel anchor={open.anchor} />;
  if (open.type === "playerLook") return <PlayerLookPanel anchor={open.anchor} />;
  if (open.type === "player") return <PlayerPanel anchor={open.anchor} />;
  if (open.type === "recorder") return <Recorder anchor={open.anchor} />;
  if (open.type === "grabs") return <Grabs anchor={open.anchor} />;
  return <UserCard key={open.username} {...open} />;
}
