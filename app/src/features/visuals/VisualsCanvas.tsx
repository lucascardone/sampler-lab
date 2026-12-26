// A canvas with a VisualsRenderer on it, for as long as it is mounted.
import { useEffect, useRef } from "react";
import { VisualsRenderer, type VisualsOptions } from "./renderer";

export function VisualsCanvas({ lines, fps, stage, className, ...opts }: VisualsOptions & { lines: number; fps?: number; stage?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const run = useRef<VisualsRenderer | null>(null);
  const latest = useRef(opts);
  latest.current = opts;
  useEffect(() => {
    const r = new VisualsRenderer(ref.current!, latest.current, lines, fps, stage);
    run.current = r;
    return () => r.stop();
  }, [lines, fps, stage]);
  useEffect(() => run.current?.set(opts));
  return (
    <canvas
      ref={ref}
      className={className}
      aria-hidden="true"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        run.current?.poke((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      }}
    />
  );
}
