import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import { newYear, SEASON, split } from "../lib/season";
import { prefs, usePref } from "../state/prefs";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import { Scenery } from "./art";
import { Snow } from "./Snow";

export const useHoliday = () => usePref("holiday") && SEASON;

export const holidayLabel = t("New Year decorations", "Yılbaşı süsleri");

function putAway() {
  prefs.set({ holiday: false });
  toast(t("Decorations are off. Bring them back in Settings → Appearance.", "Süsler kapatıldı. Ayarlar → Görünüm’den geri açabilirsin."),
    { label: t("Undo", "Geri al"), run: () => prefs.set({ holiday: true }) }, 8000);
}

/** The view above Home, with the time left to midnight. */
export function NewYearScene() {
  const [now, setNow] = useState(() => new Date());
  const { year, left } = newYear(now);
  useEffect(() => {
    if (!left) return;
    const id = window.setTimeout(() => setNow(new Date()), 1000 - (Date.now() % 1000) + 5);
    return () => window.clearTimeout(id);
  }, [now, left]);
  const [days, ...rest] = split(left);
  const units = [t("h", "sa"), t("min", "dk"), t("s", "sn")];
  return (
    <section className="ny-scene" aria-label={left ? t(`Countdown to ${year}`, `${year} için geri sayım`) : t("Happy New Year", "Mutlu yıllar")}>
      <Scenery />
      <Snow per={3_200} />
      <div className="ny-words">
        {left ? <>
          <p>{t(`Until ${year}`, `${year}’ye kalan`)}</p>
          <strong className="tnum" role="timer" aria-live="off">
            {days > 0 && <span>{days}<small>{t("d", "gün")}</small></span>}
            {rest.map((v, i) => <span key={i}>{String(v).padStart(2, "0")}<small>{units[i]}</small></span>)}
          </strong>
        </> : <>
          <p>{t("Welcome,", "Hoş geldin,")} {year}</p>
          <strong>{t("Happy New Year", "Mutlu yıllar")}</strong>
        </>}
      </div>
      <IconButton variant="glyph" icon="close" className="ny-close" tip={t("Put the decorations away", "Süsleri kaldır")} onClick={putAway} />
    </section>
  );
}
