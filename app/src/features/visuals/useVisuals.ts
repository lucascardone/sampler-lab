// What the visuals remember on this PC: the scene, "Cambiar solas", "Suave" and the place
// behind the studio ("Fondo").
import { useCallback, useState } from "react";
import { DESKS, SCENES, type DeskId, type SceneId } from "./scenes";

export interface VisualsPrefs {
  scene: SceneId;
  auto: boolean;
  soft: boolean;
  desk: DeskId;
}

const KEY = "sampler-lab.visuals";

function load(): VisualsPrefs {
  // Someone who asked Windows for less motion starts in "Suave".
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const base: VisualsPrefs = { scene: "sky", auto: true, soft: calm, desk: "sky" };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      scene: SCENES.includes(raw.scene) ? raw.scene : base.scene,
      auto: typeof raw.auto === "boolean" ? raw.auto : base.auto,
      desk: raw.desk === "none" || DESKS.includes(raw.desk) ? raw.desk : base.desk,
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
