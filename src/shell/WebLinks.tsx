import { useEffect, useState } from "react";
import { api } from "../api/commands";
import type { WebLinks as State } from "../api/types";
import { t } from "../lib/i18n";
import { fetchQuery, updateQueryData, useQuery } from "../lib/query";
import { toastError } from "../state/toasts";
import { Button } from "../ui/common";
import { Field, Switch } from "../ui/form";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";

const KEY = "webLinks";
const label = t("Links in other apps", "Diğer uygulamalardaki bağlantılar");
const others = t("Other links open in", "Diğer bağlantılar nerede açılsın");

/** Kick links clicked in Discord and the like. Only the viewer can give KickFlex that place in Windows. */
export function WebLinks() {
  const { data } = useQuery<State>(KEY, api.webLinks, 0);
  const [busy, setBusy] = useState(false);

  // The choice is made in Windows' own window; coming back shows what was chosen.
  useEffect(() => {
    const look = () => void fetchQuery(KEY, api.webLinks).catch(() => {});
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, []);

  if (!data) return null;
  const { on, chosen, browsers } = data;
  const browser = browsers[0]?.name ?? t("your browser", "tarayıcın");

  const run = async (change: () => Promise<State>, then?: (next: State) => unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await change();
      updateQueryData<State>(KEY, () => next);
      await then?.(next);
    } catch (e) {
      toastError(e, t("Couldn't change this setting", "Bu ayar değiştirilemedi"));
    } finally {
      setBusy(false);
    }
  };
  const choose = () => void api.webLinksChoose().catch((e) => toastError(e, t("Couldn't open Windows settings", "Windows ayarları açılamadı")));

  return (
    <>
      <Field label={label} hint={t("Click a Kick link in Discord, WhatsApp or anywhere else and it opens here.", "Discord, WhatsApp veya başka bir yerde Kick bağlantısına tıklayınca burada açılır.")}>
        <Switch label={label} on={on} onChange={(v) => void run(() => api.webLinksSet(v), (next) => { if (v && !next.chosen) choose(); })} />
      </Field>
      {on !== chosen && (
        <Field
          label={on ? t("One step left in Windows", "Windows'ta tek adım kaldı") : t("KickFlex is still the default in Windows", "Windows'ta varsayılan hâlâ KickFlex")}
          hint={on
            ? t(`Press “Set default” at the top. Links that aren't Kick still go straight to ${browser}.`, `En üstteki “Varsayılan olarak ayarla”ya bas. Kick olmayan bağlantılar yine doğrudan ${browser} ile açılır.`)
            : t(`It passes every link to ${browser}. You can choose another default at any time.`, `Bütün bağlantıları ${browser} tarayıcısına iletiyor. İstediğin zaman başka bir varsayılan seçebilirsin.`)}
        >
          <Button variant={on ? "primary" : undefined} icon="external" onClick={choose}>{t("Open Windows settings", "Windows ayarlarını aç")}</Button>
        </Field>
      )}
      {chosen && browsers.length > 1 && (
        <Field label={others}>
          <button type="button" className="filter" aria-haspopup="menu" aria-label={`${others}: ${browser}`}
            onClick={(e) => openMenu(e.currentTarget, browsers.map((b, i) => ({
              label: b.name, checked: i === 0, onSelect: () => void run(() => api.webLinksBrowser(b.id)),
            })), { align: "end" })}>
            {browser}<Icon name="chevronDown" size={12} />
          </button>
        </Field>
      )}
    </>
  );
}
