// "Visuales": the whole window becomes a concert screen that follows the song. The studio
// stays mounted underneath, so Space, the MIDI keyboard and the pads keep working. The
// controls hide while nobody moves the mouse and come back with any movement or Tab.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { Picker } from "../../ui/Picker";
import { studioEngine } from "../studio/engine";
import { nextOf } from "./analysis";
import { SCENES } from "./scenes";
import { useVisualWords } from "./useVisualWords";
import type { VisualsPrefs } from "./useVisuals";
import { VisualsCanvas } from "./VisualsCanvas";

const IDLE_MS = 3000;
/** The show ends by itself a bar after its first drop: the app comes back over the picture. */
const SHOW_STEPS = 80;

/** The real window goes full screen; in a plain browser (dev), the page does. */
async function setFullscreen(on: boolean) {
  try {
    await getCurrentWindow().setFullscreen(on);
  } catch {
    if (on) await document.documentElement.requestFullscreen?.();
    else if (document.fullscreenElement) await document.exitFullscreen();
  }
}

interface Props {
  /** It opened by itself with a new sound: start with nothing on top of the picture. */
  show?: boolean;
  prefs: VisualsPrefs;
  onPrefs: (patch: Partial<VisualsPrefs>) => void;
  onTogglePlay: () => void;
  onClose: () => void;
}

export function VisualsStage({ show, prefs, onPrefs, onTogglePlay, onClose }: Props) {
  const { t } = useTranslation();
  const engine = studioEngine();
  const playing = useSyncExternalStore(
    useCallback((fn: () => void) => engine.subscribe(fn), [engine]),
    () => engine.isPlaying(),
  );
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(!show);
  const [more, setMore] = useState(false);
  const [drops, setDrops] = useState(0);
  const words = useVisualWords();
  const root = useRef<HTMLDivElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const closeMore = useCallback(() => setMore(false), []);

  // The keyboard moves in with the picture and goes back where it was afterwards.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>(".visuals-bar button")?.focus({ preventScroll: true });
    return () => before?.focus?.();
  }, []);

  // Unless somebody has taken the controls: then it is theirs.
  const touched = useRef(false);
  const leave = useRef(onClose);
  leave.current = onClose;
  useEffect(() => {
    if (!show) return;
    const id = setTimeout(() => touched.current || leave.current(), (SHOW_STEPS * 15000) / (engine.heardSong()?.bpm ?? 120));
    return () => clearTimeout(id);
  }, [show, engine]);

  // Leaving the screen always gives the window back.
  useEffect(() => {
    if (!full) return;
    void setFullscreen(true).catch(() => {});
    return () => void setFullscreen(false).catch(() => {});
  }, [full]);

  useEffect(() => {
    let id = 0;
    const wake = () => {
      setAwake(true);
      clearTimeout(id);
      id = window.setTimeout(() => {
        // Stay while a menu is open or the keyboard is on a control.
        if (document.querySelector("body > .popover, .visuals-bar :focus-visible")) wake();
        else setAwake(false);
      }, IDLE_MS);
    };
    if (!show) wake();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        wake();
        // Tab goes round inside the bar: the studio is still there, but covered.
        const items = [...(root.current?.querySelectorAll<HTMLElement>(".visuals-bar button") ?? [])];
        const at = items.indexOf(document.activeElement as HTMLElement);
        if (items.length && !document.querySelector("body > .popover") && (at < 0 || at === (e.shiftKey ? 0 : items.length - 1))) {
          e.preventDefault();
          items[e.shiftKey ? items.length - 1 : 0].focus();
        }
      }
      if (e.key === "Escape" && !document.querySelector("body > .popover")) {
        e.stopPropagation();
        onClose();
      }
    };
    const hold = () => {
      touched.current = true;
      wake();
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", hold);
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", hold);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose, show]);

  return createPortal(
    <div className={`visuals ${awake || !playing ? "" : "asleep"}`} role="dialog" aria-modal="true" aria-label={t("visuals.title")} ref={root}>
      <VisualsCanvas
        className="visuals-canvas"
        lines={400}
        stage
        drops={drops}
        scene={prefs.scene}
        soft={prefs.soft}
        title={t("app.title")}
        words={words}
        onCut={prefs.auto ? () => onPrefs({ scene: nextOf(SCENES, prefs.scene) }) : undefined}
      />
      {!playing && <p className="visually-hidden">{t("visuals.idle")}</p>}
      <div className="visuals-bar" role="toolbar" aria-label={t("visuals.controls")}>
        <button className="primary" onClick={onTogglePlay} aria-pressed={playing}>
          <Icon name={playing ? "stop" : "play"} /> {playing ? t("studio.stop") : t("studio.play")}
        </button>
        <Picker
          label={t("visuals.scene")}
          prefix={t("visuals.scene")}
          value={prefs.scene}
          groups={[{ options: SCENES.map((s) => ({ value: s, label: t(`visuals.scenes.${s}.name`), desc: t(`visuals.scenes.${s}.desc`) })) }]}
          onPick={(scene) => onPrefs({ scene })}
        />
        <button onClick={() => setDrops((n) => n + 1)} disabled={!playing} title={t("visuals.dropHint")}>
          {t("visuals.drop")}
        </button>
        <button className={`toggle ${full ? "active" : ""}`} aria-pressed={full} onClick={() => setFull((v) => !v)}>
          <Icon name="expand" /> {t("visuals.full")}
        </button>
        <button ref={moreBtn} onClick={() => setMore((v) => !v)} aria-expanded={more}>
          <Icon name="more" /> {t("visuals.more")}
        </button>
        {more && (
          <Popover anchor={moreBtn} onClose={closeMore} align="end" className="visuals-more">
            {(["auto", "soft"] as const).map((k) => (
              <button key={k} className={`toggle ${prefs[k] ? "active" : ""}`} aria-pressed={prefs[k]} onClick={() => onPrefs({ [k]: !prefs[k] })}>
                <strong>{t(`visuals.${k}`)}</strong>
                <span>{t(`visuals.${k}Hint`)}</span>
              </button>
            ))}
          </Popover>
        )}
        <button onClick={onClose}>
          <Icon name="x" /> {t("visuals.close")}
        </button>
      </div>
    </div>,
    document.body,
  );
}
