// "Mis canciones": every song kept on this PC. New, save a copy, open, rename, delete,
// and save to / import from a .json file the user picks. Opened from the song button at
// the start of the transport bar. The open song saves itself as you work (useSong).
import { dateLocale } from "../../i18n";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { api, type SongEntry } from "../../lib/api";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { ItemMenu, RenameInput } from "../../ui/ItemMenu";
import { BUILTIN_DRUMS, normalizeSong, type DrumNames, type Song } from "./song";
import { copyOf, exportFileName, freeTitle, freshSong, importedSong, songFileBytes } from "./songFiles";
import type { SongStore } from "./useSong";

interface Props {
  song: Song;
  store: Pick<SongStore, "update" | "flush" | "reset">;
  /** In a "Tocar juntos" room: switching songs is off (everybody plays the host's song). */
  inRoom: boolean;
  /** Called before the song changes (stop playback, clear the selection). */
  onBeforeSwitch: () => void;
  onInfo: (msg: string) => void;
  onError: (e: unknown) => void;
  onClose: () => void;
  /** "Empezar con un sonido" (the .exe edition). */
  onOneSound?: () => void;
}

export function SongsDialog({ song, store, inRoom, onBeforeSwitch, onInfo, onError, onClose, onOneSound }: Props) {
  const { t } = useTranslation();
  const [list, setList] = useState<SongEntry[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const untitled = t("songs.untitled");
  const nameOf = (title: string) => title || untitled;

  const refresh = useCallback(() => {
    api.songsList().then(setList, onError);
  }, [onError]);
  useEffect(refresh, [refresh]);

  /** Write the open song first, so nothing typed in the last moment is lost. */
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await store.flush();
      await fn();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const start = (next: Song) =>
    run(async () => {
      await api.songsNew(next);
      onBeforeSwitch();
      store.reset(next);
      onInfo(t("songs.opened", { name: nameOf(next.title) }));
      onClose();
    });

  const makeNew = async () => {
    const names = Object.fromEntries(BUILTIN_DRUMS.map((d) => [d, t(`studio.drums.${d}`)])) as DrumNames;
    try {
      const title = freeTitle(t("songs.newTitle"), [song.title, ...(await api.songsList()).map((e) => e.title)]);
      await start(freshSong(names, t("studio.patternName", { n: 1 }), title, (n) => t("timeline.trackName", { n })));
    } catch (e) {
      onError(e);
    }
  };

  const openSong = (id: string) =>
    run(async () => {
      const next = normalizeSong(await api.songsOpen(id));
      if (!next) throw t("songs.damaged");
      onBeforeSwitch();
      store.reset(next);
      onInfo(t("songs.opened", { name: nameOf(next.title) }));
    });

  const rename = (entry: SongEntry, title: string) => {
    if (entry.open) store.update((s) => ({ ...s, title }), undefined, { history: false });
    // The open song is saved by autosave; give it a moment before listing again.
    (entry.open ? store.flush() : api.songsRename(entry.id, title)).then(refresh, onError);
  };

  const remove = async (entry: SongEntry) => {
    if (await ask(t("songs.deleteConfirm", { name: nameOf(entry.title) }), { kind: "warning", title: t("app.title") })) {
      api.songsDelete(entry.id).then(refresh, onError);
    }
  };

  const exportFile = async () => {
    const path = await save({
      title: t("songs.exportTitle"),
      defaultPath: exportFileName(song.title, untitled),
      filters: [{ name: t("songs.fileType"), extensions: ["json"] }],
    });
    if (!path) return;
    try {
      await api.saveFile(path, songFileBytes(song));
      onInfo(t("songs.exported", { path }));
    } catch (e) {
      onError(e);
    }
  };

  const importFile = async () => {
    const path = await open({ title: t("songs.importTitle"), multiple: false, filters: [{ name: t("songs.fileType"), extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      const next = importedSong(await api.songsReadFile(path), path);
      if (!next) throw t("songs.notASong");
      await start(next);
    } catch (e) {
      onError(e);
    }
  };

  const fmt = (ms: number) => (ms ? new Date(ms).toLocaleString(dateLocale(), { dateStyle: "short", timeStyle: "short" }) : "");

  return (
    <Dialog title={t("songs.title")} onClose={onClose} closeLabel={t("songs.close")}>
      <p className="dialog-lead">{t("songs.lead")}</p>
      {inRoom && <p className="muted">{t("songs.inRoom")}</p>}
      <div className="songs-actions">
        <button className="primary" onClick={makeNew} disabled={busy || inRoom}>
          <Icon name="plus" /> {t("songs.new")}
        </button>
        {onOneSound && (
          <button onClick={onOneSound} disabled={busy || inRoom}>
            <Icon name="record" /> {t("onesound.open")}
          </button>
        )}
        <button onClick={() => start(copyOf(song, t("songs.copyTitle", { name: nameOf(song.title) })))} disabled={busy || inRoom}>
          <Icon name="copy" /> {t("songs.saveCopy")}
        </button>
        <button onClick={exportFile} disabled={busy}>
          <Icon name="download" /> {t("songs.export")}
        </button>
        <button onClick={importFile} disabled={busy || inRoom}>
          <Icon name="folder" /> {t("songs.import")}
        </button>
      </div>

      {list === null ? (
        <p className="muted">{t("studio.loading")}</p>
      ) : (
        <ul className="songs-list">
          {list.map((e) => {
            const key = e.id || "open";
            const title = e.open ? song.title : e.title;
            if (editing === key)
              return (
                <li key={key}>
                  <RenameInput
                    value={title}
                    onDone={(name) => {
                      setEditing(null);
                      if (name) rename(e, name);
                    }}
                  />
                </li>
              );
            return (
              <li key={key} className={e.open ? "active" : undefined}>
                <div className="songs-name">
                  <strong>{nameOf(title)}</strong>
                  <span className="muted small">{e.open ? t("songs.openNow") : t("songs.savedAt", { date: fmt(e.modified) })}</span>
                </div>
                {!e.open && (
                  <button onClick={() => openSong(e.id)} disabled={busy || inRoom}>
                    {t("songs.open")}
                  </button>
                )}
                <ItemMenu
                  name={nameOf(title)}
                  onRename={() => setEditing(key)}
                  onDelete={() => remove(e)}
                  deleteDisabled={e.open}
                />
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">{t("songs.hint")}</p>
    </Dialog>
  );
}

/** The transport-bar button: the open song's name; opens "Mis canciones". */
export function SongButton({ title, onClick }: { title: string; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button className="song-btn" onClick={onClick} title={t("songs.buttonHint")}>
      <Icon name="folder" /> <span className="song-btn-name">{title || t("songs.untitled")}</span>
    </button>
  );
}
