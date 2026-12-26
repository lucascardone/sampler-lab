// A canvas with a VisualsRenderer on it, for as long as it is mounted.
import { useEffect, useRef } from "react";
import { VisualsRenderer, type VisualsOptions } from "./renderer";

export function VisualsCanvas({ lines, fps, className, ...opts }: VisualsOptions & { lines: number; fps?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const run = useRef<VisualsRenderer | null>(null);
  const latest = useRef(opts);
  latest.current = opts;
  useEffect(() => {
    const r = new VisualsRenderer(ref.current!, latest.current, lines, fps);
    run.current = r;
    return () => r.stop();
  }, [lines, fps]);
  useEffect(() => run.current?.set(opts));
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
