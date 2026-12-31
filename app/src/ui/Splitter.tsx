// The line between two panels: drag it to resize the panel it belongs to, or focus it
// (Tab) and use the arrows. Double click puts that panel back to its usual size.
import { useRef } from "react";
import { DEFAULT_LAYOUT, LIMITS, clampSize, getLayout, setLayout, useLayout, type Panel } from "../lib/layout";

/** Where each panel sits in the DOM next to its line (CSS may draw it on the other side). */
const COMES: Record<Panel, "before" | "after"> = { side: "before", samples: "before", inspector: "after", effects: "after", song: "after" };

interface Props {
  panel: Panel;
  /** Where the panel is, seen from the line. */
  side: "left" | "right" | "top" | "bottom";
  label: string;
  className?: string;
}

export function Splitter({ panel, side, label, className }: Props) {
  const layout = useLayout();
  const ref = useRef<HTMLDivElement>(null);
  const vertical = side === "left" || side === "right";
  const grows = side === "left" || side === "top" ? 1 : -1; // moving right / down makes it bigger?

  /** The panel's size on screen: a small window can show it smaller than what's saved, and
   *  dragging has to start from what's seen (no dead zone). */
  const shown = () => {
    const el = ref.current!;
    const box = (COMES[panel] === "before" ? el.previousElementSibling : el.nextElementSibling)?.getBoundingClientRect();
    return box ? (vertical ? box.width : box.height) : layout[panel];
  };
  const resize = (px: number) => setLayout({ ...getLayout(), [panel]: clampSize(panel, px) });

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const from = vertical ? e.clientX : e.clientY;
    const size = shown();
    const move = (ev: PointerEvent) => resize(size + grows * ((vertical ? ev.clientX : ev.clientY) - from));
    const stop = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", stop);
      el.removeEventListener("pointercancel", stop);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", stop);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const dir = { ArrowLeft: vertical ? -1 : 0, ArrowRight: vertical ? 1 : 0, ArrowUp: vertical ? 0 : -1, ArrowDown: vertical ? 0 : 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    resize(shown() + dir * grows * 16);
  };

  return (
    <div
      ref={ref}
      className={`splitter ${vertical ? "splitter-v" : ""} ${className ?? ""}`}
      role="separator"
      tabIndex={0}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={layout[panel]}
      aria-valuemin={LIMITS[panel][0]}
      aria-valuemax={LIMITS[panel][1]}
      title={label}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => resize(DEFAULT_LAYOUT[panel])}
    />
  );
}
