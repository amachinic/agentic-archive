"use client";

import type { ReactNode } from "react";
import { IconCaret, IconUndo, IconX } from "./icons";

/*
  The chat as a timeline (turns sandbox C and the timeline sandbox, joined:
  picked 29 Dec 2026).

  A turn is your request, pinned; ONE line for the work; then the answer.
  The line says what is happening now in a few words that always fit, and
  once done what came of it. It opens onto every step on a rail: a verb and
  its object, what went IN, what came OUT, an amber dot where a search found
  nothing. The answer is read down the same rail: what was found first, then
  a point each for the rest, never a block of prose.
*/

export type Attached = { id: string; name: string; w: number; h: number; thumb: string; hex: string };
export type StepRow = {
  tool: string; detail: string; result: string; status: "running" | "done";
  miss?: boolean; at?: number; end?: number;
};

/** each tool in three words: done, doing, and what it acts on */
const VERB: Record<string, [string, string, string]> = {
  search_library: ["Searched", "Searching", "the archive"],
  filter_by_terms: ["Filtered", "Filtering", "by keyterm"],
  expand_similar: ["Compared", "Comparing", "for what is alike"],
  show_field: ["Showed", "Showing", "on the canvas"],
  sort_field: ["Sorted", "Sorting", "the canvas"],
  release_field: ["Cleared", "Clearing", "the filters"],
  open_picker: ["Opened", "Opening", "the list"],
  list_tags: ["Read", "Reading", "the tags"],
  search_outside: ["Searched", "Searching", "the museums"],
  look_image: ["Looked", "Looking", "at your image"],
  compare_image: ["Compared", "Comparing", "with the archive"],
  propose_folder: ["Staged", "Staging", "a folder"],
  create_collection: ["Created", "Creating", "the folder"],
  add_to_collection: ["Filed", "Filing", "the images"],
  export_folder: ["Copied", "Copying", "to your disk"],
  scan_duplicates: ["Scanned", "Scanning", "for duplicates"],
  remove_duplicates: ["Removed", "Removing", "the duplicates"],
};
const verb = (tool: string) => VERB[tool] ?? [tool, tool, ""];
const bare = (s: string) => s.replace(/^“([^“”]*)”$/, "$1");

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

/** what you asked: pinned over its turn, with the way back to before it */
export function Ask({ text, files, at, onBack, locked }: {
  text: string; files?: Attached[]; at?: number; onBack: () => void; locked: boolean;
}) {
  return (
    <div className="ct-ask">
      <div className="ct-ask__box">
        {files && files.length > 0 && <div className="ct-chips">{files.map((f) => <ImageChip key={f.id} file={f} />)}</div>}
        <p className="ct-ask__t" title={text}>{text}</p>
        <div className="ct-ask__acts">
          {at && <time>{clock(at)}</time>}
          <button type="button" onClick={onBack} disabled={locked} title="Go back to before this" aria-label="Go back to before this">
            <IconUndo width={16} height={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Step({ state = "say", bare, children }: { state?: "say" | "ok" | "miss" | "run"; bare?: boolean; children: ReactNode }) {
  return <div className={"ct-step is-" + state + (bare ? " ct-step--bare" : "")}>{children}</div>;
}

/** the work of a turn on one line, opening onto its steps */
export function WorkLine({ rows, total, live, waiting, spent, open, onToggle }: {
  rows: StepRow[];
  /** how many steps are planned, while they are still running */
  total: number;
  live: boolean;
  /** what to say before the first step is known */
  waiting: string;
  spent: string | null;
  open: boolean;
  onToggle: () => void;
}) {
  const last = rows[rows.length - 1];
  if (!last) {
    return live ? <Step state="run"><div className="ct-line"><span className="ct-line__t agent-shim">{waiting}</span></div></Step> : null;
  }
  const said = rows.filter((r) => r.tool !== "show_field");
  const verbs = [...new Set((said.length ? said : rows).map((r) => verb(r.tool)[0]))];
  const title = verbs.length === 1
    ? verbs[0] + " " + verb((said[0] ?? last).tool)[2]
    : verbs[0] + (verbs.length > 2 ? ", " + verbs.slice(1, -1).join(", ").toLowerCase() : "") + " and " + verbs[verbs.length - 1].toLowerCase();
  const running = last.status === "running";
  return (
    <Step state={live ? "run" : last.miss ? "miss" : "ok"}>
      <button type="button" className={"ct-line" + (open ? " is-open" : "")} aria-expanded={open} onClick={onToggle}
        title={live ? undefined : rows.length + " step" + (rows.length === 1 ? "" : "s")}>
        {live ? (
          <span className="ct-line__t agent-shim">
            {running ? verb(last.tool)[1] + " " + (last.detail ? bare(last.detail) : verb(last.tool)[2]) : "Writing the answer"}
          </span>
        ) : (
          <><span className="ct-line__t">{title}</span><span className="ct-line__r">{last.result}</span></>
        )}
        <span className="ct-line__n">{live ? (total > 1 ? Math.min(rows.length, total) + "/" + total : "") : spent}</span>
        <IconCaret width={11} height={11} />
      </button>
    </Step>
  );
}

export function ToolStep({ row }: { row: StepRow }) {
  const [done, doing, object] = verb(row.tool);
  const running = row.status === "running";
  return (
    <Step state={running ? "run" : row.miss ? "miss" : "ok"}>
      <div className="ct-step__h"><b>{running ? doing : done}</b><span>{object}</span></div>
      {(row.detail || !running) && (
        <div className="ct-io">
          {row.detail && <div><kbd>IN</kbd><p>{bare(row.detail)}</p></div>}
          {!running && <div><kbd>OUT</kbd><p>{row.result}</p></div>}
        </div>
      )}
    </Step>
  );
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
  return out;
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
