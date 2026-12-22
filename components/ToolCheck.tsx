"use client";

/*
  The agent's checkmark, in the house micro-animation language: a 5x5 dither
  field (same mechanics as the glyph loader) that boils while the tool runs,
  then resolves into a pixelated check and freezes. Deterministic noise,
  ~95ms quantised steps — dither, not shimmer.

  With a `mode`, the running state is the LENS at work rather than plain
  noise — the Historian's departing ring, the Curator's forms, the
  Archivist's scan, the Media Manager's drop (treatment I from the presence
  sandbox). Completion is the same either way: whatever was moving dissolves
  into the check. Colour follows the state: the working ident speaks in the
  text's own colour; the resolved check is the processing green.

  With `rest`, completion is NOT a check: the boil settles into a dim,
  frozen dither and goes muted. The check is a task's receipt; Atlas
  finishing its reply is the speaker going quiet, and only its subagents'
  rows carry checkmarks.

  With `settled`, a finished ident is drawn already finished. A step that
  completed a while ago, shown again because its task card was opened, has
  nothing left to resolve; replaying the 380ms dissolve there would announce
  work that is not happening.
*/

import { useEffect, useRef } from "react";
import { opacityAt, stillAt, type PixMode } from "./ArchetypePix";

const CHECK = [
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 1],
  [0, 0, 0, 1, 0],
  [1, 0, 1, 0, 0],
  [0, 1, 0, 0, 0],
];

function hash(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const CELL = 17;
const PAD = (100 - CELL * 5) / 2;

/* the at-rest frame: a quiet frozen dither, deliberately not a form */
const restAt = (i: number) => 0.06 + hash(i, 7) * 0.35;

export default function ToolCheck({ running, size = 14, mode, rest, settled }: { running: boolean; size?: number; mode?: PixMode; rest?: boolean; settled?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const rects = Array.from(svg.querySelectorAll("rect"));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      /* at rest: the lens's still while working; then the check — or, for
         a rest ident, the quiet frozen dither */
      rects.forEach((r, i) => {
        if (!running && rest) { r.setAttribute("fill-opacity", restAt(i).toFixed(3)); return; }
        const on = running && mode
          ? stillAt(mode, i)
          : CHECK[Math.floor(i / 5)][i % 5] === 1;
        r.setAttribute("fill-opacity", on ? "1" : "0.04");
      });
      return;
    }

    let raf = 0;
    let resolveT: number | null = null;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const step = Math.floor(now / 95);
      /* forms runs on continuous time (its fades are ordered, not noisy);
         everything else stays quantised so it reads as dither */
      const t = mode === "forms" ? now : step * 95;
      let rp = 0;
      if (!running) {
        if (resolveT === null) resolveT = settled ? now - 380 : now;
        rp = Math.min(1, (now - resolveT) / 380);
      }
      rects.forEach((r, i) => {
        const on = CHECK[Math.floor(i / 5)][i % 5] === 1;
        const live = mode ? opacityAt(mode, i, t, step) : 0.08 + hash(i, step) * 0.8;
        const target = rest ? restAt(i) : on ? 1 : 0.04;
        r.setAttribute("fill-opacity", (live + (target - live) * rp).toFixed(3));
      });
      if (!running && rp >= 1) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, mode, rest, settled]);

  return (
    <svg
      ref={ref}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      style={{
        color: !running && rest ? "var(--text-muted)"
          : running && mode ? "var(--text-primary)"
          : "var(--processing-accent)",
        transition: "color 380ms ease",
        flex: "none",
      }}
      aria-hidden
    >
      {Array.from({ length: 25 }, (_, i) => {
        const r = Math.floor(i / 5), c = i % 5;
        return (
          <rect
            key={i}
            x={PAD + c * CELL + 1.4}
            y={PAD + r * CELL + 1.4}
            width={CELL - 2.8}
            height={CELL - 2.8}
            rx={2.6}
            fill="currentColor"
            fillOpacity={0.06}
          />
        );
      })}
    </svg>
  );
}
