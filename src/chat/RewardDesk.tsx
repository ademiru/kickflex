import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { api } from "../api/commands";
import type { ManagedReward, RewardDraft } from "../api/types";
import { inkOn } from "../lib/color";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { updateQueryData, useQuery } from "../lib/query";
import { Button, IconButton } from "../ui/common";
import { Switch } from "../ui/form";
import { Icon } from "../ui/Icon";
import { SureButton } from "./AskChat";
import { Loaded, Sheet, useChange } from "./CrewTools";
import "./rewards.css";

/** Kick's own limits. */
const NAME = 50, ABOUT = 200, MOST = 50, MAX_COST = 999_999_999;
const COSTS = [100, 500, 1000, 5000];
const COLORS = ["#00e701", "#00a3ff", "#7a5cff", "#d65cff", "#ff5c8a", "#ff4d4d", "#ff8a3d", "#ffc933", "#2fd6c3", "#c7d0da"];
const BLANK: RewardDraft = { title: "", about: "", cost: 100, color: COLORS[0], enabled: true, asks: false, instant: false };
const IDEAS: RewardDraft[] = [
  { ...BLANK, title: t("Drink water", "Su iç"), about: t("I take a sip on stream.", "Yayında bir yudum su içerim."), color: "#00a3ff", instant: true },
  { ...BLANK, title: t("Song request", "Şarkı iste"), about: t("Write the song or paste its link.", "Şarkının adını veya bağlantısını yaz."), cost: 500, color: "#ff5c8a", asks: true },
  { ...BLANK, title: t("Say hello to me", "Bana selam ver"), about: t("I say your name on stream.", "Yayında adını söylerim."), cost: 300, color: "#ffc933" },
  { ...BLANK, title: t("Ask a question", "Soru sor"), about: t("I answer it on stream.", "Yayında cevaplarım."), cost: 750, color: "#7a5cff", asks: true },
  { ...BLANK, title: t("Pick the next game", "Sıradaki oyunu seç"), about: t("Write the game you want.", "Oynamamı istediğin oyunu yaz."), cost: 5000, color: "#ff8a3d", asks: true },
];

type Open = { id: string | null; draft: RewardDraft };
/** What was being written, by channel: another page of the panel must not lose it. */
const unfinished = new Map<string, Open>();
const toDraft = (r: ManagedReward): RewardDraft => ({ title: r.title, about: r.about, cost: r.cost, color: r.color ?? COLORS[0], enabled: r.enabled, asks: r.asks, instant: r.instant });
const points = (n: number) => t(`${fmtInt(n)} points`, `${fmtInt(n)} puan`);
const length = (s: string) => [...s.trim()].length;
const paint = (color: string | null) => ({ "--tile": color ?? "var(--s4)", "--tile-ink": inkOn(color) ?? "var(--t2)" }) as CSSProperties;

function Line({ name, hint, on, onChange }: { name: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return <div className="rw-line"><div><b>{name}</b><small>{hint}</small></div><Switch on={on} label={name} onChange={onChange} /></div>;
}

function Editor({ slug, open, onDraft, onClose, onSaved }: { slug: string; open: Open; onDraft: (d: RewardDraft) => void; onClose: () => void; onSaved: () => void }) {
  const id = useId();
  const name = useRef<HTMLInputElement>(null);
  const key = `managedRewards:${slug}`;
  const { busy, change } = useChange(key);
  const d = open.draft;
  const set = (part: Partial<RewardDraft>) => onDraft({ ...d, ...part });
  const problem = !d.title.trim() ? t("Give it a name", "Bir ad ver") : length(d.title) > NAME ? t("The name is too long", "Ad çok uzun")
    : length(d.about) > ABOUT ? t("The description is too long", "Açıklama çok uzun") : d.cost < 1 || d.cost > MAX_COST ? t("Set a cost", "Puanını gir") : null;
  useEffect(() => { if (!open.id) name.current?.focus({ preventScroll: true }); }, [open.id]);
  const save = async () => {
    if (problem || busy !== null) return;
    const ok = await change("save", () => api.saveReward(slug, open.id, { ...d, title: d.title.trim(), about: d.about.trim() }), t("Couldn't save the reward", "Ödül kaydedilemedi"));
    if (!ok) return;
    if (open.id) updateQueryData<ManagedReward[]>(key, (all) => all.map((r) => (r.id === open.id ? { ...r, ...d } : r)));
    onSaved();
  };
  const remove = async () => {
    const gone = open.id!;
    if (!await change("delete", () => api.deleteReward(slug, gone), t("Couldn't delete the reward", "Ödül silinemedi"))) return;
    updateQueryData<ManagedReward[]>(key, (all) => all.filter((r) => r.id !== gone));
    onClose();
  };
  return (
    <form className="ctl-page rw-editor" aria-busy={busy !== null} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="ctl-scroll crew">
        <header className="rw-head"><IconButton icon="back" variant="glyph" tip={t("All rewards", "Tüm ödüller")} onClick={onClose} /><h3 className="crew-title">{open.id ? t("Edit reward", "Ödülü düzenle") : t("New reward", "Yeni ödül")}</h3></header>
        <figure className="rw-preview" style={paint(d.color)}>
          <div><Icon name={d.asks ? "chat" : "gift"} size={26} /><b className="tnum">{fmtInt(d.cost)}</b></div>
          <figcaption><strong dir="auto">{d.title.trim() || t("Name of the reward", "Ödülün adı")}</strong><span dir="auto">{d.about.trim() || t("Viewers see it like this", "İzleyiciler böyle görür")}</span></figcaption>
        </figure>
        <div className="rw-field">
          <label htmlFor={`${id}-n`}>{t("Name", "Ad")}<small className="tnum" data-over={length(d.title) > NAME ? "" : undefined}>{length(d.title)}/{NAME}</small></label>
          <input ref={name} id={`${id}-n`} dir="auto" value={d.title} autoComplete="off" spellCheck={false} placeholder={t("Drink water", "Su iç")} onChange={(e) => set({ title: e.target.value })} />
        </div>
        <div className="rw-field">
          <label htmlFor={`${id}-a`}>{t("Description", "Açıklama")}<small className="tnum" data-over={length(d.about) > ABOUT ? "" : undefined}>{length(d.about)}/{ABOUT}</small></label>
          <textarea id={`${id}-a`} dir="auto" rows={2} value={d.about} placeholder={t("What happens when it's taken", "Alınınca ne olacağını yaz")} onChange={(e) => set({ about: e.target.value.replace(/[\r\n]+/g, " ") })} />
        </div>
        <div className="rw-field">
          <label htmlFor={`${id}-c`}>{t("Cost in points", "Kaç puan")}</label>
          <div className="rw-cost">
            <input id={`${id}-c`} className="tnum" inputMode="numeric" autoComplete="off" value={d.cost || ""} onChange={(e) => set({ cost: Math.min(MAX_COST, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
            {COSTS.map((n) => <button key={n} type="button" className="tnum" aria-pressed={d.cost === n} onClick={() => set({ cost: n })}>{fmtInt(n)}</button>)}
          </div>
        </div>
        <div className="rw-field">
          <span>{t("Color", "Renk")}</span>
          <div className="rw-colors" role="group" aria-label={t("Color", "Renk")}>
            {COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={d.color.toLowerCase() === c} style={paint(c)} onClick={() => set({ color: c })}><Icon name="check" size={14} /></button>)}
            <label data-tip={t("Your own color", "Kendi rengin")} data-own={COLORS.includes(d.color.toLowerCase()) ? undefined : ""} style={paint(d.color)}><Icon name="pencil" size={14} /><input type="color" value={d.color} aria-label={t("Your own color", "Kendi rengin")} onChange={(e) => set({ color: e.target.value })} /></label>
          </div>
        </div>
        <div>
          <Line name={t("Viewer writes something", "İzleyici yazı yazsın")} hint={t("A song, a question or a name comes with the request.", "Talep şarkı, soru veya isimle birlikte gelir.")} on={d.asks} onChange={(asks) => set({ asks })} />
          <Line name={t("No approval needed", "Onay beklemesin")} hint={t("It counts at once and never waits in your requests.", "Hemen geçerli olur, talep listene düşmez.")} on={d.instant} onChange={(instant) => set({ instant })} />
          <Line name={t("Show to viewers", "İzleyicilere göster")} hint={t("Turned off, only your team sees it.", "Kapalıyken yalnızca ekibin görür.")} on={d.enabled} onChange={(enabled) => set({ enabled })} />
        </div>
      </div>
      <footer className="rw-foot">
        {open.id ? <SureButton name={t("Delete", "Sil")} sure={t("Delete for good?", "Kalıcı silinsin mi?")} disabled={busy !== null} onSure={() => void remove()} /> : <Button disabled={busy !== null} onClick={onClose}>{t("Cancel", "Vazgeç")}</Button>}
        <small>{d.title && problem}</small>
        <Button type="submit" variant="primary" disabled={!!problem || busy !== null}>{busy === "save" ? t("Saving", "Kaydediliyor") : open.id ? t("Save", "Kaydet") : t("Create", "Oluştur")}</Button>
      </footer>
    </form>
  );
}

/** Whether viewers earn points at all; shown only where Kick tells. */
function PointsSwitch({ slug }: { slug: string }) {
  const key = `pointsOn:${slug}`;
  const { data } = useQuery<boolean | null>(key, () => api.pointsOn(slug), 60_000);
  const { busy, change } = useChange(key);
  if (typeof data !== "boolean") return null;
  return <Line name={t("Channel points", "Kanal puanları")} hint={data ? t("Viewers earn points as they watch.", "İzleyiciler izledikçe puan kazanıyor.") : t("Nobody earns points now.", "Şu an kimse puan kazanmıyor.")} on={data} onChange={(on) => {
    if (busy !== null) return;
    updateQueryData<boolean | null>(key, () => on);
    void change("points", () => api.setPoints(slug, on), t("Couldn't change channel points", "Kanal puanları değiştirilemedi"));
  }} />;
}

/** Everything about a channel's rewards: make, change, pause and delete them. */
export function RewardDesk({ slug }: { slug: string }) {
  const key = `managedRewards:${slug}`;
  const query = useQuery<ManagedReward[]>(key, () => api.managedRewards(slug), 15_000);
  const { busy, change } = useChange(key);
  const [open, setOpen] = useState<Open | null>(() => unfinished.get(slug) ?? null);
  /** What the list held before the last save: the one missing from it is new. */
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null);
  const show = (next: Open | null) => {
    if (next) unfinished.set(slug, next);
    else unfinished.delete(slug);
    setOpen(next);
  };
  const list = query.data;
  if (open) return <Editor slug={slug} open={open} onDraft={(draft) => show({ ...open, draft })} onClose={() => show(null)} onSaved={() => {
    setBefore(new Set(list?.map((r) => r.id)));
    show(null);
  }} />;
  const full = !!list && list.length >= MOST;
  const has = new Set(list?.map((r) => r.title.toLocaleLowerCase("tr")));
  const ideas = IDEAS.filter((i) => !has.has(i.title.toLocaleLowerCase("tr")));
  return (
    <Sheet title={t("Rewards", "Ödüller")} side={list && <Button variant="primary" icon="plus" disabled={full} onClick={() => show({ id: null, draft: BLANK })}>{t("New reward", "Yeni ödül")}</Button>}>
      <PointsSwitch slug={slug} />
      {full && <p className="ctl-note">{t(`Kick allows ${MOST} rewards. Delete one to add another.`, `Kick en çok ${MOST} ödüle izin verir. Yenisi için birini sil.`)}</p>}
      <Loaded query={query} empty={t("No rewards yet. Start from one of these or make your own.", "Henüz ödül yok. Aşağıdakilerden biriyle başla veya kendin oluştur.")}>{(all) => (
        <ul className="crew-list crew-wide">{all.map((r) => (
          <li key={r.id} className="rw-row" data-off={!r.enabled || r.paused ? "" : undefined} data-fresh={before && !before.has(r.id) ? "" : undefined}>
            <button type="button" aria-label={t(`Edit ${r.title}`, `${r.title} ödülünü düzenle`)} onClick={() => show({ id: r.id, draft: toDraft(r) })}>
              <span className="rw-tile" style={paint(r.enabled && !r.paused ? r.color : null)}><Icon name={r.asks ? "chat" : "gift"} size={18} /></span>
              <span className="crew-who"><b dir="auto">{r.title}</b><small className="tnum">{points(r.cost)}{!r.enabled ? ` · ${t("Hidden", "Gizli")}` : r.paused ? ` · ${t("Paused", "Duraklatıldı")}` : ""}</small></span>
            </button>
            {r.enabled && <Switch on={!r.paused} label={t(`Accept ${r.title}`, `${r.title} alınsın`)} onChange={(on) => {
              if (busy !== null) return;
              updateQueryData<ManagedReward[]>(key, (rows) => rows.map((x) => (x.id === r.id ? { ...x, paused: !on } : x)));
              void change(r.id, () => api.pauseReward(slug, r.id, !on), t("Couldn't change the reward", "Ödül değiştirilemedi"));
            }} />}
          </li>
        ))}</ul>
      )}</Loaded>
      {list && !full && ideas.length > 0 && (
        <>
          <h4>{t("Ready ideas", "Hazır fikirler")}</h4>
          <div className="rw-ideas">{ideas.map((i) => <button key={i.title} type="button" onClick={() => show({ id: null, draft: i })}><Icon name="plus" size={14} />{i.title}<small className="tnum">{fmtInt(i.cost)}</small></button>)}</div>
        </>
      )}
    </Sheet>
  );
}
