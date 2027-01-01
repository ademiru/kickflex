import { useCallback, useMemo, useState } from "react";
import { fmtCompact } from "../../lib/format";
import { t } from "../../lib/i18n";
import { useFollowed } from "../../pages/shared";
import { useVisible } from "../../state/library";
import { navigate, useRoute } from "../../state/router";
import { Avatar, IconButton, Img } from "../../ui/common";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";

/** Who you follow and is live, one click away on every page, with or without the sidebar. */
export function LiveNow() {
  const { data } = useFollowed();
  const visible = useVisible();
  const route = useRoute();
  const here = route.name === "channel" ? route.slug : null;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const live = useMemo(() => (data ?? [])
    .flatMap((c) => (c.live && visible.channel({ slug: c.slug, category: c.live.category }) ? [{ ...c, live: c.live }] : []))
    .sort((a, b) => b.live.viewers - a.live.viewers), [data, visible]);
  if (!live.length) return null;
  const go = (slug: string) => { close(); navigate({ name: "channel", slug }); };
  const others = live.filter((c) => c.slug !== here);
  const title = t("Live now", "Şimdi canlı");
  return (
    <>
      <button type="button" className="tb-live" aria-haspopup="dialog" aria-expanded={!!anchor} data-popover-anchor=""
        aria-label={`${title}, ${live.length}`} data-tip={anchor ? undefined : title} data-tip-side="bottom"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <span>{live.slice(0, 3).map((c) => <Avatar key={c.slug} src={c.avatar} name={c.name} size={22} />)}</span>
        <b className="tnum">{live.length}</b>
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} side="bottom" align="end" className="live-now" label={title}>
          <header className="panel-head">
            <h2>{title} <small className="tnum">{live.length}</small></h2>
            {others.length > 1 && (
              <button type="button" className="link" onClick={() => go(others[Math.floor(Math.random() * others.length)].slug)}>
                {t("Pick for me", "Rastgele aç")}
              </button>
            )}
            <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={close} />
          </header>
          <div className="live-now-grid">
            {live.map((c) => (
              <button key={c.slug} type="button" data-warm={c.slug} aria-current={c.slug === here ? "page" : undefined} onClick={() => go(c.slug)}>
                <span className="live-now-pic">
                  <Img src={c.live.thumbnail} />
                  <span className="tnum"><Icon name="eye" size={13} />{fmtCompact(c.live.viewers)}</span>
                </span>
                <Avatar src={c.avatar} name={c.name} size={30} />
                <span className="live-now-who"><strong>{c.name}</strong><small>{c.live.category?.name ?? c.live.title}</small></span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}
