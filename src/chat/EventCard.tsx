import type { ReactNode } from "react";
import type { Activity } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { someone } from "./activity";
import "./eventCard.css";

function label(a: Activity): [string, string | null] {
  const n = fmtInt(a.amount ?? 0);
  switch (a.kind) {
    case "kicks": return [`${n} KICKs`, a.title || t("Sent KICKs", "KICKs gönderdi")];
    case "sub": return [t("NEW SUB", "YENİ ABONE"), t("Joined the channel", "Aramıza katıldı")];
    case "resub": return [t(`${n} MONTHS`, `${n}. AY`), t("Resubscribed", "Aboneliğini yeniledi")];
    case "gift": return [t(a.amount === 1 ? "1 SUB" : `${n} SUBS`, `${n} ABONELİK`),
      a.amount === 1 && a.names[0] ? t(`Gifted to @${a.names[0]}`, `@${a.names[0]} için hediye etti`)
        : t("Gifted to the community", "Topluluğa hediye etti")];
    case "raid": return a.amount ? [t(a.amount === 1 ? "1 VIEWER" : `${n} VIEWERS`, `${n} İZLEYİCİ`), t("Raided the channel", "Baskınla geldi")]
      : [t("RAID", "BASKIN"), t("Raided the channel", "Baskınla geldi")];
    case "reward": return [t("REDEEMED", "ÖDÜL ALDI"), a.title];
    case "follow": return a.user ? [t("FOLLOWED", "TAKİP ETTİ"), t("New follower", "Yeni takipçi")]
      : [t(a.amount === 1 ? "1 FOLLOWER" : `${n} FOLLOWERS`, `${n} TAKİPÇİ`), t("New followers", "Yeni takipçiler")];
  }
}

type Props = {
  activity: Activity;
  onUser: (anchor: HTMLButtonElement, username: string) => void;
  time?: string;
  children?: ReactNode;
};

export function EventCard({ activity, onUser, time, children }: Props) {
  const { kind, user } = activity;
  const [title, caption] = label(activity);
  return (
    <div className="event-card" data-kind={kind} data-spark={(user?.charCodeAt(0) ?? 0) % 2}>
      <div className="event-face">
        <span className="event-sprite" aria-hidden="true" />
        <div className="event-copy">
          {user ? <button type="button" dir="auto" onClick={(e) => onUser(e.currentTarget, user)}>{user}</button>
            : kind !== "follow" && <b>{someone}</b>}
          {" "}<strong>{title}</strong>
          {caption && <small dir="auto">{caption}</small>}
        </div>
        {time && <time className="tnum">{time}</time>}
        {children}
      </div>
    </div>
  );
}
