import { memo, useEffect, useState } from "react";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useRoom, type ModRow } from "../state/chat";
import { activeRestriction } from "../state/chatLog";
import { Segmented, Switch } from "../ui/form";
import { Icon } from "../ui/Icon";
import { ModLine } from "./Message";
import "./modHistory.css";

const HistoryLine = memo(ModLine);
const PAGE = 20;
const TYPES = [
  ["all", t("All", "Hepsi")],
  ["timeout", t("Timeout", "Susturma")],
  ["ban", t("Ban", "Yasak")],
  ["unban", t("Lifted", "Kaldırma")],
] as const;
const searchLabel = t("Viewer, moderator or reason", "İzleyici, moderatör veya gerekçe");
const activeLabel = t("Active only", "Yalnızca etkin olanlar");
const fold = (text: string) => text.toLowerCase().replace(/i\u0307|ı/g, "i");

export const ModHistory = memo(function ModHistory({ slug }: { slug: string }) {
  const { log, logVersion } = useRoom();
  useStore(logVersion, (s) => s.actions);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(false);
  const [type, setType] = useState<"all" | ModRow["action"]>("all");
  const [limit, setLimit] = useState(PAGE);
  const [tick, setTick] = useState(0);
  const q = fold(query.trim().replace(/^@/, ""));
  const now = Date.now();
  const shown: ModRow[] = [];
  let matches = 0;
  let next = Infinity;
  for (const row of log.actions) {
    if (type !== "all" && row.action !== type) continue;
    if (active && !activeRestriction(row, now)) continue;
    if (q && !fold(row.user).includes(q)
      && !(row.moderator && fold(row.moderator).includes(q))
      && !(row.reason && fold(row.reason).includes(q))) continue;
    if (active && row.until != null) next = Math.min(next, row.until);
    if (matches < limit) shown.push(row);
    matches++;
  }

  // Countdown text ticks inside ModLine. Refilter only at the next expiry, even below the fold.
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const delay = Math.min(2_147_483_647, Math.max(1, next - Date.now()));
    const id = window.setTimeout(() => setTick((v) => v + 1), delay);
    return () => window.clearTimeout(id);
  }, [next, tick]);

  const heading = t("Moderation history", "İşlem geçmişi");
  return (
    <section className="mod-log" aria-label={heading}>
      <h3 className="tool-head">
        {heading}
        <span role="status" className="tnum">{fmtInt(matches)}{matches !== log.actions.length && ` / ${fmtInt(log.actions.length)}`}</span>
      </h3>
      {!log.actions.length ? <p className="field-hint">{t("No actions since you joined.", "Katıldığından beri işlem yapılmadı.")}</p> : <>
        <label className="tool-search">
          <Icon name="search" size={14} />
          <input type="search" aria-label={searchLabel} placeholder={searchLabel} spellCheck={false} value={query}
            onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        </label>
        <div className="history-active">
          {activeLabel}
          <Switch label={activeLabel} on={active} onChange={(on) => {
            if (on && type === "unban") setType("all");
            setActive(on);
            setLimit(PAGE);
          }} />
        </div>
        <Segmented label={t("Action type", "İşlem türü")} options={TYPES} value={type} onChange={(value) => {
          if (value === "unban") setActive(false);
          setType(value);
          setLimit(PAGE);
        }} />
        {!matches && <p className="field-hint">
          {active && !q && type === "all" ? t("No active restrictions in this history.", "Bu geçmişte etkin kısıtlama yok.")
            : t("No matches. Try another name, reason or filter.", "Eşleşme yok. Başka bir ad, gerekçe veya süzgeç dene.")}
        </p>}
        {shown.map((row) => <HistoryLine key={row.id} row={row} slug={slug} detailed />)}
        {matches > limit && <button type="button" className="btn btn-secondary" onClick={() => setLimit(limit + PAGE)}>
          {t("Show more", "Daha fazla göster")} ({fmtInt(matches - limit)})
        </button>}
      </>}
    </section>
  );
});
