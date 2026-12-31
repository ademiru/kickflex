"use strict";
const $ = (s, from = document) => from.querySelector(s);
const $$ = (s, from = document) => [...from.querySelectorAll(s)];

// ---------------------------------------------------------------- language
// English lives in the page itself; Turkish here.
const TR = {
  title: "KickFlex: Kick, masaüstünde",
  skip: "Uygulamaya geç",
  h0: "KICK, masaüstünde",
  p0: "Yayınlar, sohbet, klipler ve geçmiş yayınlar tek pencerede; Kick'in sitesinde olmayan araçlarla birlikte. Ücretsiz, Windows için.",
  h1: "Geç mi kaldın? Baştan izle",
  p1: "Canlı yayını ilk dakikasından başlat, ileri geri sar, tek tıkla canlıya dön. Başka sayfalara geçince yayın köşede oynamayı sürdürür.",
  h2: "Altı yayın, tek ekran",
  p2: "Çoklu izleme altı yayına kadar birlikte oynatır. Hangisine tıklarsan ses ve sohbet ona geçer.",
  h3: "Sohbet coşar, yıldız düşer",
  p3: "Sohbet birden hızlanınca o an oynatıcıdaki yıldızın altında saklanır. Tıkla, yeniden izle.",
  h4: "Işığı kapat, sesi aç",
  p4: "Podcast modu görüntüyü bırakıp yalnızca yayıncının özgün kalitedeki sesini çalar. Küçük kart istersen masaüstünde yüzer.",
  h5: "Yayını sen mi açıyorsun?",
  p5: "Yayıncı modu sohbeti, takipleri, abonelikleri, şarkı isteklerini ve moderasyonu tek masada toplar. Panelleri istediğin gibi diz.",
  get: "İndir",
  newH: "0.3.6 ile gelenler",
  newYear: "KickFlex yılbaşına hazır", newYearP: "Kar, ağaç, gece yarısına geri sayan bir kulübe ve ucuna dokununca sallanan bir Noel Baba şapkası. Gece yarısı masaüstünde sessiz havai fişekler patlar.",
  newRec: "Doğrudan açılan kayıtlar", newRecP: "Kaliteyi ve ne zaman duracağını seç, düğmeye basmadan önceki 20 saniyeyi de al. Dosya normal bir MP4 olur.",
  newEdit: "Kanalını uygulamadan düzenle", newEditP: "Profil fotoğrafı, banner, yayın yok ekranı, biyografi, sosyal hesaplar ve Hakkında panelleri Kick açılmadan değişir.",
  newDesk: "Elinle taşıdığın masa", newDeskP: "Yayıncı panelini başlığından tut. Diğerleri kayarak yer açar ve nereye ineceğini gösterir.",
  past: "Sürüm sürüm bütün değişiklikler",
  insideH: "Uygulamanın içi",
  tabWatch: "Kanal", tabHome: "Ana sayfa", tabMulti: "Çoklu izleme", tabTheater: "Sinema", tabPodcast: "Podcast", tabProfile: "Kanal sayfası", tabStreamer: "Yayıncı modu",
  keysH: "Elin klavyede kalsın",
  keysP: "Bunlar izlerken çalışır. Burada da dene, tuşlar seni dinliyor.",
  kSearch: "Kanala, kategoriye veya komuta atla", kPop: "Görüntüyü diğer programların üstünde yüzdür", kPodcast: "Yalnızca ses, podcast modu", kTheater: "Sinema modu",
  kFrame: "O anki kareyi PNG olarak kaydet", kChat: "Sohbeti göster veya gizle", kMute: "Sesi kapat", kFull: "Tam ekran",
  moreH: "Kutudan bunlar da çıkıyor",
  gWatch: "İzle", gChat: "Sohbet et", gChannels: "Kanallar",
  m1: "Kaydet ve indir", m1d: "Canlı yayını kaydet, klipleri ve geçmiş yayınları dosya olarak sakla.",
  m2: "Kaldığın yerden sürdür", m2d: "Geçmiş yayınlar yerini hatırlar, o günkü sohbet de videoyla birlikte akar.",
  m3: "Sevdiğini bul", m3d: "Dile, izleyiciye, yayın süresine veya başlıktaki kelimelere göre süz. Küçük kanalların kendi rafı var.",
  m6: "Oynatıcı senin", m6d: "Zaman çizgisini taşı, rengini değiştir, görünen düğmeleri seç.",
  m4: "Sohbet senin kuralınla", m4d: "Kelimeleri ve kişileri vurgula ya da gizle. Her kanal için isim rengini ve rozetlerini seç.",
  m7: "Mesajını söyle", m7d: "Türkçe veya İngilizce konuş, metni konuşurken gör. Sesin bilgisayarından çıkmaz.",
  m5: "Tek tıkla moderasyon", m5d: "Sil, sustur, yasakla; yanlışsa Geri al. Mesajı bir dakikadan bir güne kadar sabitle.",
  m8: "Yazılanlarda ara", m8d: "Açık sohbette bir kelimeyi veya kişiyi bul.",
  m9: "Kenar çubuğunu kendin kur", m9d: "Sayfaları, sabitlediğin kanalları ve listeleri sürükleyip diz, kullanmadığını kaldır.",
  newSub: "Uygulamadan çıkmadan abone ol", newSubd: "Fiyatı, emote’ları ve rozetleri gör, KickFlex içinde Kick’in kendi formuyla öde.",
  newLinks: "Discord’daki Kick bağlantıları", newLinksd: "Ayarlardan açınca diğer programlardaki Kick bağlantıları burada açılır. Kalanlar tarayıcına gider.",
  m10: "Kick ödülleri", m10d: "Seviye, XP, izleme serisi, sandıklar, drop’lar ve kanal puanı tek yerde.",
  installH: "Yerleş",
  setupH: "Kurulum", setupP: "Önerilen bu. Yalnızca senin Windows hesabına kurulur, masaüstüne ve Başlat menüsüne kısayol ekler.",
  portableH: "Taşınabilir", portableP: "Tek dosya, kurulum yok. Kendini güncelleyebilmesi için yazma iznin olan bir klasörde tut.",
  f1: "64 bit Windows ve Microsoft'un WebView2'si gerekir; Windows 11'de hazır gelir.",
  f2: "Dosyalar hâlâ projenin eski adını taşıyor: RustyKick.",
  f3: "Windows sertifikasıyla imzalı değiller, bu yüzden SmartScreen ilk seferde uyarabilir. “Ek bilgi”ye, sonra “Yine de çalıştır”a bas.",
  f4: "İzlemek ve sohbeti okumak için hesap gerekmez. Giriş yaparsan oturumun bilgisayarında kalır.",
  foot: "KickFlex bağımsız bir projedir, Kick'in resmî uygulaması değildir.",
  guide: "Kılavuz", releases: "Sürümler", issues: "Sorun bildir",
  // Labels only a screen reader meets
  room: "Piksellerle çizilmiş, gece vakti bir yayıncı odası. Sayfayı kaydırdıkça canlanır.", tour: "Tur", screens: "Ekranlar", themes: "Tema",
};
const CAPTIONS = {
  watch: ["The stream with its glass controls, and chat beside it.", "Cam düğmeleriyle yayın, yanında sohbet."],
  home: ["The busiest streams play as you look around. Pick a theme:", "En çok izlenenler sen bakarken oynar. Bir tema seç:"],
  multiview: ["Four of six places taken. The green frame has the sound.", "Altı yerin dördü dolu. Ses, yeşil çerçeveli yayında."],
  theater: ["Only the picture and the chat. Press T to come here, Esc to leave.", "Yalnızca görüntü ve sohbet. T ile girilir, Esc ile çıkılır."],
  podcast: ["The picture is gone, the card plays on. Drag it anywhere.", "Görüntü gitti, kart çalmayı sürdürüyor. İstediğin yere sürükle."],
  profile: ["A channel's own page. The stream plays right in the cover.", "Kanalın kendi sayfası. Yayın doğrudan kapakta oynar."],
  streamer: ["Chat in large cards, the stream and chat's numbers on one desk.", "Büyük kartlarla sohbet, yayın görüntüsü ve sohbetin sayıları tek masada."],
};
/** The app's own seasons: decorations and the Christmas theme from mid-December to 10 January. */
const FESTIVE = ((at) => (at.getMonth() === 11 ? at.getDate() >= 15 : at.getMonth() === 0 && at.getDate() <= 10))(new Date());
/** The themes, each with its ground and its accent. */
const PAINTS = [["home", "Kick", "Kick", "#14191d", "#53fc18"], ["oled", "OLED", "OLED", "#000000", "#f5f5f6"], ["rust", "Rust", "Pas", "#291d17", "#f1a16d"], ["noel", "Christmas", "Noel", "#162b23", "#ffce6b"]]
  .filter(([id]) => FESTIVE || id !== "noel");
const EN = { title: document.title };
for (const el of $$("[data-t]")) EN[el.dataset.t] = el.textContent;
for (const el of $$("[data-t-label]")) EN[el.dataset.tLabel] = el.getAttribute("aria-label");

const asked = new URLSearchParams(location.search).get("lang");
let stored = null;
try { stored = localStorage.getItem("lang"); } catch {}
let language = [asked, stored].find((l) => l === "tr" || l === "en") ?? (navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en");

// ---------------------------------------------------------------- the room
const still = matchMedia("(prefers-reduced-motion: reduce)");
const room = new Scene($("#room")), floor = new Scene($("#floor"));
room.festive = floor.festive = FESTIVE;
const pictures = $$("[data-picture]").map((canvas) => new Picture(canvas));
const story = $(".story"), steps = $$(".steps article"), blocks = $(".blocks");
let step = 0, petted = false;

/** Whole screen pixels for every pixel of the drawing, and never less than the middle of the room. */
function fit() {
  const ratio = devicePixelRatio, wide = document.documentElement.clientWidth * ratio, high = innerHeight * ratio;
  const scale = Math.max(1, Math.min(Math.floor(wide / (wide < high ? 130 : 160)), Math.floor((high * (innerHeight < 620 ? 0.6 : 0.75)) / ROOM)));
  const columns = Math.ceil(wide / scale);
  const place = (scene, rows, oy) => {
    scene.resize(columns, rows, oy);
    scene.canvas.style.width = `${(columns * scale) / ratio}px`;
    scene.canvas.style.height = `${(rows * scale) / ratio}px`;
  };
  place(room, ROOM + 2, 0);
  place(floor, 46, ROOM - 46);
  paint();
}
function paint() {
  room.still = floor.still = still.matches;
  room.advance();
  if (still.matches) floor.tick = 40;
  floor.drawFloor(petted);
  for (const p of pictures) {
    if (still.matches) p.tick = 60;
    p.draw();
  }
}

for (let i = 0; i < steps.length; i++) {
  const b = document.createElement("button");
  b.type = "button";
  b.onclick = () => visit(i);
  blocks.append(b);
}
const next = Object.assign(document.createElement("button"), { type: "button", className: "next px", textContent: "↓" });
next.onclick = () => (step < steps.length - 1 ? visit(step + 1) : $("#inside").scrollIntoView({ behavior: still.matches ? "auto" : "smooth" }));
blocks.append(next);

const track = () => story.offsetHeight - innerHeight;
const visit = (i) => scrollTo({ top: story.offsetTop + (track() * i) / (steps.length - 1), behavior: still.matches ? "auto" : "smooth" });
function follow() {
  const at = Math.max(0, Math.min(1, (scrollY - story.offsetTop) / track()));
  const now = Math.round(at * (steps.length - 1));
  if (now === step && blocks.firstChild.dataset.past !== undefined) return;
  step = now;
  steps.forEach((el, i) => el.toggleAttribute("data-on", i === now));
  $$("button:not(.next)", blocks).forEach((b, i) => {
    b.toggleAttribute("data-past", i <= now);
    if (i === now) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  });
  room.go(now);
  if (still.matches) paint();
}
addEventListener("scroll", follow, { passive: true });
addEventListener("resize", fit);
still.addEventListener("change", paint);

// The setup window's own beat, only for the picture that can be seen.
const seen = new Set();
const watcher = new IntersectionObserver((list) => list.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))));
watcher.observe(room.canvas);
watcher.observe(floor.canvas);
for (const p of pictures) watcher.observe(p.canvas);
setInterval(() => {
  if (document.hidden || still.matches) return;
  if (seen.has(room.canvas)) room.advance();
  if (seen.has(floor.canvas)) floor.drawFloor(petted);
  for (const p of pictures)
    if (seen.has(p.canvas)) {
      p.tick++;
      p.draw();
    }
}, 80);
floor.canvas.addEventListener("pointermove", () => { petted = true; });
floor.canvas.addEventListener("pointerleave", () => { petted = false; });

// ---------------------------------------------------------------- the app's screens
const tabs = $$(".tab"), picture = $("#picture"), paints = $("#paints");
let shown = "watch", theme = "home";
/** Sharp screens and wide windows get the large picture, phones the small one. */
const address = (name) => `shots/${name}.${language}`;
function load(name) {
  picture.srcset = `${address(name)}.s.webp 1080w, ${address(name)}.webp 2160w`;
  picture.sizes = "(max-width: 1320px) 92vw, 1200px";
  picture.src = `${address(name)}.webp`;
}
for (const [id, , , ground, accent] of PAINTS) {
  const b = Object.assign(document.createElement("button"), { type: "button", className: "paint px" });
  b.dataset.paint = id;
  // Capitals follow the language: Kick and OLED are names, not Turkish words.
  if (id === "home" || id === "oled") b.lang = "en";
  b.style.setProperty("--ground-of", ground);
  b.style.setProperty("--accent-of", accent);
  b.onclick = () => { theme = id; show("home"); };
  paints.append(b);
}
function show(name) {
  shown = name;
  for (const tab of tabs) {
    const on = tab.dataset.shot === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on) $("#shot").setAttribute("aria-labelledby", tab.id);
  }
  const tr = language === "tr", caption = CAPTIONS[name][tr ? 1 : 0];
  load(name === "home" ? theme : name);
  picture.alt = caption.replace(/[.:]?[^.:]*:$/, ".");
  $("#caption").textContent = caption;
  paints.hidden = name !== "home";
  PAINTS.forEach(([id, en, own], i) => {
    paints.children[i].textContent = tr ? own : en;
    paints.children[i].setAttribute("aria-pressed", String(id === theme));
  });
}
tabs.forEach((tab, i) => {
  tab.onclick = () => show(tab.dataset.shot);
  tab.onkeydown = (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const target = tabs[(to + tabs.length) % tabs.length];
    target.focus();
    target.click();
  };
});

// ---------------------------------------------------------------- the keys
const caps = new Map($$("kbd").map((k) => [k.dataset.key, k]));
const lift = () => caps.forEach((k) => k.removeAttribute("data-down"));
addEventListener("keydown", (e) => {
  if (e.altKey || e.metaKey) return;
  const cap = caps.get((e.ctrlKey ? "ctrl+" : "") + e.key.toLowerCase());
  if (!cap) return;
  // The browser keeps its shortcuts unless the caps are on screen.
  const box = cap.getBoundingClientRect();
  if (box.bottom < 0 || box.top > innerHeight) return;
  if (e.ctrlKey) e.preventDefault();
  cap.setAttribute("data-down", "");
});
addEventListener("keyup", lift);
addEventListener("blur", lift);

// ---------------------------------------------------------------- what GitHub knows
let release = null;
function facts() {
  if (!release) return;
  $("#version").textContent = release.tag_name;
  $("#version").hidden = false;
  for (const el of $$("[data-size]")) {
    const file = release.assets.find((a) => a.name === el.dataset.size);
    if (file) el.textContent = `${(file.size / 1048576).toLocaleString(language, { maximumFractionDigits: 1 })} MB`;
  }
}
fetch("https://api.github.com/repos/ademiru/kickflex/releases/latest")
  .then((r) => (r.ok ? r.json() : null))
  .then((r) => { release = r; facts(); })
  .catch(() => {});

function speak() {
  const words = language === "tr" ? TR : EN, other = language === "tr" ? ["EN", "English", "en"] : ["TR", "Türkçe", "tr"];
  document.documentElement.lang = language;
  document.title = words.title;
  for (const el of $$("[data-t]")) el.textContent = words[el.dataset.t];
  for (const el of $$("[data-t-label]")) el.setAttribute("aria-label", words[el.dataset.tLabel]);
  const button = $("#language");
  button.textContent = other[0];
  button.setAttribute("aria-label", other[1]);
  button.lang = other[2];
  $("#guide").href = `https://github.com/ademiru/kickflex/blob/main/docs/GUIDE${language === "tr" ? ".tr" : ""}.md`;
  $$("button:not(.next)", blocks).forEach((b, i) => b.setAttribute("aria-label", words[`h${i}`]));
  next.setAttribute("aria-label", language === "tr" ? "Sonraki" : "Next");
  room.turkish = language === "tr";
  show(shown);
  facts();
  if (still.matches) paint();
}
$("#language").onclick = () => {
  language = language === "tr" ? "en" : "tr";
  try { localStorage.setItem("lang", language); } catch {}
  speak();
};

fit();
speak();
follow();
