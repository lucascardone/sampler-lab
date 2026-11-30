// "Elegir sonidos para borrar": keep only the sounds of a pack you'll really use. Every
// sound with a checkbox and a play button, a search box (packs can bring hundreds),
// which ones your song uses, and one button to send the chosen ones to the Recycle Bin.
// Opened from the pack's ⋯ menu in the library. The deleting itself is packs.rs
// (`pack_delete_items`): files another sound still needs are kept.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PackInfo } from "../../lib/api";
import { Dialog } from "../../ui/Dialog";
import { Icon, IconButton } from "../../ui/Icon";
import { matches, visibleItems } from "./libraryTree";
import type { SoundRef } from "./song";

interface Props {
  pack: PackInfo;
  /** Item ids of this pack the open song uses. */
  used: Set<string>;
  onPreview: (s: SoundRef) => void;
  /** Resolves when done (true = deleted). */
  onDelete: (itemIds: string[]) => Promise<boolean>;
  onClose: () => void;
}

export function PackCleanDialog({ pack, used, onPreview, onDelete, onClose }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => visibleItems(pack.items), [pack.items]);
  const shown = items.filter((it) => !query.trim() || matches(it.name, query));

  const toggle = (id: string) =>
    setPicked((old) => {
      const n = new Set(old);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allShown = shown.length > 0 && shown.every((it) => picked.has(it.id));
  const pickShown = (on: boolean) =>
    setPicked((old) => {
      const n = new Set(old);
      for (const it of shown) if (on) n.add(it.id);
      else n.delete(it.id);
      return n;
    });
  const run = async () => {
    setBusy(true);
    try {
      if (await onDelete([...picked])) onClose();
    } finally {
      setBusy(false);
    }
  };
  const left = items.length - picked.size;

  return (
    <Dialog title={t("packs.clean.title", { name: pack.name })} onClose={onClose} closeLabel={t("packs.clean.close")}>
      <p className="dialog-lead">{t("packs.clean.lead")}</p>
      <div className="clean-tools">
        <label className="lib-search clean-search">
          <Icon name="search" size={14} />
          <input type="search" value={query} placeholder={t("packs.clean.search")} aria-label={t("packs.clean.search")} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button onClick={() => pickShown(!allShown)} disabled={!shown.length}>
          {allShown ? t("packs.clean.pickNone") : query.trim() ? t("packs.clean.pickShown", { count: shown.length }) : t("packs.clean.pickAll")}
        </button>
      </div>
      <ul className="clean-list" aria-label={t("packs.clean.listLabel")}>
        {shown.map((it) => {
          const sound: SoundRef = it.kind === "instrument" ? { kind: "instrument", packId: pack.id, itemId: it.id } : { kind: "pack", packId: pack.id, itemId: it.id };
          return (
            <li key={it.id} className={picked.has(it.id) ? "on" : undefined}>
              <label className="check">
                <input type="checkbox" checked={picked.has(it.id)} onChange={() => toggle(it.id)} />
                <span className="item-name" title={it.name}>{it.name}</span>
              </label>
              {it.kind === "instrument" && <span className="muted small">{t("packs.clean.instrument")}</span>}
              {used.has(it.id) && <span className="clean-used">{t("packs.clean.used")}</span>}
              <IconButton icon="play" tone="ghost" label={`${t("studio.preview")}: ${it.name}`} onClick={() => onPreview(sound)} />
            </li>
          );
        })}
        {!shown.length && <li className="muted">{t("packs.clean.noMatch")}</li>}
      </ul>
      <div className="clean-foot">
        <span className="muted small">
          {picked.size === 0 ? t("packs.clean.none") : left === 0 ? t("packs.clean.allGone") : t("packs.clean.keep", { count: left })}
        </span>
        <button className="danger" disabled={!picked.size || busy} onClick={run}>
          <Icon name="trash" /> {t("packs.clean.delete", { count: picked.size })}
        </button>
      </div>
    </Dialog>
  );
}
