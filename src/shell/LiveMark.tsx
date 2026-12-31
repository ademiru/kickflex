import { fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { useNow } from "../ui/common";
import { usePlayer, type SlotName } from "../state/player";
import { usePref } from "../state/prefs";

/** Whether the picture in this slot is the broadcast's newest moment and the mark is wanted. */
export function useLiveMark(slot: SlotName) {
  const atLive = usePlayer((s) => s.slot === slot && s.source?.kind === "live" && s.phase === "playing" && s.intent && !s.behindLive);
  return !usePref("playerHidden").includes("liveBadge") && atLive;
}

/** A signal going out from a red core; the waves only move while the mark can be seen. */
function Signal() {
  return (
    <svg className="live-signal" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="9" cy="9" r="2.3" stroke="none" />
      <path d="M5.6 5.6a4.8 4.8 0 0 0 0 6.8M12.4 5.6a4.8 4.8 0 0 1 0 6.8" />
      <path d="M3.1 3.1a8.3 8.3 0 0 0 0 11.8M14.9 3.1a8.3 8.3 0 0 1 0 11.8" />
    </svg>
  );
}

function OnAirTime({ start }: { start: number }) {
  const now = useNow(1000);
  return <span className="live-mark-time tnum">{fmtClock((now - start) / 1000)}</span>;
}

/** `start`: also counts how long the stream has been on. */
export function LiveMark({ start }: { start?: string }) {
  const at = start ? Date.parse(start) : NaN;
  return (
    <span className="live-mark">
      <Signal />
      <b>{t("LIVE", "CANLI")}</b>
      {!Number.isNaN(at) && <OnAirTime start={at} />}
    </span>
  );
}
