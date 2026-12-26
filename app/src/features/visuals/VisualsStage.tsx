// "Visuales": the whole window becomes a concert screen that follows the song. The studio
// stays mounted underneath, so Space, the MIDI keyboard and the pads keep working. The
// controls hide while nobody moves the mouse and come back with any movement or Tab.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Icon } from "../../ui/Icon";
import { Picker } from "../../ui/Picker";
import { studioEngine } from "../studio/engine";
import { nextOf } from "./analysis";
import { SCENES } from "./scenes";
import type { VisualsPrefs } from "./useVisuals";
import { VisualsCanvas } from "./VisualsCanvas";

const IDLE_MS = 3000;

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
  prefs: VisualsPrefs;
  onPrefs: (patch: Partial<VisualsPrefs>) => void;
  onTogglePlay: () => void;
  onClose: () => void;
}

export function VisualsStage({ prefs, onPrefs, onTogglePlay, onClose }: Props) {
  const { t } = useTranslation();
  const engine = studioEngine();
  const playing = useSyncExternalStore(
    useCallback((fn: () => void) => engine.subscribe(fn), [engine]),
    () => engine.isPlaying(),
  );
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(true);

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
    wake();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") wake();
      if (e.key === "Escape" && !document.querySelector("body > .popover")) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  return createPortal(
    <div className={`visuals ${awake || !playing ? "" : "asleep"}`} role="dialog" aria-label={t("visuals.title")}>
      <VisualsCanvas
        className="visuals-canvas"
        lines={400}
        scene={prefs.scene}
        soft={prefs.soft}
        title={t("app.title")}
        dialogs={t("visuals.dialogs", { returnObjects: true }) as string[]}
        onEightBars={prefs.auto ? () => onPrefs({ scene: nextOf(SCENES, prefs.scene) }) : undefined}
      />
      {!playing && <p className="visuals-idle">{t("visuals.idle")}</p>}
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
        <button className={`toggle ${prefs.auto ? "active" : ""}`} aria-pressed={prefs.auto} title={t("visuals.autoHint")} onClick={() => onPrefs({ auto: !prefs.auto })}>
          {t("visuals.auto")}
        </button>
        <button className={`toggle ${prefs.soft ? "active" : ""}`} aria-pressed={prefs.soft} title={t("visuals.softHint")} onClick={() => onPrefs({ soft: !prefs.soft })}>
          {t("visuals.soft")}
        </button>
        <button className={`toggle ${full ? "active" : ""}`} aria-pressed={full} onClick={() => setFull((v) => !v)}>
          <Icon name="expand" /> {t("visuals.full")}
        </button>
        <button onClick={onClose}>
          <Icon name="x" /> {t("visuals.close")}
        </button>
      </div>
    </div>,
    document.body,
  );
}
