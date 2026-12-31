import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { SEASON } from "../lib/season";
import { toast } from "../state/toasts";
import { grabs, isActive, useGrabs } from "../state/grabs";
import { prefs, usePref } from "../state/prefs";
import { updates, updateNow } from "../state/updates";
import { refresh, refreshing } from "../state/refresh";
import { inRed, wordmark } from "./brand";
import { RailToggle } from "./RailToggle";
import { LiveNow } from "./topbar/LiveNow";
import { navigate, pagesAhead, travel, useNav } from "../state/router";
import { useHoliday } from "../holiday/holiday";
import { Snow } from "../holiday/Snow";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { pageOf } from "./pages";
import { openGrabs, openSettings } from "./panels";
import { AccountButton } from "./topbar/Account";
import { CommandBar } from "./topbar/CommandBar";
import { InboxButton } from "./topbar/Inbox";
import { LevelButton } from "./topbar/Level";

const win = getCurrentWindow();

/** A recording would end with the window, so that is asked about first. */
function close() {
  if (!grabs.get().list.some(isActive)) return void win.close();
  toast(t("A recording or download is still running.", "Süren bir kayıt veya indirme var."), { label: t("Close anyway", "Yine de kapat"), run: () => void win.close() }, 8000);
}

const picture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const usual = picture(wordmark);
/** FLEX in Christmas red, lit and shaded like the green. */
const festive = picture(inRed(wordmark));

/** The name; its second K lends its arm to the F, as in the logo. It keeps its own colors in every other theme. */
function Wordmark() {
  const noel = usePref("theme") === "noel" && SEASON;
  return (
    <button
      className="rk-brand"
      type="button"
      aria-label={t("KickFlex home", "KickFlex ana sayfa")}
      onClick={() => navigate({ name: "home" })}
    >
      <img src={noel ? festive : usual} alt="" width={154.5} height={27} draggable={false} />
    </button>
  );
}

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;
    const sync = () =>
      win
        .isMaximized()
        .then((m) => alive && setMaximized(m))
        .catch(() => {});
    sync();
    win
      .onResized(sync)
      .then((fn) => (alive ? (unlisten = fn) : fn()))
      .catch(() => {});
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  return (
    <div className="wincontrols">
      <button type="button" className="winbtn" aria-label={t("Minimize", "Simge durumuna küçült")} onClick={() => void win.minimize()}>
        <Icon name="minimize" size={14} />
      </button>
      <button
        type="button"
        className="winbtn"
        aria-label={maximized ? t("Restore", "Önceki boyut") : t("Maximize", "Ekranı kapla")}
        onClick={() => void win.toggleMaximize()}
      >
        <Icon name={maximized ? "restore" : "maximize"} size={14} />
      </button>
      <button type="button" className="winbtn winbtn-close" aria-label={t("Close", "Kapat")} onClick={close}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** Back or forward; a right click lists the pages that way. */
function Travel({ way, can }: { way: -1 | 1; can: boolean }) {
  const tip = way < 0 ? t("Back", "Geri") : t("Forward", "İleri");
  return (
    <button type="button" className="tb-seg" disabled={!can} aria-label={tip}
      data-tip={t(`${tip} · Right-click for the list`, `${tip} · Liste için sağ tıkla`)} data-tip-key={way < 0 ? "Alt ←" : "Alt →"} data-tip-side="bottom"
      onClick={() => travel(way)}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e.currentTarget, pagesAhead(way).map((route, i) => {
          const [icon, label] = route.name === "channel" ? ["tv" as const, route.slug] : pageOf(route);
          return { icon, label, onSelect: () => travel(way * (i + 1)) };
        }));
      }}>
      <Icon name={way < 0 ? "back" : "forward"} size={18} />
    </button>
  );
}

/** What is being recorded or downloaded, wherever you are. */
function Saving() {
  const list = useGrabs();
  const active = list.filter(isActive);
  if (!list.length) return null;
  const live = active.find((g) => g.kind === "live");
  const first = live ?? active[0];
  const label = t("Recordings and downloads", "Kayıtlar ve indirmeler");
  return (
    <button type="button" className="tb-saving tnum" data-live={live ? "" : undefined} data-popover-anchor="" data-tip={label} data-tip-side="bottom"
      aria-label={`${label} · ${active.length}`} onClick={(e) => openGrabs(e.currentTarget)}>
      <Icon name={live ? "record" : active.length ? "download" : "check"} size={16} />
      {first && (first.total ? `${Math.floor((100 * first.seconds) / first.total)}%` : fmtClock(first.seconds))}
      {active.length > 1 && <span>+{active.length - 1}</span>}
    </button>
  );
}

function Update() {
  const { version, installing } = useStore(updates, (s) => s);
  if (!version) return null;
  return (
    <button className="tb-update" type="button" disabled={installing} onClick={updateNow} data-tip-side="bottom"
      aria-label={installing ? t("Installing…", "Kuruluyor…") : t(`Update to ${version}`, `${version} sürümüne güncelle`)}
      data-tip={t(`Restart now to install ${version}, or the update will install when you quit.`,
        `${version} sürümü için şimdi yeniden başlat. Beklersen kapanışta kurulur.`)}>
      <Icon name="download" size={16} />
      <span>{installing ? t("Installing…", "Kuruluyor…") : t("Update", "Güncelle")}</span>
    </button>
  );
}

function RefreshButton() {
  const busy = useStore(refreshing, (s) => s.busy);
  const label = t("Refresh", "Yenile");
  return (
    <button type="button" className="tb-seg tb-refresh" aria-label={label} aria-busy={busy} data-tip={busy ? t("Refreshing", "Yenileniyor") : label} data-tip-key="F5" data-tip-side="bottom" onClick={() => void refresh()}>
      <Icon name="refresh" size={17} />
    </button>
  );
}

export function TopBar() {
  const nav = useNav();
  // Over an open sidebar the name takes the sidebar's width, and what follows starts with the page.
  const rail = useStore(prefs, (s) => s.sidebarOpen && !s.sidebarCompact);
  const holiday = useHoliday();
  return (
    <header className="topbar tb" data-tauri-drag-region>
      {holiday && <Snow per={3_600} />}
      <div className="tb-side" data-tauri-drag-region>
        <div className="tb-home" data-rail={rail ? "" : undefined} data-tauri-drag-region>
          <RailToggle />
          <Wordmark />
        </div>
        <div className="tb-travel">
          <Travel way={-1} can={!!(nav & 1)} />
          <Travel way={1} can={!!(nav & 2)} />
          <RefreshButton />
        </div>
      </div>
      <CommandBar />
      <div className="tb-side tb-end" data-tauri-drag-region>
        <Update />
        <Saving />
        <LiveNow />
        <div className="tb-group">
          <InboxButton />
          <IconButton variant="glyph" icon="settings" className="tb-btn" data-popover-anchor="" aria-keyshortcuts="Control+," tipKey="Ctrl ,"
            tip={t("Settings", "Ayarlar")} tipSide="bottom" onClick={(e) => openSettings(e.currentTarget, null)} />
        </div>
        <LevelButton />
        <AccountButton />
        <WindowControls />
      </div>
    </header>
  );
}
