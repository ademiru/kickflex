import { useCallback, useState } from "react";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { MAX_GOAL, reached, type Goal } from "../state/audience";
import type { Room } from "../state/chat";
import { prefs, usePref } from "../state/prefs";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { Sprite } from "./EventStrip";

const LOOT: Record<Goal["kind"], string> = { follows: "follow", subs: "sub", kicks: "kicks" };
const NAME: Record<Goal["kind"], string> = { follows: t("Follow goal", "Takip hedefi"), subs: t("Sub goal", "Abone hedefi"), kicks: t("KICKs goal", "KICKs hedefi") };
const START: Record<Goal["kind"], number> = { follows: 50, subs: 10, kicks: 1000 };
const CELLS = 12;

export function GoalEditor() {
  const goal = usePref("streamerGoal");
  const label = t("Session goal", "Oturum hedefi");
  const [draft, setDraft] = useState<string | null>(null);
  const set = (streamerGoal: Goal | null) => {
    setDraft(null);
    prefs.set({ streamerGoal });
  };
  return (
    <section className="goal-edit">
      <h3>{label}</h3>
      <div>
        <Segmented label={label} value={goal?.kind ?? "none"} onChange={(kind) => set(kind === "none" ? null : { kind, target: START[kind] })}
          options={[["none", t("None", "Yok")], ["follows", t("Follows", "Takip")], ["subs", t("Subs", "Abone")], ["kicks", "KICKs"]] as const} />
        {goal && <input className="tnum" inputMode="numeric" aria-label={t("Target", "Hedef sayı")} value={draft ?? String(goal.target)}
          onFocus={(e) => e.currentTarget.select()} onBlur={() => setDraft(null)}
          onChange={(e) => {
            const text = e.target.value.replace(/\D/g, "").slice(0, 7);
            setDraft(text);
            const target = Number(text);
            if (target > 0 && target <= MAX_GOAL) prefs.set({ streamerGoal: { ...goal, target } });
          }} />}
      </div>
    </section>
  );
}

/** At the end of the strip: how far the session has come, or the way to set a goal. */
export function GoalMeter({ room }: { room: Room }) {
  const goal = usePref("streamerGoal");
  const totals = useStore(room.events, (s) => s.totals);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const n = goal ? reached(totals, goal.kind) : 0;
  const done = !!goal && n >= goal.target;
  const full = goal ? Math.min(CELLS, Math.floor((n / goal.target) * CELLS)) : 0;
  return (
    <>
      <button type="button" className="goal" data-loot={goal ? LOOT[goal.kind] : undefined} data-done={done ? "" : undefined} aria-haspopup="dialog" aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        {goal ? (
          <>
            <Sprite />
            <span>{done ? t("Goal reached", "Hedef tamam") : NAME[goal.kind]}</span>
            <span className="goal-cells" aria-hidden="true">{Array.from({ length: CELLS }, (_, i) => <i key={i} data-on={i < full ? "" : undefined} />)}</span>
            <b className="tnum">{fmtInt(n)}<small> / {fmtInt(goal.target)}</small></b>
          </>
        ) : <><Icon name="plus" size={13} />{t("Set a goal", "Hedef koy")}</>}
      </button>
      {anchor && <Popover anchor={anchor} onClose={close} side="bottom" className="goal-pop" label={t("Session goal", "Oturum hedefi")}><GoalEditor /></Popover>}
    </>
  );
}
