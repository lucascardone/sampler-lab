// What the visuals screen remembers on this PC: the scene, "Cambiar solas" and "Suave".
// The small monitor and the full screen share it.
import { useCallback, useState } from "react";
import { SCENES, type SceneId } from "./scenes";

export interface VisualsPrefs {
  scene: SceneId;
  auto: boolean;
  soft: boolean;
}

const KEY = "sampler-lab.visuals";

function load(): VisualsPrefs {
  // Someone who asked Windows for less motion starts in "Suave".
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const base: VisualsPrefs = { scene: "windows", auto: true, soft: calm };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      scene: SCENES.includes(raw.scene) ? raw.scene : base.scene,
      auto: typeof raw.auto === "boolean" ? raw.auto : base.auto,
      soft: typeof raw.soft === "boolean" ? raw.soft : base.soft,
    };
  } catch {
    return base;
  }
}

export function useVisualsPrefs() {
  const [prefs, setPrefs] = useState(load);
  const change = useCallback((patch: Partial<VisualsPrefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* private mode: it lasts for this run */
      }
      return next;
    });
  }, []);
  return [prefs, change] as const;
}
