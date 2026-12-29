import { useEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import { toast } from "../state/toasts";
import { Button, IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { groupName, lineup, NAME_LIMIT, nameTaken, readGroups, writeGroups, type Group } from "./groups";
import { multi, switchLineup, useMulti } from "./state";

type Edit = { action: "rename" | "delete"; group: Group };

function GroupPanel({ close }: { close: () => void }) {
  const [groups, setGroups] = useState(() => readGroups() ?? []);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [draft, setDraft] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const empty = useMulti((s) => !s.list.length);
  const name = groupName(draft);
  const taken = nameTaken(groups, name, edit?.group);

  useEffect(() => {
    // The popover is hidden until it has measured its contents.
    const id = requestAnimationFrame(() => {
      const first = panel.current?.querySelector<HTMLElement>("input, footer button, .pick-row") ?? panel.current?.querySelector("button");
      first?.focus();
      if (first instanceof HTMLInputElement) first.select();
    });
    return () => cancelAnimationFrame(id);
  }, [edit]);

  function change(next: Group[], message: string) {
    if (!writeGroups(groups, next)) {
      toast(t("Couldn’t save group changes on this device", "Grup değişiklikleri bu cihaza kaydedilemedi"));
      return;
    }
    setGroups(next);
    setDraft("");
    setEdit(null);
    toast(message);
  }

  return (
    <div className="group-panel" ref={panel}>
      <header>
        <strong>{edit?.action === "delete" ? t("Delete group?", "Grup silinsin mi?") : edit ? t("Rename group", "Grubu yeniden adlandır") : t("Saved groups", "Kayıtlı gruplar")}</strong>
        <IconButton variant="ghost" icon="x" tip={t("Close", "Kapat")} onClick={close} />
      </header>
      {edit?.action === "delete" ? (
        <>
          <p>{t(`Delete “${edit.group.name}”? Open streams will keep playing.`, `“${edit.group.name}” silinsin mi? Açık yayınlar oynamaya devam eder.`)}</p>
          <footer>
            <Button variant="quiet" onClick={() => setEdit(null)}>{t("Cancel", "Vazgeç")}</Button>
            <Button icon="trash" onClick={() => change(groups.filter((g) => g !== edit.group), t("Group deleted", "Grup silindi"))}>{t("Delete", "Sil")}</Button>
          </footer>
        </>
      ) : (edit || !empty) && (
        <form onSubmit={(e) => {
          e.preventDefault();
          if (!name || taken) return;
          if (edit) {
            change(groups.map((g) => g === edit.group ? { ...g, name } : g), t("Group renamed", "Grup yeniden adlandırıldı"));
          } else {
            const current = multi.get();
            const group = { name, ...lineup(current.list.map((c) => c.slug), current) };
            change([group, ...groups], t(`Saved “${name}”`, `“${name}” kaydedildi`));
          }
        }}>
          <div className="group-fields">
            <div className="filter-search">
              <input aria-label={t("Group name", "Grup adı")} placeholder={t("Group name", "Grup adı")} maxLength={NAME_LIMIT}
                value={draft} aria-invalid={taken} onChange={(e) => setDraft(e.target.value)} />
            </div>
            {edit && <Button variant="quiet" onClick={() => { setEdit(null); setDraft(""); }}>{t("Cancel", "Vazgeç")}</Button>}
            <Button variant="primary" type="submit" disabled={!name || taken || name === edit?.group.name}>{t("Save", "Kaydet")}</Button>
          </div>
          {taken ? <p role="alert">{t("A group already has this name.", "Bu adda bir grup zaten var.")}</p> : !edit && (
            <p>{t("Save the current channels and layout.", "Şu anki kanalları ve yerleşimi kaydet.")}</p>
          )}
        </form>
      )}
      {!edit && (groups.length ? (
        <div className="pick-list">
          {groups.map((group) => {
            const details = `${group.layout === "focus" ? t("One large", "Biri büyük") : t("Grid", "Izgara")} · ${group.slugs.join(", ")}`;
            return (
              <div className="group-row" key={group.name}>
                <button className="pick-row" type="button" data-tip={details} onClick={() => {
                  switchLineup(group);
                  close();
                  toast(t(`Opened “${group.name}”`, `“${group.name}” açıldı`));
                }}>
                  <Icon name={group.layout === "focus" ? "multi" : "grid"} size={16} />
                  <span className="pick-text"><strong>{group.name}</strong><span>{details}</span></span>
                </button>
                <Button variant="quiet" aria-label={t(`Rename ${group.name}`, `${group.name} grubunu yeniden adlandır`)} onClick={() => {
                  setDraft(group.name);
                  setEdit({ action: "rename", group });
                }}>{t("Rename", "Adı değiştir")}</Button>
                <IconButton variant="ghost" icon="trash" tip={t(`Delete ${group.name}`, `${group.name} grubunu sil`)} onClick={() => setEdit({ action: "delete", group })} />
              </div>
            );
          })}
        </div>
      ) : empty && <p>{t("Add a stream to save your first group.", "İlk grubunu kaydetmek için bir yayın ekle.")}</p>)}
    </div>
  );
}

export function GroupPicker() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = t("Groups", "Gruplar");
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== "g") return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest("input, textarea, select"))) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      e.preventDefault();
      trigger.current?.click();
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, []);
  const close = () => {
    setAnchor(null);
    anchor?.focus();
  };
  return (
    <>
      <button ref={trigger} type="button" className="btn btn-secondary" aria-label={label} aria-keyshortcuts="G" data-tip={label} data-tip-key="G" aria-haspopup="dialog"
        aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <Icon name="folder" size={14} />
        <span className="mh-text">{label}</span>
      </button>
      {anchor && <Popover anchor={anchor} label={label} side="bottom" align="end" className="group-pop" onClose={close}>
        <GroupPanel close={close} />
      </Popover>}
    </>
  );
}
