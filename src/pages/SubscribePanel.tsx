import { api } from "../api/commands";
import type { Channel, ChannelPlans, EmoteSet, Price } from "../api/types";
import { useStanding } from "../chat/role";
import { fmtDate } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { openExternal } from "../state/actions";
import { signIn, useMe } from "../state/auth";
import { subscribe } from "../state/subscribe";
import { Avatar, Button, IconButton, Skel } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";

const money = (p: Price) => new Intl.NumberFormat(t("en-US", "tr-TR"), { style: "currency", currency: p.currency }).format(p.amount);

/** What a subscription costs and opens. Paying itself is on Kick's own form. */
export function SubscribePanel({ ch, anchor, onClose }: { ch: Channel; anchor: HTMLElement; onClose: () => void }) {
  const me = useMe();
  const { data: standing } = useStanding(ch);
  const plans = useQuery<ChannelPlans>(me ? `plans:${ch.slug}:${me.id}` : null, () => api.channelPlans(ch.slug), 10 * 60_000);
  const emotes = useQuery<EmoteSet[]>(`emotes:${ch.slug}`, () => api.channelEmotes(ch.slug), 10 * 60_000);
  const own = emotes.data?.find((s) => s.owner === ch.slug)?.emotes.filter((e) => e.subscribersOnly) ?? [];
  const active = standing?.subscription;
  const months = standing?.subscribedMonths ?? 0;
  const tiers = [...ch.subscriberBadges].sort((a, b) => a.months - b.months);
  const next = tiers.find((b) => b.months > months);
  const closed = !!plans.data && !plans.data.subscribe && !plans.data.gift;
  const pay = (gift: boolean) => {
    onClose();
    void subscribe(ch, gift);
  };
  const title = active ? t("Your subscription", "Aboneliğin") : t("Subscribe", "Abone ol");
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="sub-panel" label={title}>
      <header>
        <Avatar src={ch.avatar} name={ch.name} size={40} />
        <div>
          <h2>{title}</h2>
          <span>{ch.name}</span>
        </div>
        <IconButton icon="x" variant="glyph" tip={t("Close", "Kapat")} onClick={onClose} />
      </header>
      <div className="sub-body">
        {active && (
          <p className="sub-now">
            <Icon name="check" size={16} />
            <span>
              {active === "gift" ? t("Gifted to you", "Sana hediye edildi") : t("Paid subscription", "Ücretli abonelik")}
              {months > 0 && <> · {t(`${months} ${months === 1 ? "month" : "months"} in total`, `toplam ${months} ay`)}</>}
              {standing?.subscriptionEnds && <small>{t(`Until ${fmtDate(standing.subscriptionEnds)}`, `${fmtDate(standing.subscriptionEnds)} tarihine kadar`)}</small>}
            </span>
          </p>
        )}
        {(own.length > 0 || emotes.loading) && (
          <section>
            <h3>{active ? t("Your emotes here", "Buradaki emote'ların") : t("Emotes you'll get", "Açılacak emote'lar")}{own.length > 0 && <span className="tnum">{own.length}</span>}</h3>
            <div className="sub-emotes">
              {own.length ? own.map((e) => <img key={e.id} src={e.src} alt={e.name} data-tip={e.name} loading="lazy" draggable={false} />)
                : Array.from({ length: 7 }, (_, i) => <Skel key={i} w={36} h={36} r={8} />)}
            </div>
          </section>
        )}
        {tiers.length > 0 && (
          <section>
            <h3>{t("Badges by month", "Aya göre rozetler")}</h3>
            <ol className="sub-badges">
              {tiers.map((b) => (
                <li key={b.months} data-have={months >= b.months ? "" : undefined} data-next={b === next ? "" : undefined}>
                  <img src={b.src} alt="" draggable={false} />
                  <span className="tnum">{t(`${b.months} mo`, `${b.months} ay`)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {closed && <p className="sub-note">{t("This channel doesn't sell subscriptions.", "Bu kanal abonelik satmıyor.")}</p>}
      </div>
      {!me ? (
        <footer><Button variant="primary" icon="user" onClick={() => void signIn()}>{t("Sign in to subscribe", "Abone olmak için giriş yap")}</Button></footer>
      ) : !closed && (
        <footer>
          <div>
            {(!plans.data || plans.data.gift) && (
              <Button icon="gift" onClick={() => pay(true)}>{t("Gift", "Hediye et")}{active && plans.data?.gift && <b className="tnum">{money(plans.data.gift)}</b>}</Button>
            )}
            {active === "paid" ? (
              <Button icon="external" onClick={() => openExternal("https://kick.com/transactions/subscriptions")}>{t("Manage", "Yönet")}</Button>
            ) : !active && (!plans.data || plans.data.subscribe) && (
              <Button variant="primary" icon="star" onClick={() => pay(false)}>
                {t("Subscribe", "Abone ol")}{plans.data?.subscribe && <b className="tnum">{money(plans.data.subscribe)}</b>}
              </Button>
            )}
          </div>
          {active !== "paid" && <small>{t("Renews monthly, cancel anytime. You pay on Kick's own form; KickFlex never sees your card.", "Her ay yenilenir, istediğin an iptal edersin. Ödeme Kick'in kendi formunda; KickFlex kartını görmez.")}</small>}
        </footer>
      )}
    </Popover>
  );
}
