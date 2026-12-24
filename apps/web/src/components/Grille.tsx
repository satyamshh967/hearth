import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';

export interface GrilleHandle {
  /** The loudness of the next moment, from 0 to 1. It enters on the right and moves left. */
  push(level: number): void;
  clear(): void;
}

/** A perforated speaker front whose holes swell with the sound. Drawn without React: it changes 25 times a second. */
export const Grille = forwardRef<GrilleHandle, { pitch: number; className?: string }>(({ pitch, className }, ref) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const levels = useRef<number[]>([]);

  const draw = () => {
    const { width, height } = canvas.current!;
    const ctx = canvas.current!.getContext('2d')!;
    const scale = devicePixelRatio;
    const step = pitch * scale;
    const middle = height / 2;
    ctx.clearRect(0, 0, width, height);
    // Rows are offset by half a hole, like punched metal
    const rows = Math.floor(middle / (step * 0.87) - 0.4);
    for (const lit of [false, true]) {
      ctx.fillStyle = lit ? '#FFE9DF' : '#7D1C03';
      ctx.beginPath();
      for (let row = -rows; row <= rows; row++) {
        for (let x = width - step / 2 - (row & 1 ? step / 2 : 0); x > 0; x -= step) {
          const level = levels.current[levels.current.length - 1 - Math.floor((width - x) / step)] ?? 0;
          const reach = level ** 1.8 * middle; // speech is loud most of the time; this brings out its rises and falls
          const y = Math.abs(row) * step * 0.87;
          const swell = level > 0.08 && y < reach ? (1 - y / reach) ** 0.55 : 0;
          if (swell > 0 !== lit) continue;
          const radius = step * (0.11 + 0.29 * swell);
          ctx.moveTo(x + radius, middle + row * step * 0.87);
          ctx.arc(x, middle + row * step * 0.87, radius, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }
  };

  useImperativeHandle(ref, () => ({
    push(level) {
      levels.current.push(level);
      if (levels.current.length > 400) levels.current.splice(0, 200);
      draw();
    },
    clear() {
      levels.current = [];
      draw();
    },
  }));

  useLayoutEffect(() => {
    const el = canvas.current!;
    const observer = new ResizeObserver(() => {
      el.width = el.clientWidth * devicePixelRatio;
      el.height = el.clientHeight * devicePixelRatio;
      draw();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return <canvas ref={canvas} aria-hidden className={className} />;
});
