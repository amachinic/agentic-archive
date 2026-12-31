"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { abilityFace } from "@/lib/abilities/say";
import { IconUndo, IconX } from "./icons";

/*
  The conversation on one line (turns sandbox C+, picked 29 Dec 2026).

  Treatment C, with a line down the left joining every ATLAS, a small square
  beside each. The line is secondary: it is there at once, with a slight
  fade. The words are what moves. Each line is swept in left to right, one
  after the other, and the buttons under an answer wait for the answer.
*/

export type Attached = { id: string; name: string; w: number; h: number; thumb: string; hex: string };
type StepRow = { tool: string; detail: string; result: string; miss?: boolean; at?: number };

export const clock = (at?: number) =>
  at ? new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";

export function ImageChip({ file, onRemove }: { file: Attached; onRemove?: () => void }) {
  return (
    <span className="ct-chip">
      <img src={file.thumb} alt="" />
      <span className="ct-chip__n">{file.name}</span>
      <i>{file.w}×{file.h}</i>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={"Remove " + file.name}><IconX width={10} height={10} /></button>
      )}
    </span>
  );
}

/** what you asked, with the way back to before it beside the bubble */
export function Ask({ text, files, at, onBack, locked }: {
  text: string; files?: Attached[]; at?: number; onBack: () => void; locked: boolean;
}) {
  return (
    <div className="ct-you">
      <div className="ct-you__acts">
        {at && <time>{clock(at)}</time>}
        <button type="button" onClick={onBack} disabled={locked} title="Revert to this message" aria-label="Revert to this message">
          <IconUndo width={16} height={16} />
        </button>
      </div>
      <div className="chat-msg is-user">
        <span className="mono-xs">you</span>
        {files && files.length > 0 && <div className="ct-chips">{files.map((f) => <ImageChip key={f.id} file={f} />)}</div>}
        <p>{text}</p>
      </div>
    </div>
  );
}

/* ---- the sweep ----
   One arrival at a time: each line takes its place in the queue as it
   mounts, so an answer waits for the step before it and the buttons wait
   for the answer. */
const SPEED = 1.5; /* px per ms: a full line in about a quarter of a second */
let free = 0;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Sweep({ text, lead, className, fresh }: { text: string; lead?: string; className: string; fresh: boolean }) {
  const [moving, setMoving] = useState(fresh);
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!moving || !el) return;
    if (still()) { setMoving(false); return; }
    const now = performance.now(), from = Math.max(free, now), box = el.getBoundingClientRect();
    let line = -1, top = -1e9, end = 0;
    const words = [...el.querySelectorAll<HTMLElement>(".ct-w")];
    const at = words.map((w) => {
      const r = w.getBoundingClientRect();
      if (r.top > top + 6) { line++; top = r.top; }
      const x = line * box.width + r.left - box.left;
      end = (x + r.width) / SPEED;
      return x / SPEED;
    });
    words.forEach((w, i) => { w.style.animationDelay = (from - now + at[i]).toFixed(0) + "ms"; });
    free = from + end + 40;
    const id = setTimeout(() => setMoving(false), from - now + end + 260);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const words = (s: string) => (moving ? s.split(/(\s+)/).map((w, i) => (w.trim() ? <span key={i} className="ct-w">{w}</span> : w)) : s);
  return <p ref={ref} className={className}>{lead && <b>{words(lead)}</b>}{lead && " "}{words(text)}</p>;
}

/** what stands under an answer: it comes in once the answer is written */
export function Late({ fresh, className, children }: { fresh: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!fresh || !el || still()) return;
    const now = performance.now(), from = Math.max(free, now);
    el.style.setProperty("--wait", (from - now).toFixed(0) + "ms");
    el.classList.add("ct-late");
    free = from + 60;
    const id = setTimeout(() => el.classList.remove("ct-late"), from - now + 600);
    return () => { clearTimeout(id); el.classList.remove("ct-late"); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}

/** a finished step as the one thing worth saying about it: a word for what
    was done, then what came of it. Nothing for a step that found nothing,
    or that only moved the canvas; the task card keeps every step. */
export function stepLine(row: StepRow): [string, string] | null {
  if (row.miss || !row.at) return null;
  const d = row.detail.replace(/^“([^“”]*)”$/, "$1"), r = row.result.split(";")[0];
  const n = r.match(/[\d,]+/)?.[0];
  const files = n + (n === "1" ? " file" : " files");
  if (row.tool.startsWith("ability:")) return [abilityFace(row.tool.slice(8)).name, row.result];
  switch (row.tool) {
    case "search_library": return ["Found", r + " for “" + d + "”"];
    case "filter_by_terms": {
      /* a word the archive has no keyterm for narrowed nothing */
      const unknown = [...row.result.matchAll(/“([^”]+)”/g)].map((x) => x[1]);
      const or = d.includes(" or ") ? " or " : " and ";
      const by = d.split(or).filter((x) => !unknown.includes(x)).join(or);
      return ["Narrowed", "to " + r + (by ? " by " + by : "")];
    }
    case "expand_similar": return ["Widened", "to " + r];
    case "sort_field": return d === "off" ? null : ["Sorted", (n ? n + " images " : "") + "by " + d.replace(/^by /, "")];
    case "search_outside": return ["Outside", r];
    case "compare_image": return ["Compared", "with " + d];
    case "propose_folder": return ["Staged", d + ", " + r.split(",")[0]];
    case "create_collection": return ["Created", d];
    case "add_to_collection": return n ? ["Filed", n + (n === "1" ? " image" : " images") + " into " + d.replace(/^.*→ /, "")] : null;
    case "export_folder": return n ? ["Copied", files] : null;
    case "scan_duplicates": return ["Scanned", "the archive, " + r];
    case "remove_duplicates": return n ? ["Removed", files] : null;
    default: return null;
  }
}

/** a reply as the points it makes: its own lines if it wrote any, else its
    sentences. The first is the answer; the rest follow it down the rail. */
export function points(text: string): string[] {
  const clean = text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
  const lines = clean.split(/\n+/).map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  const out: string[] = [];
  for (const l of lines) {
    if (l.length < 60) { out.push(l); continue; }
    const parts = typeof Intl.Segmenter === "function"
      ? [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(l)].map((x) => x.segment.trim())
      : l.split(/(?<=[.!?])\s+(?=[A-Z“"])/);
    for (const p of parts) {
      if (!p) continue;
      /* a scrap ("e.g.", a closing quote) belongs to what came before it */
      if (out.length && (p.length < 12 || /\b(?:e\.g|i\.e|etc|St|Dr|Mr|Ms|Mrs|vs|No|c)\.$/.test(out[out.length - 1]))) out[out.length - 1] += " " + p;
      else out.push(p);
    }
  }
  /* "The field now shows them" is what the canvas is already saying */
  const worth = out.filter((l) => !/^the (?:field|canvas) (?:now |currently )?(?:shows|displays|holds)\b/i.test(l));
  return worth.length ? worth : out;
}

/** read an image here in the browser: its size, a small picture to keep with
    the conversation, and its average colour */
export async function readImage(f: File): Promise<Attached> {
  const url = URL.createObjectURL(f);
  try {
    const im = new Image();
    await new Promise<void>((ok, no) => { im.onload = () => ok(); im.onerror = () => no(new Error("That file could not be read as an image")); im.src = url; });
    const draw = (w: number, h: number, sx: number, sy: number, s: number) => {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true })!;
      if (s) x.drawImage(im, sx, sy, s, s, 0, 0, w, h); else x.drawImage(im, 0, 0, w, h);
      return { c, x };
    };
    const w = im.naturalWidth, h = im.naturalHeight, side = Math.min(w, h);
    const thumb = draw(56, 56, (w - side) / 2, (h - side) / 2, side).c.toDataURL("image/jpeg", 0.8);
    const px = draw(16, 16, 0, 0, 0).x.getImageData(0, 0, 16, 16).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k] / 256;
    const hex = "#" + sum.map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, "0")).join("");
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: f.name || "image.png", w, h, thumb, hex };
  } finally { URL.revokeObjectURL(url); }
}

/** the archive's images nearest a colour, nearest first */
export function nearestByColour<T extends { hex: string }>(hex: string, nodes: T[], n: number): T[] {
  const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) || 0);
  const a = rgb(hex);
  const far = (h: string) => rgb(h).reduce((s, v, k) => s + (v - a[k]) ** 2, 0);
  return nodes.map((x) => ({ x, d: far(x.hex) })).sort((p, q) => p.d - q.d).slice(0, n).map((p) => p.x);
}
