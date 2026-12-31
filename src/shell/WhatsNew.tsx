import { useEffect, useRef, useState } from "react";
import { Snow } from "../holiday/Snow";
import { WinterNight } from "../holiday/WinterNight";
import { SEASON } from "../lib/season";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { closeWhatsNew, NOTES, whatsNew, type Notes } from "../state/whatsNew";
import { Button, IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { NoteArt } from "./NoteArt";
import { showSettings } from "./panels";

const day = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });

function Dialog({ fresh }: { fresh: Notes[] }) {
  const el = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(NOTES.indexOf(fresh[0]));
  const notes = NOTES[at];
  const wish = notes.festive && SEASON;
  useEffect(() => { el.current!.showModal(); }, []);
  return (
    <dialog
      ref={el}
      className="whats-new"
      aria-labelledby="whats-new-title"
      onClose={closeWhatsNew}
      onClick={(e) => { if (e.target === e.currentTarget) el.current!.close(); }}
      // Space and the letters belong to the player otherwise.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <article key={at} tabIndex={-1} data-wish={wish ? "" : undefined} aria-labelledby="whats-new-title">
        {wish && (
          <div className="ny-wish">
            <WinterNight /><Snow per={4_200} />
            <p><strong>{t("Happy New Year", "Mutlu yıllar")}</strong>{t("I believe this is the year you make your dreams come true.", "Bu yıl hayallerini gerçekleştireceğine inanıyorum.")}</p>
          </div>
        )}
        <header>
          <h2 id="whats-new-title">{t(`What's new in ${notes.version}`, `${notes.version} ile gelenler`)}</h2>
          <time className="tnum" dateTime={notes.date}>{day(notes.date)}</time>
        </header>
        <ul>
          {notes.items.map((item) => (
            <li key={item.title}>
              {item.art ? <NoteArt name={item.art} /> : <Icon name={item.icon} size={20} />}
              <div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                {item.setup && <button type="button" className="link" onClick={() => { el.current!.close(); showSettings(item.setup!); }}>{t("Set it up", "Ayarla")}<Icon name="forward" size={12} /></button>}
              </div>
            </li>
          ))}
        </ul>
        <IconButton variant="glyph" icon="close" className="whats-new-close" aria-label={t("Close", "Kapat")} onClick={() => el.current!.close()} />
      </article>
      <footer>
        <div role="group" aria-label={t("Versions", "Sürümler")}>
          <IconButton variant="glyph" icon="back" aria-label={t("Older version", "Önceki sürüm")} disabled={at === NOTES.length - 1} onClick={() => setAt(at + 1)} />
          <span className="tnum" aria-live="polite">{notes.version}</span>
          <IconButton variant="glyph" icon="forward" aria-label={t("Newer version", "Sonraki sürüm")} disabled={!at} onClick={() => setAt(at - 1)} />
        </div>
        <Button variant="primary" autoFocus onClick={() => el.current!.close()}>{t("Got it", "Tamam")}</Button>
      </footer>
    </dialog>
  );
}

/** After an update, once: what it changed. Settings can bring it back. */
export function WhatsNewHost() {
  const fresh = useStore(whatsNew, (s) => s.open);
  return fresh.length ? <Dialog fresh={fresh} /> : null;
}
