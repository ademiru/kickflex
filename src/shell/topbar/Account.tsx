import { useCallback, useState } from "react";
import type { Me } from "../../api/types";
import { t } from "../../lib/i18n";
import { useStore } from "../../lib/store";
import { kickUrl, openExternal } from "../../state/actions";
import { auth, retrySession, signIn, signOut, useAuthReady, useMe } from "../../state/auth";
import { themeNames } from "../../state/themes";
import { prefs, usePref } from "../../state/prefs";
import { editChannel } from "../../state/channelEditor";
import { navigate } from "../../state/router";
import { enterStreamer } from "../../state/view";
import { Avatar, IconButton } from "../../ui/common";
import { Segmented } from "../../ui/form";
import { Icon, type IconName } from "../../ui/Icon";
import { openMenu } from "../../ui/Menu";
import { Popover } from "../../ui/Popover";

function Panel({ me, anchor, onClose }: { me: Me; anchor: HTMLElement; onClose: () => void }) {
  const theme = usePref("theme");
  const go = (run: () => void) => () => { onClose(); run(); };
  const tile = (icon: IconName, name: string, run: () => void) => (
    <button type="button" onClick={go(run)}><Icon name={icon} size={20} />{name}</button>
  );
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" align="end" className="acct" label={t("Account", "Hesap")}>
      <header>
        <Avatar src={me.avatar} name={me.username} size={52} />
        <div><h2>{me.username}</h2><p>kick.com/{me.slug}</p></div>
        <IconButton variant="glyph" icon="external" aria-label={t("Profile on kick.com", "kick.com'daki profilim")} tip={t("Profile on kick.com", "kick.com'daki profilim")} onClick={go(() => openExternal(kickUrl(me.slug)))} />
      </header>
      <div className="acct-tiles">
        {tile("tv", t("My channel", "Kanalım"), () => navigate({ name: "channel", slug: me.slug }))}
        {tile("film", t("My videos", "Videolarım"), () => navigate({ name: "profile", slug: me.slug, part: "videos" }))}
        {tile("sliders", t("Edit channel", "Düzenle"), () => editChannel())}
        {tile("chat", t("Streamer mode", "Yayıncı modu"), () => enterStreamer(me.slug))}
      </div>
      <div className="acct-theme">
        <span>{t("Theme", "Tema")}</span>
        <Segmented label={t("Theme", "Tema")} value={theme} onChange={(theme) => prefs.set({ theme })}
          options={themeNames} />
      </div>
      <button type="button" className="acct-out" onClick={go(() => void signOut())}><Icon name="logout" size={17} />{t("Sign out", "Çıkış yap")}</button>
    </Popover>
  );
}

export function AccountButton() {
  const me = useMe();
  const ready = useAuthReady();
  const signingIn = useStore(auth, (s) => s.signingIn);
  const reconnecting = useStore(auth, (s) => s.reconnecting);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  if (me) {
    return (
      <>
        <button type="button" className="tb-account" data-tip={me.username} data-tip-side="bottom" aria-haspopup="dialog" aria-expanded={!!anchor}
          aria-label={t(`Account: ${me.username}`, `Hesap: ${me.username}`)} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
          <Avatar src={me.avatar} name={me.username} size={28} />
        </button>
        {anchor && <Panel me={me} anchor={anchor} onClose={close} />}
      </>
    );
  }
  if (!ready && !reconnecting) return null;
  return (
    <button type="button" className="tb-login" aria-haspopup="menu" disabled={signingIn}
      onClick={(e) => openMenu(e.currentTarget, [
        ...(reconnecting ? [
          { header: t("Checking your saved session", "Kayıtlı oturum kontrol ediliyor") },
          { label: t("Retry now", "Şimdi tekrar dene"), icon: "refresh" as const, onSelect: retrySession },
          { sep: true as const },
        ] : []),
        { label: t("Continue with Google", "Google ile devam et"), icon: "globe", onSelect: () => void signIn(true) },
        { label: t("Sign in with Kick", "Kick ile giriş yap"), icon: "kick", onSelect: () => void signIn() },
        { sep: true },
        { label: reconnecting ? t("Sign out", "Çıkış yap") : t("Clear saved sign-in", "Kayıtlı girişi temizle"), icon: "logout", onSelect: () => void signOut() },
      ], { align: "end" })}>
      {signingIn ? t("Signing in…", "Giriş yapılıyor…") : reconnecting ? t("Reconnecting…", "Bağlanılıyor…") : t("Sign in", "Giriş yap")}
    </button>
  );
}
