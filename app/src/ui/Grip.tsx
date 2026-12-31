// The handle at the top of a panel: drag it to move the panel somewhere else. While
// dragging, a box shows where it would land; Esc cancels. With the keyboard, the arrows
// move it one place. The page marks the panels that can swap: a `data-dock` parent whose
// children have `data-dock-item` (lib/layout.ts turns the new order into a layout).
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { getLayout, landings, nearest, setLayout, withOrder, type Dock } from "../lib/layout";
import { Icon } from "./Icon";

const START_PX = 5; // less than this is a click, not a drag

interface Props {
  /** What moves, for screen readers and the tooltip: "Mover los sonidos y patrones". */
  label: string;
  /** Only the dots, for a crowded toolbar. */
  compact?: boolean;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function measure(grip: HTMLElement) {
  const item = grip.closest<HTMLElement>("[data-dock-item]")!;
  const parent = item.parentElement!;
  const dock = parent.dataset.dock as Dock;
  const down = dock === "song"; // the only group stacked top to bottom
  const panels = [...parent.children]
    .filter((e): e is HTMLElement => e instanceof HTMLElement && !!e.dataset.dockItem)
    .map((e) => {
      const r = e.getBoundingClientRect();
      return { id: e.dataset.dockItem!, start: down ? r.top : r.left, size: down ? r.height : r.width };
    });
  const id = item.dataset.dockItem!;
  const r = item.getBoundingClientRect();
  const p = parent.getBoundingClientRect();
  const box = (start: number): Box =>
    down ? { left: r.left, top: start, width: r.width, height: r.height } : { left: start, top: p.top, width: r.width, height: p.height };
  return { dock, down, from: down ? r.top : r.left, spots: landings(panels, id), box };
}

export function Grip({ label, compact }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<Box | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const m = measure(el);
    const origin = m.down ? e.clientY : e.clientX;
    let spot: (typeof m.spots)[number] | null = null;
    const move = (ev: PointerEvent) => {
      const by = (m.down ? ev.clientY : ev.clientX) - origin;
      if (!spot && Math.abs(by) < START_PX) return;
      spot = nearest(m.spots, m.from + by);
      setTarget(spot && m.box(spot.start));
    };
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", drop);
      el.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", key, true);
      setTarget(null);
    };
    const drop = () => {
      end();
      if (spot) setLayout(withOrder(getLayout(), m.dock, spot.order));
    };
    // Everything else stays quiet while a panel is in the air (Space would start the song).
    const key = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === "Escape") end();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", end);
    window.addEventListener("keydown", key, true);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const m = measure(e.currentTarget);
    const dir = e.key === (m.down ? "ArrowUp" : "ArrowLeft") ? -1 : e.key === (m.down ? "ArrowDown" : "ArrowRight") ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const now = m.spots.findIndex((s) => Math.abs(s.start - m.from) < 1);
    const to = m.spots[now + dir];
    if (now >= 0 && to) setLayout(withOrder(getLayout(), m.dock, to.order));
  };

  return (
    <button
      ref={ref}
      type="button"
      className={`grip ${compact ? "compact" : ""} ${target ? "held" : ""}`}
      aria-label={label}
      title={t("layout.gripHint")}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <Icon name="grip" size={14} />
      {!compact && <span>{t("layout.grip")}</span>}
      {target &&
        createPortal(
          <div className="drop-spot" style={target}>
            <span>{t("layout.here")}</span>
          </div>,
          document.body,
        )}
    </button>
  );
}
