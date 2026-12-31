import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, toApiError, type ApiError } from "../api/commands";
import type { Channel, ChannelAbout, ChannelPanel, PanelDraft, PicturePlace, Profile } from "../api/types";
import type { Shape } from "../lib/crop";
import { t } from "../lib/i18n";
import { fetchQuery, updateQueryData, useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { auth, handleSessionError, useMe } from "../state/auth";
import { channelEditor, type EditorPart } from "../state/channelEditor";
import { Avatar, Button, ErrorState, IconButton, Img, Skel } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { useArrange } from "../ui/useArrange";
import { CropBox } from "./CropBox";
import "./channelEditor.css";

const PARTS: [EditorPart, string, IconName][] = [
  ["pictures", t("Pictures", "Görseller"), "camera"],
  ["about", t("About you", "Hakkında"), "user"],
  ["panels", t("Panels", "Paneller"), "multi"],
];

const close = () => channelEditor.set({ open: null });
/** What went wrong, said inside the window: a notice below it would not be seen. */
const wrongOf = (e: unknown) => {
  const error = toApiError(e);
  if (error.kind === "unauthorized") handleSessionError(e, "");
  return error.kind === "unauthorized" ? t("Your session has ended. Sign in again.", "Oturumun kapandı. Yeniden giriş yap.")
    : error.kind === "network" ? t("No answer from Kick. Check on the channel page whether it was saved.", "Kick’ten yanıt gelmedi. Kaydedilip kaydedilmediğine kanal sayfandan bak.")
    : error.kind === "rateLimited" || error.kind === "blocked" ? t("Kick is not taking changes right now. Try again in a few minutes.", "Kick şu an değişiklik almıyor. Birkaç dakika sonra yeniden dene.")
    : t(`Kick did not accept this. ${error.message}`, `Kick bunu kabul etmedi. ${error.message}`);
};

type Note = { bad: boolean; text: string } | null;
const Says = ({ note }: { note: Note }) => note && <p className="ce-note" data-bad={note.bad ? "" : undefined} role={note.bad ? "alert" : "status"}><Icon name={note.bad ? "alert" : "check"} size={15} />{note.text}</p>;

// ---------------------------------------------------------------- pictures

/** The proportions and sizes Kick's own page cuts to. */
const SHAPES: Record<PicturePlace, Shape> = {
  avatar: { ratio: 1, min: 128, max: 1024 },
  banner: { ratio: 600 / 67, min: 1200, max: 3000 },
  offline: { ratio: 89 / 50, min: 320, max: 1920 },
};
const PLACES: Record<PicturePlace, { name: string; about: string }> = {
  avatar: { name: t("Profile picture", "Profil fotoğrafı"), about: t("Next to your name everywhere on Kick", "Kick’te adının yanında her yerde görünür") },
  banner: { name: t("Banner", "Banner"), about: t("Wide strip on your channel page, at least 1200 × 134", "Kanal sayfandaki geniş şerit, en az 1200 × 134") },
  offline: { name: t("Offline screen", "Yayın yok ekranı"), about: t("Shown in the player while you are not live", "Yayında değilken oynatıcının yerinde görünür") },
};

function Pictures({ ch }: { ch: Channel }) {
  const input = useRef<HTMLInputElement>(null);
  const place = useRef<PicturePlace>("avatar");
  const [cutting, setCutting] = useState<{ place: PicturePlace; file: File } | null>(null);
  const [over, setOver] = useState<PicturePlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const take = (to: PicturePlace, file: File | undefined) => {
    setOver(null);
    if (!file || busy) return;
    setNote(null);
    if (file.type.startsWith("image/")) setCutting({ place: to, file });
    else setNote({ bad: true, text: t("Choose a picture: PNG, JPEG or WebP.", "Bir resim seç: PNG, JPEG veya WebP.") });
  };
  const save = async (picture: Blob) => {
    if (!cutting) return;
    const to = cutting.place;
    setBusy(true);
    try {
      const url = await api.pictureSet(to, await api.pictureUpload(picture));
      // Shown at once; Kick may go on giving out the old one for a while.
      const shown = url ?? URL.createObjectURL(picture);
      updateQueryData<Channel>(`channel:${ch.slug}`, (c) => ({ ...c, ...(to === "avatar" ? { avatar: shown } : to === "banner" ? { banner: shown } : { offlineImage: shown }) }));
      if (to === "avatar") auth.set((s) => ({ me: s.me && { ...s.me, avatar: shown } }));
      setCutting(null);
      setNote({ bad: false, text: t(`${PLACES[to].name} changed`, `${PLACES[to].name} değişti`) });
    } catch (e) {
      setNote({ bad: true, text: wrongOf(e) });
    }
    setBusy(false);
  };
  const spot = (id: PicturePlace, picture: ReactNode) => (
    <section className="ce-spot" data-place={id}>
      {cutting?.place === id ? (
        <CropBox key={`${cutting.file.name}:${cutting.file.lastModified}`} file={cutting.file} shape={SHAPES[id]} round={id === "avatar"} busy={busy} onCancel={() => setCutting(null)} onApply={(b) => void save(b)} />
      ) : (
        <button type="button" className="ce-drop" data-over={over === id ? "" : undefined} disabled={busy} aria-label={t(`Change ${PLACES[id].name}`, `${PLACES[id].name}: değiştir`)}
          onClick={() => { place.current = id; input.current!.click(); }}
          onDragOver={(e) => { e.preventDefault(); setOver(id); }} onDragLeave={() => setOver(null)}
          onDrop={(e) => { e.preventDefault(); take(id, e.dataTransfer.files[0]); }}>
          {picture}
          <span className="ce-change"><Icon name="camera" size={16} /><b>{t("Change", "Değiştir")}</b></span>
        </button>
      )}
      <div className="ce-about"><h3>{PLACES[id].name}</h3><p>{PLACES[id].about}</p></div>
    </section>
  );
  return (
    <div className="ce-pictures">
      <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { take(place.current, e.target.files?.[0]); e.target.value = ""; }} />
      <Says note={note} />
      {spot("banner", <Img src={ch.banner} fallback={<span className="ce-empty">{t("No banner yet. Drop a picture here.", "Henüz banner yok. Buraya bir resim bırak.")}</span>} />)}
      <div className="ce-pair">
        {spot("avatar", <Avatar src={ch.avatar} name={ch.name} size={168} />)}
        {spot("offline", <Img src={ch.offlineImage} fallback={<span className="ce-empty">{t("Nothing chosen yet. Drop a picture here.", "Henüz seçilmedi. Buraya bir resim bırak.")}</span>} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- bio and accounts

const BIO = 500;
const ACCOUNTS: [key: string, name: string, icon: IconName, before: string][] = [
  ["instagram", "Instagram", "instagram", "instagram.com/"],
  ["twitter", "X", "xSocial", "x.com/"],
  ["youtube", "YouTube", "youtube", "youtube.com/"],
  ["tiktok", "TikTok", "tiktok", "tiktok.com/@"],
  ["discord", "Discord", "discord", "discord.gg/"],
  ["facebook", "Facebook", "facebook", "facebook.com/"],
];
const same = (a: Profile, b: Profile) => a.bio === b.bio && ACCOUNTS.every(([k]) => (a.socials[k] ?? "") === (b.socials[k] ?? ""));

function About({ ch, profile }: { ch: Channel; profile: Profile }) {
  const [kept, setKept] = useState(profile);
  const [now, setNow] = useState(profile);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const length = [...now.bio].length;
  const spaced = ACCOUNTS.find(([k]) => /\s/.test((now.socials[k] ?? "").trim()));
  const change = (next: Partial<Profile>) => { setNow({ ...now, ...next }); setNote(null); };
  const save = async () => {
    setBusy(true);
    try {
      await api.profileSet(now);
      setKept(now);
      updateQueryData<Channel>(`channel:${ch.slug}`, (c) => ({ ...c, bio: now.bio.trim() }));
      // The page's links come from Kick's own reading of the names.
      void fetchQuery(`channel:${ch.slug}`, () => api.channelGet(ch.slug)).catch(() => {});
      setNote({ bad: false, text: t("Saved", "Kaydedildi") });
    } catch (e) {
      setNote({ bad: true, text: wrongOf(e) });
    }
    setBusy(false);
  };
  return (
    <form className="ce-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="ce-field">
        <span><b>{t("Bio", "Biyografi")}</b><small className="tnum" data-over={length > BIO ? "" : undefined}>{length}/{BIO}</small></span>
        <textarea rows={5} value={now.bio} disabled={busy} placeholder={t("What do you stream, and when?", "Ne yayınlıyorsun, ne zaman yayındasın?")} onChange={(e) => change({ bio: e.target.value })} />
      </label>
      <fieldset disabled={busy}>
        <legend>{t("Social accounts", "Sosyal hesaplar")}</legend>
        {ACCOUNTS.map(([key, name, icon, before]) => (
          <label key={key} className="ce-account">
            <Icon name={icon} size={18} />
            <span>{before}</span>
            <input value={now.socials[key] ?? ""} spellCheck={false} autoComplete="off" maxLength={200} aria-label={name} placeholder={key === "discord" ? t("invite code", "davet kodu") : t("username", "kullanıcı adı")}
              onChange={(e) => change({ socials: { ...now.socials, [key]: e.target.value } })} />
          </label>
        ))}
      </fieldset>
      <footer>
        <Says note={spaced ? { bad: true, text: t(`${spaced[1]}: a username has no spaces.`, `${spaced[1]}: kullanıcı adında boşluk olmaz.`) } : note} />
        <Button disabled={busy || same(kept, now)} onClick={() => { setNow(kept); setNote(null); }}>{t("Undo", "Geri al")}</Button>
        <Button type="submit" variant="primary" disabled={busy || same(kept, now) || length > BIO || !!spaced}>{busy ? t("Saving…", "Kaydediliyor…") : t("Save", "Kaydet")}</Button>
      </footer>
    </form>
  );
}

function AboutPart({ ch }: { ch: Channel }) {
  // Read once on opening: a later refresh must not take away what is being written.
  const [read, setRead] = useState<{ profile?: Profile; error?: ApiError }>({});
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    api.profile().then((profile) => { if (here) setRead({ profile }); }, (e) => { if (here) setRead({ error: toApiError(e) }); });
    return () => { here = false; };
  }, [tries]);
  if (read.profile) return <About ch={ch} profile={read.profile} />;
  if (read.error) return <ErrorState error={read.error} onRetry={() => { setRead({}); setTries(tries + 1); }} />;
  return <div className="ce-form"><Skel h={130} r={10} /><Skel h={250} r={10} /></div>;
}

// ---------------------------------------------------------------- panels

const TITLE = 100;
const TEXT = 1000;
const PANELS = 30;
const MOVING = "image/gif";
const webAddress = (s: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s);

function PanelForm({ panel, slug, onDone, onCancel }: { panel: ChannelPanel | null; slug: string; onDone: (said: string) => void; onCancel: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(panel?.title ?? "");
  const [text, setText] = useState(panel?.description ?? "");
  const [link, setLink] = useState(panel?.link ?? "");
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);
  const image = picture?.url ?? (gone ? null : panel?.image ?? null);
  const badLink = link.trim() !== "" && !webAddress(link.trim());
  const empty = !title.trim() && !text.trim() && !image;
  const take = async (file: File | undefined) => {
    if (!file) return;
    const say = (text: string) => setNote({ bad: true, text });
    if (!["image/png", "image/jpeg", MOVING].includes(file.type)) return say(t("Choose a PNG, JPEG or GIF.", "PNG, JPEG veya GIF seç."));
    if (file.size > 4 * 1024 * 1024) return say(t("The picture must be under 4 MB.", "Resim 4 MB’tan küçük olmalı."));
    const size = await createImageBitmap(file).catch(() => null);
    if (!size) return say(t("This file could not be opened as a picture.", "Bu dosya resim olarak açılamadı."));
    if (size.width < 160) return say(t("The picture must be at least 160 pixels wide.", "Resim en az 160 piksel genişliğinde olmalı."));
    if (size.height > size.width * 2) return say(t("The picture can be at most twice as tall as it is wide.", "Resmin boyu eninin en fazla iki katı olabilir."));
    setNote(null);
    setPicture({ file, url: URL.createObjectURL(file) });
  };
  const save = async () => {
    setBusy(true);
    try {
      const upload = picture && await api.pictureUpload(picture.file, picture.file.type === MOVING);
      const draft: PanelDraft = { id: panel?.id ?? null, title, description: text, link: image ? link.trim() : panel?.image ? "" : link.trim(), picture: upload ? { kind: "new", upload } : gone ? { kind: "remove" } : { kind: "keep" } };
      await api.panelSave(slug, draft);
      onDone(panel ? t("Panel saved", "Panel kaydedildi") : t("Panel added", "Panel eklendi"));
    } catch (e) {
      setNote({ bad: true, text: wrongOf(e) });
      setBusy(false);
    }
  };
  return (
    <form className="ce-panel-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <input ref={input} type="file" hidden accept={`image/png,image/jpeg,${MOVING}`} onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="ce-panel-art">
        <button type="button" className="ce-drop" disabled={busy} aria-label={t("Choose a picture", "Resim seç")} onClick={() => input.current!.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void take(e.dataTransfer.files[0]); }}>
          {image ? <img src={image} alt="" /> : <span className="ce-empty"><Icon name="camera" size={20} />{t("Add a picture", "Resim ekle")}</span>}
        </button>
        {image && <Button icon="trash" disabled={busy} onClick={() => { setPicture(null); setGone(true); }}>{t("Remove picture", "Resmi kaldır")}</Button>}
      </div>
      <div className="ce-panel-text">
        <label className="ce-field"><span><b>{t("Title", "Başlık")}</b><small className="tnum">{title.length}/{TITLE}</small></span>
          <input autoFocus value={title} maxLength={TITLE} disabled={busy} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="ce-field"><span><b>{t("Link", "Bağlantı")}</b></span>
          <input value={link} disabled={busy} spellCheck={false} aria-invalid={badLink} placeholder="https://" onChange={(e) => setLink(e.target.value)} /></label>
        <label className="ce-field"><span><b>{t("Text", "Açıklama")}</b><small className="tnum">{text.length}/{TEXT}</small></span>
          <textarea rows={5} value={text} maxLength={TEXT} disabled={busy} onChange={(e) => setText(e.target.value)} /></label>
      </div>
      <footer>
        <Says note={badLink ? { bad: true, text: t("A link starts with https://", "Bağlantı https:// ile başlamalı") } : note} />
        <Button disabled={busy} onClick={onCancel}>{t("Cancel", "Vazgeç")}</Button>
        <Button type="submit" variant="primary" disabled={busy || badLink || empty}>{busy ? t("Saving…", "Kaydediliyor…") : t("Save", "Kaydet")}</Button>
      </footer>
    </form>
  );
}

function Panels({ ch, panels }: { ch: Channel; panels: ChannelPanel[] }) {
  const key = `about:${ch.slug}`;
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const put = (next: ChannelPanel[]) => updateQueryData<ChannelAbout>(key, (a) => ({ ...a, panels: next }));
  const again = () => fetchQuery(key, () => api.channelAbout(ch.slug)).catch(() => {});
  const arrange = useArrange(panels.map((p) => String(p.id)), (ids) => {
    const before = panels;
    put(ids.flatMap((id) => panels.filter((p) => String(p.id) === id)));
    setNote(null);
    setBusy(true);
    api.panelsOrder(ids.map(Number)).then(
      () => setNote({ bad: false, text: t("Order saved", "Sıra kaydedildi") }),
      (e) => { put(before); setNote({ bad: true, text: wrongOf(e) }); },
    ).finally(() => setBusy(false));
  }, { axis: "y" });
  const drop = async (id: number) => {
    setBusy(true);
    try {
      await api.panelDelete(id);
      put(panels.filter((p) => p.id !== id));
      setNote({ bad: false, text: t("Panel deleted", "Panel silindi") });
    } catch (e) {
      setNote({ bad: true, text: wrongOf(e) });
    }
    setAsking(null);
    setBusy(false);
  };
  if (editing !== null) {
    return <PanelForm slug={ch.slug} panel={editing === "new" ? null : panels.find((p) => p.id === editing) ?? null} onCancel={() => setEditing(null)}
      onDone={(text) => { setEditing(null); setNote({ bad: false, text }); void again(); }} />;
  }
  return (
    <div className="ce-panels">
      <header>
        <p>{panels.length > 1 ? t("Drag them into the order they should stand in on your page.", "Sürükleyip sayfanda durmalarını istediğin sıraya diz.") : t("Panels stand under About: rules, links, gear, a donation page.", "Paneller Hakkında’nın altında durur: kurallar, bağlantılar, ekipman, bağış sayfası.")}</p>
        <Button icon="plus" variant="primary" disabled={busy || panels.length >= PANELS} onClick={() => { setNote(null); setEditing("new"); }}>{t("Add a panel", "Panel ekle")}</Button>
      </header>
      <Says note={note} />
      <div ref={arrange.box} className="ce-list" role="list" aria-busy={busy}>
        {arrange.shown.map((id) => {
          const p = panels.find((x) => String(x.id) === id);
          if (!p) return null;
          const name = p.title || p.description.split("\n")[0] || p.link || t("Picture", "Resim");
          return (
            <div key={id} role="listitem" className="ce-row" {...arrange.piece(id)}>
              <button type="button" className="ce-grip" disabled={busy} aria-label={t(`Move ${name}`, `${name}: taşı`)} {...arrange.handle(id)}><Icon name="grip" size={16} /></button>
              <span className="ce-thumb">{p.image ? <Img src={p.image} /> : <Icon name="list" size={16} />}</span>
              <div><b>{name}</b>{p.title && (p.description || p.link) && <span>{p.description.split("\n")[0] || p.link}</span>}</div>
              {asking === p.id ? (
                <>
                  <Button disabled={busy} onClick={() => setAsking(null)}>{t("Keep", "Kalsın")}</Button>
                  <Button className="ce-delete" disabled={busy} onClick={() => void drop(p.id)}>{t("Delete", "Sil")}</Button>
                </>
              ) : (
                <>
                  <Button disabled={busy} onClick={() => setEditing(p.id)}>{t("Edit", "Düzenle")}</Button>
                  <IconButton variant="glyph" icon="trash" disabled={busy} aria-label={t(`Delete ${name}`, `${name}: sil`)} onClick={() => setAsking(p.id)} />
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PanelsPart({ ch }: { ch: Channel }) {
  const q = useQuery<ChannelAbout>(`about:${ch.slug}`, () => api.channelAbout(ch.slug), 0);
  if (q.data) return <Panels ch={ch} panels={q.data.panels} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  return <div className="ce-panels">{[1, 2, 3].map((i) => <Skel key={i} h={62} r={12} />)}</div>;
}

// ---------------------------------------------------------------- window

function Editor({ slug, part }: { slug: string; part: EditorPart }) {
  const el = useRef<HTMLDialogElement>(null);
  const q = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 60_000);
  useEffect(() => { el.current!.showModal(); }, []);
  const ch = q.data;
  return (
    <dialog ref={el} className="ce" aria-labelledby="ce-title" onClose={close}
      onPointerDown={(e) => { if (e.target === e.currentTarget) el.current!.close(); }}
      // Letters and Space belong to the player otherwise; a dropped file must not replace the app.
      onKeyDown={(e) => e.stopPropagation()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <nav>
        <h2 id="ce-title">{t("Edit channel", "Kanalı düzenle")}</h2>
        {PARTS.map(([id, name, icon]) => <button key={id} type="button" aria-current={part === id ? "page" : undefined} onClick={() => channelEditor.set({ open: id })}><Icon name={icon} size={18} />{name}</button>)}
        <p>{t("Changes go straight to your Kick channel.", "Değişiklikler doğrudan Kick kanalına işlenir.")}</p>
      </nav>
      <div className="ce-body" key={part}>
        <IconButton variant="glyph" icon="close" className="ce-close" aria-label={t("Close", "Kapat")} onClick={() => el.current!.close()} />
        <h3 className="ce-heading">{PARTS.find(([id]) => id === part)![1]}</h3>
        {ch ? (part === "pictures" ? <Pictures ch={ch} /> : part === "about" ? <AboutPart ch={ch} /> : <PanelsPart ch={ch} />)
          : q.error ? <ErrorState error={q.error} onRetry={q.reload} /> : <Skel h={260} r={12} />}
      </div>
    </dialog>
  );
}

export default function ChannelEditor() {
  const me = useMe();
  const part = useStore(channelEditor, (s) => s.open);
  return me && part ? <Editor slug={me.slug} part={part} /> : null;
}
