// Minimal modal dialog: Esc or the backdrop closes it, focus moves inside on open, stays there with Tab and
// returns to where it was on close. Rendered into <body> so it always covers the app.
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./Icon";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel: string;
  /** Extra class on the dialog box (e.g. a wider one). */
  className?: string;
}

export function Dialog({ title, onClose, children, closeLabel, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // Focus the main action if the dialog marks one, else the first control.
    (ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>("button, select, input"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      // An open menu inside the dialog takes the Esc first (see Popover).
      // With one dialog over another, only the one on top closes.
      const top = [...document.querySelectorAll(".backdrop")].pop()?.contains(ref.current);
      if (e.key === "Escape" && top && !document.querySelector("body > .popover")) {
        e.stopPropagation();
        onClose();
      }
      // Tab goes round inside the dialog, never to what's behind it.
      if (e.key === "Tab" && ref.current && !document.querySelector("body > .popover")) {
        const all = [...ref.current.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], summary, [tabindex]")].filter(
          (x) => x.tabIndex >= 0 && !x.matches(":disabled") && x.getClientRects().length > 0,
        );
        const [first, last] = [all[0], all[all.length - 1]];
        const now = document.activeElement;
        if (!first) return;
        if (!ref.current.contains(now) || (e.shiftKey ? now === first : now === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [onClose]);
  // Portalled to <body> so no sticky/scrolling ancestor can trap it under other panels.
  return createPortal(
    <div className="backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog ${className ?? ""}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="dialog-head">
          <h2>{title}</h2>
          <IconButton icon="x" label={closeLabel} tone="ghost" onClick={onClose} />
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
