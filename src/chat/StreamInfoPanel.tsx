import { useEffect, useId, useState } from "react";
import { api } from "../api/commands";
import type { Category, Channel, SearchResult, StreamInfo } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { invalidate, updateQueryData, useQuery } from "../lib/query";
import { handleSessionError } from "../state/auth";
import { toast } from "../state/toasts";
import { Button, ErrorState, IconButton, Img, Skel } from "../ui/common";
import { Switch } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { AdBreak } from "./AdBreak";
import "./studio.css";

const MAX_TITLE = 140;
const heading = t("Stream info", "Yayın bilgisi");
const lengthOf = (s: string) => [...s].length;

function CategoryField({ value, onChange }: { value: Category | null; onChange: (c: Category) => void }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [asked, setAsked] = useState("");
  const [at, setAt] = useState(0);
  const query = text?.trim() ?? "";
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  const { data, error } = useQuery<SearchResult>(asked ? `search:${asked}` : null, () => api.search(asked), 60_000);
  const found = query && asked === query ? data?.categories.slice(0, 6) : undefined;
  const pick = (c: Category) => {
    onChange(c);
    setText(null);
  };
  return (
    <div className="si-category">
      <label htmlFor={id}>{t("Category", "Kategori")}</label>
      <div className="si-box">
        {text === null && value && <Img src={value.thumbnail} className="si-cover" />}
        <input id={id} role="combobox" aria-expanded={!!query} aria-controls={`${id}-list`} aria-autocomplete="list" spellCheck={false} autoComplete="off"
          aria-activedescendant={found?.[at] && `${id}-${at}`}
          value={text ?? value?.name ?? ""} placeholder={t("Search categories", "Kategori ara")}
          onFocus={(e) => e.currentTarget.select()} onBlur={() => setText(null)}
          onChange={(e) => { setText(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (!found?.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setAt((at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(found[at]);
            }
          }} />
      </div>
      {query && (
        <ul id={`${id}-list`} role="listbox" aria-label={t("Categories", "Kategoriler")}>
          {found?.map((c, i) => (
            <li key={c.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); pick(c); }} onPointerMove={() => setAt(i)}>
              <Img src={c.thumbnail} className="si-cover" />{c.name}
            </li>
          ))}
          {!found?.length && <li className="si-none">{found ? t("No category by that name", "Bu adda kategori yok") : error ? t("Couldn't search", "Aranamadı") : t("Searching", "Aranıyor")}</li>}
        </ul>
      )}
    </div>
  );
}

function Form({ slug, info, onClose }: { slug: string; info: StreamInfo; onClose: () => void }) {
  const id = useId();
  const [title, setTitle] = useState(info.title);
  const [category, setCategory] = useState(info.category);
  const [mature, setMature] = useState(info.mature);
  const [saving, setSaving] = useState(false);
  const length = lengthOf(title.trim());
  const change = {
    ...(title.trim() !== info.title && { title: title.trim() }),
    ...(category && category.id !== info.category?.id && { categoryId: category.id }),
    ...(mature !== info.mature && { mature }),
  };
  const ready = !saving && Object.keys(change).length > 0 && (change.title === undefined || (length > 0 && length <= MAX_TITLE));

  const save = async () => {
    if (!ready) return;
    setSaving(true);
    try {
      const now = await api.setStreamInfo(slug, change);
      updateQueryData<StreamInfo>(`streamInfo:${slug}`, () => now);
      updateQueryData<Channel>(`channel:${slug}`, (ch) => ch.live
        ? { ...ch, live: { ...ch.live, title: now.title, category: now.category ?? ch.live.category, mature: now.mature } } : ch);
      toast(t("Stream info saved", "Yayın bilgisi kaydedildi"));
      onClose();
    } catch (e) {
      handleSessionError(e, t("Couldn't save", "Kaydedilemedi"));
      // The answer may have been lost after Kick took it: show what is really there.
      invalidate(`streamInfo:${slug}`);
      setSaving(false);
    }
  };
  return (
    <form className="si-form" aria-busy={saving} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div>
        <label htmlFor={id}>{t("Title", "Başlık")}<span className="tnum" data-over={length > MAX_TITLE ? "" : undefined}>{length}/{MAX_TITLE}</span></label>
        <textarea id={id} rows={2} dir="auto" value={title} onChange={(e) => setTitle(e.target.value.replace(/[\r\n]+/g, " "))}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void save();
          }} />
      </div>
      <CategoryField value={category} onChange={setCategory} />
      <div className="si-line"><span>{t("Mature content", "Yetişkin içeriği")}</span><Switch on={mature} label={t("Mature content", "Yetişkin içeriği")} onChange={setMature} /></div>
      <Button type="submit" variant="primary" disabled={!ready}>{saving ? t("Saving", "Kaydediliyor") : t("Save", "Kaydet")}</Button>
    </form>
  );
}

function Owner({ slug, live }: { slug: string; live: boolean }) {
  const { data, error } = useQuery<number>(`subs:${slug}`, () => api.subscriberCount(slug), 60_000);
  return (
    <>
      <section className="si-line"><span><Icon name="star" size={16} />{t("Active subscribers", "Aktif abone")}</span>
        <b className="tnum">{data !== undefined ? fmtInt(data) : error ? t("Unknown", "Alınamadı") : "…"}</b></section>
      <section><h3>{t("Ad break", "Reklam arası")}</h3><AdBreak slug={slug} live={live} /></section>
    </>
  );
}

/** The dashboard's everyday controls. The last two are the owner's: Kick has them for one's own channel only. */
export function StreamInfoPanel({ ch, owner, anchor, onClose }: { ch: Channel; owner: boolean; anchor: HTMLElement; onClose: () => void }) {
  const { data, error, reload } = useQuery<StreamInfo>(`streamInfo:${ch.slug}`, () => api.streamInfo(ch.slug), 10_000);
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="stream-info" label={heading}>
      <header><h2>{heading}</h2><IconButton icon="x" variant="glyph" tip={t("Close", "Kapat")} onClick={onClose} /></header>
      <div className="si-body">
        {data ? <Form slug={ch.slug} info={data} onClose={onClose} /> : error ? <ErrorState compact error={error} onRetry={reload} />
          : <div className="si-form"><Skel h={58} r={8} /><Skel h={38} r={8} /></div>}
        {owner && <Owner slug={ch.slug} live={!!ch.live} />}
      </div>
    </Popover>
  );
}
