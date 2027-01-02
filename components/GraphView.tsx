"use client";

/*
  The Network as a holographic playground field.

  Every image owns a fixed HOME on an infinite plane (a centre-out spiral with
  organic jitter; Tree mode swaps in iteration-forest homes instead). But only
  a capped number of cards are ALIVE at once: panning into fresh ground spawns
  the images that live there (scale+fade in), leaving ground despawns them.
  The cap is a slider; a keyterm filter narrows the pool seamlessly. No global
  physics, viewport culling, lazy 320px thumbs: the canvas stays light no
  matter how big the library grows.

  Cards are Weave-style nodes: title header, image body, side ports. Wires are
  ComfyUI beziers between live cards; dragging out of a port onto another card
  creates a manual link.
*/

import { REPO_URL } from "@/lib/runtime";
import { COMMANDS } from "@/lib/commands";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { TAXONOMY } from "@/lib/taxonomy";
import { useRouter, useSearchParams } from "next/navigation";
import Inspector from "./Inspector";
import { useDialogs } from "./DialogProvider";
import { write } from "@/lib/write";
import GlyphLoader from "./GlyphLoader";
import Select from "./Select";
import { IconGitHub, IconX, IconPlus, IconCheck, IconCaret, IconChevronDown, IconArrowLeft, IconTag, IconSearch, IconSave, IconSort, IconClock, IconDrive, IconPalette, IconRefresh, IconFolder, IconSparkle, IconUndo, IconCopy, IconTrash, IconAgent } from "./icons";
import { loadConvos, saveConvos, newConvoId, type Convo } from "@/lib/conversations";
import ThemeToggle from "./ThemeToggle";
import ToolCheck from "./ToolCheck";
import { Ask, ImageChip, Late, Sweep, points, stepLine, nearestByColour, readImage, type Attached } from "./ChatTimeline";
import TagList from "./TagList";
import KeytermPicker, { type PickItem, type PickScope } from "./KeytermPicker";
import WorksStrip from "./WorksStrip";
import dynamic from "next/dynamic";
import { resolveTask } from "@/lib/tasks";
import type { PixMode } from "./ArchetypePix";
import type { ChatMsg } from "@/lib/vision";
import { abilityFace, parseKey } from "@/lib/abilities/say";
import { pack } from "@/lib/abilities/pack";
import type { Act, Piece as PieceData } from "@/lib/abilities/types";
import Piece, { type Marks } from "./Piece";

export type Keyterm = { id: number; name: string; kind: string; count: number };

/* The preloader and field share a document, so readiness is a tiny DOM
   contract rather than a second set of network requests. The dataset keeps
   the latest value if the animation runtime arrives after this component. */
function reportAtlasBoot(progress: number, ready = false) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  if (root.dataset.atlasBoot !== "loading") return;
  const previous = Number(root.dataset.atlasBootProgress) || 0;
  const next = ready ? 100 : Math.max(previous, Math.min(99, Math.round(progress)));
  root.dataset.atlasBootProgress = String(next);
  window.dispatchEvent(new CustomEvent("atlas:boot-progress", { detail: { progress: next } }));
  if (ready) {
    root.dataset.atlasBootReady = "true";
    window.dispatchEvent(new CustomEvent("atlas:boot-ready"));
  }
}

/*
  The opening reveal, in milliseconds.

  Loading and showing are different questions. Thumbnails decode while the
  preloader still owns the screen -- that is the point of loading behind it --
  so by the time the cover lifts every card already holds a finished picture,
  and the field would simply BE there. Instead each card keeps drawing its
  skeleton until this wave reaches it, then crosses into its image.

  The wave moves out from the middle of the view, which is where the spiral
  starts, so the field fills the way it is laid out rather than in whatever
  order the live map happens to iterate.

  REVEAL_SPAN is the point past which no card can still be waiting, so it also
  serves as the cue for the panel that comes in behind the pictures.
*/
const REVEAL_FADE = 420;    // one card, skeleton to picture
const REVEAL_SPREAD = 0.9;  // ms of delay per screen pixel out from the centre
const REVEAL_LEAD = 700;    // the longest any card is made to wait its turn
const REVEAL_SPAN = REVEAL_LEAD + REVEAL_FADE;

/* the conversation holds more than words: tool calls the agent made, and
   proposals waiting on the human */
type ThreadItem =
  /* tags: a reply that opened the tag list carries its scope, and the list
     draws under the sentence from the field data (components/TagList.tsx).
     ids null is the whole library. */
  | { type: "msg"; role: "user" | "assistant"; content: string; tags?: { ids: number[] | null };
      /* works: what the answer found, as a row of thumbnails under it */
      works?: number[];
      /* on a request: when it was asked, the images sent with it, and how
         the canvas stood before it, which is what going back restores */
      at?: number; files?: Attached[]; before?: CanvasState }
  /* the picker for one category (components/KeytermPicker.tsx). The lists
     are read live from the field, so only where it opened is kept. */
  | { type: "pick"; kind: string; scope: PickScope; query?: string; picked: string | null }
  /* at / end: when the step started and finished (ms), for the task card's
     timings; absent on conversations saved before they were kept */
  | { type: "tool"; tool: string; detail: string; result: string; status: "running" | "done"; at?: number; end?: number;
      /* it found nothing */
      miss?: boolean }
  /* the turn's head: ATLAS at work on one turn. It and the tool rows after
     it draw as ONE task card (treatment C, turns sandbox): a line saying
     what is happening now, opening onto every step. plan is the tools the
     turn will run, known once the agent answers, so steps still to come
     can show before they start. */
  | { type: "head"; what: string; status: "running" | "done"; plan?: string[]; at?: number; end?: number }
  | { type: "proposal"; name: string; note: string; ids: number[]; exists?: boolean; status: "pending" | "accepted" | "rejected" | "superseded" }
  | { type: "ctas"; options: CtaOpt[]; picked: string | null }
  /* what an ability made, drawn by components/Piece.tsx */
  | { type: "piece"; piece: PieceData }
  /* the durable ledger (events table) rides in with the block, read once
     when History is asked for; the session list is rendered live */
  | { type: "timeline"; archive?: LedgerRow[] }
  | { type: "outcome"; rows: OutRow[] }
  | { type: "skills" }
  /* what search_outside found: outside the library, so shown here in the
     conversation rather than on the canvas, which draws by image id */
  | { type: "candidates"; query: string; items: Candidate[]; totals?: Record<string, number>;
      /* pulled: these joined what the panel held; narrowed: what the refine
         card kept; mark: how far each source had been read. Going back
         rebuilds the panel from these. */
      pulled?: boolean; narrowed?: string; mark?: Record<string, Record<string, number>> }
  /* the follow-up surface after an outside search: colour, light and period
     ramps, the kinds of work, the platforms, and two lines of the human's
     own words — all layered into ONE refined search.
     sent: null = live, a string = the refinement that went, "-" = passed
     over by a newer prompt. */
  | { type: "refine"; base: string; sources: { id: string; total: number | null }[]; sent: string | null;
      /* the words THIS search ran (the probes, joined) — distinct from base,
         which is the subject a chain of refinements keeps opening with */
      query?: string;
      /* what the strip holds and roughly what is still out there, so the
         fork can state the stakes instead of asking blind */
      held?: number; remaining?: number | null;
      /* the wording this refinement narrowed FROM — the one step back, so a
         refinement that missed costs one click rather than a retyped search */
      prev?: string | null };

type Candidate = {
  source: string; remoteId: string; title: string;
  creator: string | null; pageUrl: string | null; thumbUrl: string | null;
  licence: string | null; keepable: boolean;
  /** the Are.na channel it came from */
  channel?: string;
};

type CanvasState = { promptIds: number[] | null; fieldSort: FieldSortMode | null; filterTags: string[]; search: string };
type CtaOpt = { key: string; label: string; sub?: string };
type LedgerRow = { t: string; who: string; what: string };
/* one ability, asked for by a button or a plain phrase */
type AbilityAsk = { id: string; args: Record<string, unknown>; picture?: string; files?: Attached[] };
type Action = { kind: "cta"; key: string; label: string } | { kind: "prompt"; text: string };

/* A ledger event, spoken. The table keeps agent · action · a small JSON of
   detail; the panel wants one line a person can read: who, what, and the
   two or three facts that make the row worth its place. */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function describeEvent(e: { at: number; agent: string; action: string; title: string | null; detail: Record<string, unknown> }): LedgerRow {
  const d = new Date(e.at);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
  const t = d.toDateString() === new Date().toDateString() ? hm : d.getDate() + " " + MONTHS[d.getMonth()] + " " + hm;
  const v = (k: string) => { const x = e.detail[k]; return typeof x === "string" && x ? x : typeof x === "number" ? String(x) : null; };
  const quoted = e.title ? " “" + e.title + "”" : "";
  let what: string;
  switch (e.action) {
    case "analyze": what = "catalogued" + quoted + [v("work"), v("period")].filter(Boolean).map((s) => " · " + s).join(""); break;
    case "quick-tag": what = "quick-tagged" + quoted; break;
    case "handtag": what = "hand-tagged" + quoted; break;
    case "reclassify": what = "reclassified" + quoted + " · " + v("from") + " → " + v("to"); break;
    case "dedupe": what = "removed " + (v("removed") ?? "0") + " duplicate copies"; break;
    case "probe": what = "probed “" + (v("q") ?? "") + "” · " + (v("found") ?? "0") + " found"; break;
    case "file": what = "filed " + (v("filed") ?? v("images") ?? "") + " into “" + (v("collection") ?? "") + "”"; break;
    case "accept": what = "accepted “" + (v("proposal") ?? "") + "”"; break;
    case "ingest": what = "added " + (v("filename") ?? "an image"); break;
    case "tag": what = "tagged" + quoted + " · " + (v("name") ?? "") + (v("kind") && v("kind") !== "tag" ? " (" + v("kind") + ")" : ""); break;
    case "untag": what = "removed " + (v("name") ?? "a keyterm") + " from" + quoted; break;
    case "delete": what = "deleted " + (v("rel_path") ?? "an image"); break;
    case "folder-create": what = "created folder “" + (v("name") ?? "") + "”"; break;
    case "folder-delete": what = "removed folder “" + (v("name") ?? "") + "”"; break;
    case "connect": what = "connected " + (v("source") ?? ""); break;
    case "disconnect": what = "disconnected " + (v("source") ?? ""); break;
    default: {
      const rest = ["checked", "kept", "moved", "ok", "drift", "missing", "count"].map((k) => (v(k) ? k + " " + v(k) : null)).filter(Boolean);
      what = e.action.replace(/-/g, " ") + quoted + (rest.length ? " · " + rest.join(" · ") : "");
    }
  }
  /* the record keeps the older role names; the panel speaks the skill's */
  const who = ({ archivist: "catalogue", curator: "curate", historian: "research", manager: "file", "media manager": "file" } as Record<string, string>)[e.agent] ?? e.agent;
  return { t, who, what };
}
type Exchange = {
  thread: ThreadItem[];
  promptIds: number[] | null;
  fieldSort: FieldSortMode | null;
  filterTags: string[];
  search: string;
  action: Action;
};
type OutRow = { icon: "folder" | "foldercheck" | "drive" | "check"; text: string };

/* every door into the agent — conversation, home CTAs, the "/" palette,
   contextual triggers — routes into the same keyed actions, so the doors
   can never drift apart */
/* Every tool the panel can show, attributed to the lens doing it and spoken
   as a task rather than a call: "task" while it runs, "done" once it has.
   A step leads with the lens's own ident — ArchetypePix verb while running,
   pixel check once done — and the raw tool(args) form survives on hover and
   in the ledger. */
const TOOL_META: Record<string, { who: string; mode: PixMode; task: string; done: string }> = {
  search_library: { who: "curate", mode: "forms", task: "searching the library", done: "searched the library" },
  filter_by_terms: { who: "curate", mode: "forms", task: "narrowing by keyterms", done: "narrowed by keyterms" },
  expand_similar: { who: "curate", mode: "forms", task: "widening to what resembles it", done: "widened to what resembles it" },
  show_field: { who: "curate", mode: "forms", task: "re-forming the field", done: "re-formed the field" },
  sort_field: { who: "curate", mode: "forms", task: "re-ordering the grid", done: "re-ordered the grid" },
  release_field: { who: "curate", mode: "forms", task: "releasing the field", done: "released the field" },
  open_picker: { who: "curate", mode: "scan", task: "opening the list", done: "opened the list" },
  list_tags: { who: "curate", mode: "scan", task: "reading the tags", done: "read the tags" },
  search_outside: { who: "research", mode: "seek", task: "searching the connected sources", done: "searched the connected sources" },
  propose_folder: { who: "file", mode: "drop", task: "staging a folder for your accept", done: "staged a folder for your accept" },
  create_collection: { who: "file", mode: "drop", task: "filing the folder", done: "filed the folder" },
  add_to_collection: { who: "file", mode: "drop", task: "placing the images in it", done: "placed the images in it" },
  export_folder: { who: "file", mode: "drop", task: "mirroring real files to disk", done: "mirrored real files to disk" },
  scan_duplicates: { who: "catalogue", mode: "scan", task: "scanning for doubles", done: "scanned for doubles" },
  look_image: { who: "curate", mode: "scan", task: "looking at your image", done: "looked at your image" },
  compare_image: { who: "curate", mode: "forms", task: "comparing it with the archive", done: "compared it with the archive" },
  remove_duplicates: { who: "catalogue", mode: "scan", task: "removing the lesser copies", done: "removed the lesser copies" },
};
/* an ability speaks under its own name and its skill's ident */
const toolMeta = (tool: string): { who: string; mode: PixMode; task: string; done: string } | undefined => {
  if (!tool.startsWith("ability:")) return TOOL_META[tool];
  const f = abilityFace(tool.slice(8));
  return { who: f.who, mode: f.mode, task: f.name.toLowerCase(), done: f.name.toLowerCase() };
};
/* the verb each capability performs, drawn rather than spelled */
type IconFn = (p: React.SVGProps<SVGSVGElement>) => React.ReactElement;
const CTA_ICON: Record<string, IconFn> = {
  tag: IconTag,
  sort: IconSort, "sort-colour": IconPalette, "sort-light": IconSparkle, "sort-off": IconRefresh,
  "sort-period": IconSort, "sort-kind": IconFolder,
  find: IconSearch, museums: IconSearch, tree: IconAgent,
  save: IconSave, "save-atlas": IconFolder, "save-disk": IconDrive, "save-both": IconSave,
  timeline: IconClock,
  "post-save": IconFolder, "post-release": IconRefresh,
  "save-new": IconPlus, "save-existing": IconFolder, "save-local": IconDrive,
  filter: IconTag, tags: IconTag, dedupe: IconCheck, "dedupe-go": IconTrash, skills: IconAgent,
  "go-analyze": IconSparkle, make: IconSparkle, check: IconCheck,
};
const ABILITY_ICON: Record<string, IconFn> = { forms: IconSparkle, seek: IconSearch, scan: IconTag, drop: IconFolder };
const ctaIcon = (key: string): IconFn | null =>
  key.startsWith("folder:") || key.startsWith("into:") ? IconFolder
    : key.startsWith("disk:") ? IconDrive
    : /^(?:pick|only|within):/.test(key) ? (key.startsWith("pick:artist") ? IconAgent : IconTag)
    : key.startsWith("like:") ? IconSparkle
    : key.startsWith("ability:") ? ABILITY_ICON[abilityFace(key.split(":")[1]).mode]
    : key.startsWith("outside:") ? IconSearch
    : key.startsWith("whole:") ? IconSearch
    : key === "lift" ? IconRefresh
    : CTA_ICON[key] ?? null;

const CTA_META: Record<string, CtaOpt> = {
  tag: { key: "tag", label: "Tag my new images", sub: "catalogue" },
  dedupe: { key: "dedupe", label: "Find duplicates", sub: "catalogue" },
  timeline: { key: "timeline", label: "Ledger", sub: "catalogue" },
  find: { key: "find", label: "Find something", sub: "curate" },
  artists: { key: "pick:artist:auto", label: "Browse the artists", sub: "curate" },
  filter: { key: "filter", label: "Filter by keyterm", sub: "curate" },
  tags: { key: "tags", label: "List the tags", sub: "curate" },
  sort: { key: "sort", label: "Sort the canvas", sub: "curate" },
  "post-release": { key: "post-release", label: "Show everything again", sub: "curate" },
  museums: { key: "museums", label: "Search the museums", sub: "research" },
  save: { key: "save", label: "Save a folder", sub: "file" },
  "save-new": { key: "save-new", label: "Create a new folder", sub: "file" },
  "save-existing": { key: "save-existing", label: "Save into an existing folder", sub: "file" },
  "save-local": { key: "save-local", label: "Save to a local folder", sub: "file" },
  skills: { key: "skills", label: "Other agent skills", sub: "atlas" },
};
const can = (id: string, label?: string, sub?: string): CtaOpt => ({ key: "ability:" + id, label: label ?? abilityFace(id).name, ...(sub ? { sub } : {}) });
const MAKE: CtaOpt = { key: "make", label: "Make something", sub: "curate" }, CHECK: CtaOpt = { key: "check", label: "Check the records", sub: "catalogue" };
const HOME_CTAS: CtaOpt[] = [CTA_META.find, CTA_META.artists, CTA_META.filter, MAKE, can("gaps"), CTA_META.sort, CTA_META.save, CTA_META.tag, CHECK, CTA_META.skills];
/* The hosted archive reads. The agent runs there, so finding is offered and so
   is everything the field does on its own. What is not offered is what writes:
   tag changes the archive and save files a folder, and both are refused by the
   middleware, so putting them here would be offering a 403. */
const READ_ONLY_CTAS: CtaOpt[] = [CTA_META.find, CTA_META.artists, CTA_META.filter, MAKE, can("gaps"), CTA_META.sort, CHECK, CTA_META.skills];

/* everything Atlas can actually do today, under the skill it belongs to */
const SKILLS: { arch: string; note: string; keys: string[]; able: string[] }[] = [
  { arch: "Catalogue", note: "name what things are", keys: ["tag", "dedupe", "timeline"], able: ["alt", "doubt", "authority", "relate", "grow"] },
  { arch: "Curate", note: "choose what belongs together", keys: ["find", "artists", "filter", "tags", "sort", "post-release"], able: ["theme", "sequence", "critique", "walltext", "wall", "gaps"] },
  { arch: "Research", note: "look beyond the archive", keys: ["museums"], able: ["fromimage", "maker", "provenance", "symbols", "movement", "citations"] },
  { arch: "File", note: "put things where they live", keys: ["save-new", "save-existing", "save-local"], able: ["sheet", "publish", "rights"] },
  { arch: "Together", note: "what the skills make when they meet", keys: [], able: ["essay", "exhibition", "fillgap", "influencemap", "attribution", "taste"] },
];

/* where the chat comes to rest: its end, or, when a card is taller than the
   panel, the start of the answer the card belongs to */
function restOf(scroll: HTMLElement): number {
  const end = scroll.scrollHeight - scroll.clientHeight, turn = [...scroll.querySelectorAll(".ct-turn")].at(-1);
  const say = turn?.querySelector(".pc") ? [...turn.querySelectorAll(".ct-msg")].at(-1) : null;
  return say ? Math.min(end, say.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop - 16) : end;
}

/* opened from the skills list; a page that never opens it never loads it */
const SkillTree = dynamic(() => import("./SkillTree"), { ssr: false });

/* sequence: the order the set arrived in, laid out as a grid to read */
type FieldSortMode = "colour" | "light" | "period" | "kind" | "sequence";
const KIND_ORDER = ["artist", "work", "carrier", "period", "style", "subject", "mood", "color", "material", "process", "format", "medium", "tag"] as const;
const KIND_LABEL: Record<string, string> = {
  artist: "Artist", work: "Work", carrier: "Carrier", period: "Period", style: "Style", subject: "Subject", mood: "Mood",
  color: "Color", material: "Material", process: "Process", format: "Format", medium: "Medium", tag: "Manual",
};
const TERM_COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function alphabetizeTerms(items: Keyterm[]) {
  return [...items].sort((a, b) => TERM_COLLATOR.compare(a.name, b.name) || a.id - b.id);
}

function FilterCheckboxRow({
  term,
  checked,
  onToggle,
  tabIndex,
}: {
  term: Keyterm;
  checked: boolean;
  onToggle: (name: string) => void;
  tabIndex?: number;
}) {
  return (
    <button
      type="button"
      className={"frow" + (checked ? " is-on" : "")}
      onClick={() => onToggle(term.name)}
      role="checkbox"
      aria-checked={checked}
      tabIndex={tabIndex}
      title={checked ? "Deselect " + term.name : "Add " + term.name + " to the filter"}
    >
      <span className="frow__check" aria-hidden>{checked && <IconCheck width={10} height={10} />}</span>
      <span className="frow__name">{term.name}</span>
      <span className="frow__n">{term.count}</span>
    </button>
  );
}

type GNode = {
  id: number; label: string; hex: string; w: number | null; h: number | null;
  tags: string[];
  x: number; y: number;
};
type RawNode = Omit<GNode, "x" | "y">;
type GEdge = { source: number; target: number; score: number; kind: "similarity" | "tag" | "manual" };

/* ---- Card geometry ---- */
const CARD_W = 120;
const HEADER_H = 18;
const PORT_R = 3.5;
const CELL = 265; // field pitch: card + breathing room
const GRID_X = 160; // sorted-grid pitch: tight columns...
const GRID_Y = 245; // ...rows clear the tallest card (218px)

function cardOf(n: GNode): { w: number; h: number; bodyH: number } {
  const ar = n.w && n.h ? Math.max(0.6, Math.min(1.8, n.w / n.h)) : 1;
  const bodyH = CARD_W / ar;
  return { w: CARD_W, h: HEADER_H + bodyH, bodyH };
}
function portsOf(n: GNode, x: number, y: number) {
  const { w } = cardOf(n);
  return { lx: x - w / 2, rx: x + w / 2 };
}

const hash01 = (x: number) => {
  x = Math.imul((x >>> 16) ^ x, 0x45d9f3b);
  x = Math.imul((x >>> 16) ^ x, 0x45d9f3b);
  return (((x >>> 16) ^ x) >>> 0) / 2 ** 32;
};

/* Ambient sway: paint-time only. */
const SWAY_W = 0.00026;
const SWAY_A = 2.6;
const swayX = (id: number, t: number) => Math.sin(t + id * 2.399963) * SWAY_A;
const swayY = (id: number, t: number) => Math.cos(t * 0.83 + id * 1.618) * SWAY_A;

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function wireEnds(a: GNode, b: GNode, ax0: number, ay: number, bx0: number, by: number) {
  const dir = bx0 >= ax0 ? 1 : -1;
  const pa = portsOf(a, ax0, ay), pb = portsOf(b, bx0, by);
  return { ax: dir === 1 ? pa.rx : pa.lx, ay, bx: dir === 1 ? pb.lx : pb.rx, by, dir };
}

function wireDist(pxp: number, pyp: number, a: GNode, b: GNode) {
  const { ax, ay, bx, by, dir } = wireEnds(a, b, a.x, a.y, b.x, b.y);
  const k = Math.max(40, Math.abs(bx - ax) * 0.5);
  const c1x = ax + dir * k, c2x = bx - dir * k;
  let best = Infinity, lx = ax, ly = ay;
  for (let i = 1; i <= 12; i++) {
    const t = i / 12, u = 1 - t;
    const x = u * u * u * ax + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * bx;
    const y = u * u * u * ay + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * by;
    const d = segDist(pxp, pyp, lx, ly, x, y);
    if (d < best) best = d;
    lx = x; ly = y;
  }
  return best;
}

/** Centre-out square-spiral cell for pool index i. */
function spiralCell(i: number): { cx: number; cy: number } {
  if (i === 0) return { cx: 0, cy: 0 };
  let x = 0, y = 0, dx = 1, dy = 0, run = 1, step = 0, placed = 0;
  while (true) {
    for (let s = 0; s < run; s++) {
      x += dx; y += dy; placed++;
      if (placed === i) return { cx: x, cy: y };
    }
    // rotate right->down->left->up, run grows every two turns
    const nd = dx === 1 ? { dx: 0, dy: 1 } : dx === -1 ? { dx: 0, dy: -1 } : dy === 1 ? { dx: -1, dy: 0 } : { dx: 1, dy: 0 };
    dx = nd.dx; dy = nd.dy;
    step++;
    if (step % 2 === 0) run++;
  }
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

function hexA(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "rgba(127,127,127," + a + ")";
  const v = parseInt(m[1], 16);
  return "rgba(" + ((v >> 16) & 255) + "," + ((v >> 8) & 255) + "," + (v & 255) + "," + a + ")";
}

/* the Curator's sort keys, computed from the Archivist's stored palette and
   keyterms — the hand-off between archetypes is shared data, not messages */

/** hex -> OKLCh-ish {L, C, h(deg)}: perceptual, cheap, good enough to sort by */
function oklch(hex: string): { L: number; C: number; h: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  const lin = (u: number) => { u /= 255; return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4); };
  const r = lin((v >> 16) & 255), g = lin((v >> 8) & 255), b = lin(v & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const ss = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * ss;
  const A = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * ss;
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * ss;
  const C = Math.hypot(A, B);
  let h = (Math.atan2(B, A) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { L, C, h };
}

const PERIOD_RANK = new Map(TAXONOMY.period.map((p, i) => [p, i]));
const WORK_RANK = new Map(TAXONOMY.work.map((w, i) => [w, i]));

function sortKey(n: { hex: string; tags: string[] }, mode: FieldSortMode): number {
  if (mode === "sequence") return 0; // the sort is stable, so the given order stands
  const c = oklch(n.hex);
  const L = c ? c.L : 0.5;
  if (mode === "light") return L;
  if (mode === "colour") {
    /* Perceptual, with a grey lane. 595 of the archive's 925 images are
       monochrome, and a grey pixel has no meaningful hue: sorting them onto
       a hue wheel ordered a third of the grid by noise. Greys now open the
       grid as their own dark-to-light band; chromatic images follow as
       twelve OKLCh hue bands, dark to light inside each. */
    if (!c || c.C < 0.03) return L * 9;                       // the grey lane
    return 10 + Math.floor(c.h / 30) * 10 + L * 9;            // the wheel
  }
  if (mode === "period") {
    /* decade bands top to bottom; undated sinks to the end as a worklist */
    for (const t of n.tags) { const r = PERIOD_RANK.get(t); if (r !== undefined) return r * 10 + L * 9; }
    return TAXONOMY.period.length * 10 + L * 9;
  }
  /* kind: work-type lanes in taxonomy order, dark-to-light inside each */
  for (const t of n.tags) { const r = WORK_RANK.get(t); if (r !== undefined) return r * 10 + L * 9; }
  return TAXONOMY.work.length * 10 + L * 9;
}

/* a folder name from the search that built the set: strip filler, title-case */
function folderNameFrom(q: string): string {
  const stop = new Set(["find", "show", "me", "images", "image", "of", "the", "a", "an", "some", "with", "that", "pull", "up", "give"]);
  const words = q.toLowerCase().replace(/[^a-z0-9\s-]/g, "").split(/\s+/).filter((w) => w && !stop.has(w)).slice(0, 3);
  if (!words.length) return "Selection";
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/* a capability button's face: its verb, then its name and the archetype
   that owns it */
/* the archetype that owns a skill is stated by the group it sits under, not
   repeated beneath every button; a sub that says something else still shows */
const ARCH_NAMES = new Set(["catalogue", "curate", "research", "file", "atlas"]);

/* ---- the refine surface: an outside search's follow-up --------------------
   The controls are the card. Three ramps (colour, light, period), the kinds
   of work and the platforms to search (both multi-select), and two lines
   for what those cannot say. Everything set
   composes into ONE sentence that goes back through the agent as the next
   search — the words become probes, the kinds, period and platforms become
   the tool's facets — and one verb sends it. */
/* ---- the refine card's vocabulary ----
   Three ramps — colour, light, and fourteen period stops (everything before
   1900, then a decade a stop) — the nine kinds the sources can facet or at
   least name, and the platforms in the order they are listed under Agents. */
const REFINE_LIGHTS = ["dark", "low contrast", "any", "high contrast", "bright"];
const REFINE_LIGHT_ANY = 2;
const REFINE_HUES = ["any", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "monochrome"];
const REFINE_PERIODS = ["pre-1900", "1900s", "1910s", "1920s", "1930s", "1940s", "1950s", "1960s", "1970s", "1980s", "1990s", "2000s", "2010s", "2020s"];
const REFINE_LAST = REFINE_PERIODS.length - 1;
const REFINE_MEDIUMS = ["painting", "print", "drawing", "photograph", "sculpture", "textile", "ceramic", "poster", "book"];
const REFINE_PLATFORMS = ["met", "artic", "cleveland", "rijks", "europeana", "arena", "pinterest"];
/* a stop pair in years: pre-1900 is open at the start, the last decade runs
   to now, and the whole range is no period at all */
const periodYears = (p0: number, p1: number): { from: number | null; to: number | null } | null => {
  if (p0 === 0 && p1 === REFINE_LAST) return null;
  return { from: p0 === 0 ? null : 1900 + (p0 - 1) * 10, to: p1 === REFINE_LAST ? null : 1900 + (p1 - 1) * 10 + 9 };
};
const periodLabel = (p0: number, p1: number) =>
  p0 === 0 && p1 === REFINE_LAST ? "any" : p0 === p1 ? REFINE_PERIODS[p0] : REFINE_PERIODS[p0] + " – " + REFINE_PERIODS[p1];
const yearsPhrase = (y: { from: number | null; to: number | null }) =>
  y.from != null && y.to != null ? "made between " + y.from + " and " + y.to
    : y.from != null ? "made in " + y.from + " or later"
      : "made before " + ((y.to ?? 0) + 1);
const listWords = (a: string[]) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const SOURCE_NAME: Record<string, string> = {
  met: "the Met", artic: "Art Institute", cleveland: "Cleveland",
  rijks: "Rijksmuseum", europeana: "Europeana", arena: "Are.na", pinterest: "Pinterest",
};

/* The light table's ceiling. A pull can run to a thousand across turns;
   past that it is a warehouse, and nobody is looking at image 900. */
const STRIP_MAX = 1000;

type FindMore = { q: string; only: string[]; medium?: string; from?: number; to?: number; key: string };
type LightTable = { query: string; items: Candidate[]; totals?: Record<string, number>; narrowed?: string;
  /* the search behind it, for the panel to go on with; absent when there is no more */
  more?: FindMore;
  /* when this set replaced the last: a new one starts at its top */
  at?: number };
type RefineAsk = { base: string; colour: string | null; light: string | null; mediums: string[]; from: number | null; to: number | null; sources: string[]; said: string };

/*
  A PULL adds to the strip; a new search replaces it.

  The server marks a continuation turn with pulled=true, because only it
  knows whether the model asked to continue or started again. Merging on
  anything softer — a query string that looks similar, a source in common —
  would eventually append one search onto an unrelated one, and the human
  would be scrolling someone else's search.
*/
function mergeCandidates(
  prev: LightTable | null,
  next: { query?: unknown; items: Candidate[]; totals?: Record<string, number>; pulled?: boolean; narrowed?: string; more?: FindMore },
): LightTable {
  const query = String(next.query ?? "");
  if (!prev || !next.pulled) return { query, items: next.items.slice(0, STRIP_MAX), totals: next.totals ?? {}, at: Date.now(), ...(next.more ? { more: next.more } : {}), ...(next.narrowed ? { narrowed: next.narrowed } : {}) };
  const totals = { ...(prev.totals ?? {}), ...(next.totals ?? {}) };
  const seen = new Set(prev.items.map((c) => c.source + ":" + c.remoteId));
  const items = prev.items.slice();
  for (const c of next.items) {
    if (items.length >= STRIP_MAX) break;
    const k = c.source + ":" + c.remoteId;
    if (!seen.has(k)) { seen.add(k); items.push(c); }
  }
  /* the label keeps every distinct probe behind the strip, not just the
     last pull's wording */
  const label = [...new Set([...prev.query.split(", "), ...query.split(", ")].filter(Boolean))].join(", ");
  return { ...prev, query: label, items, totals, more: next.more };
}

/** the panel as a stretch of the chat left it, and how far it had read */
function tableAfter(items: ThreadItem[]): { table: LightTable | null; mark: Record<string, Record<string, number>> } {
  let table: LightTable | null = null, mark: Record<string, Record<string, number>> = {};
  for (const x of items) if (x.type === "candidates") { table = mergeCandidates(table, x); mark = x.mark ?? {}; }
  return { table, mark };
}

function RefineBlock({ item, busy, platforms, onGo, onBack }: {
  item: Extract<ThreadItem, { type: "refine" }>;
  busy: boolean;
  /* every source switched on, so the platform row offers the whole reach and
     not only where the last search happened to land; null until known */
  platforms: string[] | null;
  onGo: (text: string, ask: RefineAsk) => void;
  onBack: () => void;
}) {
  const [hue, setHue] = useState(0);
  const [light, setLight] = useState(REFINE_LIGHT_ANY);
  const [p0, setP0] = useState(0);
  const [p1, setP1] = useState(REFINE_LAST);
  const [mediums, setMediums] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const fieldId = useId();

  const spent = item.sent !== null;
  const off = spent || busy;
  const flip = (set: React.Dispatch<React.SetStateAction<string[]>>, v: string) =>
    set((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]));
  const known = new Set(platforms ?? item.sources.map((s) => s.id));
  const avail = REFINE_PLATFORMS.filter((id) => known.has(id)).concat([...known].filter((id) => !REFINE_PLATFORMS.includes(id)));

  /* what the controls say, as words for the probes and facets for the tools.
     "any" is silence: it adds nothing to the sentence. */
  const years = periodYears(p0, p1);
  const words = [REFINE_HUES[hue], REFINE_LIGHTS[light]].filter((w) => w !== "any");
  const kinds = mediums.map((m) => m + "s");
  const said = custom.trim();
  const chosen = words.length > 0 || kinds.length > 0 || years !== null || said.length > 0 || picked.length > 0;

  const compose = () => {
    let s = "Refine the outside search for " + item.base;
    const narrow = [...words, ...kinds];
    if (narrow.length) s += ": narrow to " + listWords(narrow);
    if (years) s += (narrow.length ? ", " : ": ") + yearsPhrase(years);
    if (said) s += (narrow.length || years ? " — " : ": ") + said;
    if (picked.length) s += ". Search only " + listWords(picked.map((id) => SOURCE_NAME[id] ?? id)) + ".";
    else if (!s.endsWith(".")) s += ".";
    return s;
  };
  const go = () => { if (chosen && !off) onGo(compose(), {
    base: item.base,
    colour: hue ? REFINE_HUES[hue] : null, light: light === REFINE_LIGHT_ANY ? null : REFINE_LIGHTS[light],
    mediums, from: years?.from ?? null, to: years?.to ?? null, sources: picked, said,
  }); };

  if (spent && item.sent !== "-") {
    /* The refinement that went, kept as the block's receipt, and the way
       back out of it: the chat and the panel return to before it. A
       refinement that misses is an ordinary event: it should cost one click
       to undo, not a retyped search, and it should not need admitting to. */
    return (
      <div className="agent-refine is-spent">
        <span className="mono-label">refined</span>
        <p>{item.sent}</p>
        <button className="agent-refine__back" disabled={busy} onClick={onBack}>
          not what I meant, go back
        </button>
      </div>
    );
  }
  const remaining = item.remaining ?? null;
  return (
    <div className={"agent-refine" + (item.sent === "-" ? " is-passed" : "")}>
      <div className="agent-refine__head">
        <span className="mono-label">Refine the search</span>
        {/* The stakes, stated once: what is on the table against what is
            still out there. */}
        {typeof item.held === "number" && (
          <span className="agent-refine__scale mono-xs">
            {item.held} on the table
            {remaining && remaining > 0 ? " · about " + remaining.toLocaleString("en-GB") + " more" : ""}
          </span>
        )}
      </div>

      <div className="refine-scale">
        <span className="refine-k">colour</span>
        <div className="refine-track is-hue">
          <input
            type="range" min={0} max={REFINE_HUES.length - 1} value={hue} disabled={off}
            aria-label="Colour" aria-valuetext={REFINE_HUES[hue]}
            onChange={(e) => setHue(Number(e.target.value))}
          />
        </div>
        <span className={"refine-v" + (hue === 0 ? " is-any" : "")}>{REFINE_HUES[hue]}</span>
      </div>
      <div className="refine-scale">
        <span className="refine-k">light</span>
        <div className="refine-track is-light">
          <input
            type="range" min={0} max={REFINE_LIGHTS.length - 1} value={light} disabled={off}
            aria-label="Light" aria-valuetext={REFINE_LIGHTS[light]}
            onChange={(e) => setLight(Number(e.target.value))}
          />
        </div>
        <span className={"refine-v" + (light === REFINE_LIGHT_ANY ? " is-any" : "")}>{REFINE_LIGHTS[light]}</span>
      </div>
      <div className="refine-scale">
        <span className="refine-k">period</span>
        <div className="refine-track is-range">
          <span className="refine-rail" />
          <span
            className="refine-fill"
            style={{ left: "calc(5px + (100% - 10px) * " + p0 / REFINE_LAST + ")", width: "calc((100% - 10px) * " + (p1 - p0) / REFINE_LAST + ")" }}
          />
          <input
            type="range" min={0} max={REFINE_LAST} value={p0} disabled={off}
            aria-label="Period from" aria-valuetext={REFINE_PERIODS[p0]}
            onChange={(e) => setP0(Math.min(Number(e.target.value), p1))}
          />
          <input
            type="range" min={0} max={REFINE_LAST} value={p1} disabled={off}
            aria-label="Period to" aria-valuetext={REFINE_PERIODS[p1]}
            onChange={(e) => setP1(Math.max(Number(e.target.value), p0))}
          />
        </div>
        <span className={"refine-v" + (years ? "" : " is-any")}>{periodLabel(p0, p1)}</span>
      </div>

      <div className="refine-row">
        <span className="refine-k">medium</span>
        <div className="refine-chips">
          {REFINE_MEDIUMS.map((m) => (
            <button
              key={m} type="button"
              className={"refine-chip" + (mediums.includes(m) ? " is-on" : "")}
              aria-pressed={mediums.includes(m)} disabled={off}
              onClick={() => flip(setMediums, m)}
            >{m}</button>
          ))}
        </div>
      </div>
      {avail.length > 0 && (
        <div className="refine-row">
          <span className="refine-k">platforms</span>
          <div className="refine-chips">
            {avail.map((id) => (
              <button
                key={id} type="button"
                className={"refine-chip" + (picked.includes(id) ? " is-on" : "")}
                aria-pressed={picked.includes(id)} disabled={off}
                onClick={() => flip(setPicked, id)}
              >{SOURCE_NAME[id] ?? id}</button>
            ))}
          </div>
        </div>
      )}

      <div className="agent-refine__go">
        <label className="refine-k" htmlFor={fieldId}>Your own words</label>
        <textarea
          id={fieldId}
          rows={2}
          value={custom}
          disabled={off}
          placeholder="e.g. smoky interiors, no portraits, only works on paper"
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } }}
        />
      </div>
      {/* one verb. With nothing chosen there is nothing to press. */}
      <div className="agent-refine__acts">
        <button className="agent-refine__send" disabled={off || !chosen} onClick={go}>search</button>
      </div>
    </div>
  );
}

type HeadItem = Extract<ThreadItem, { type: "head" }>;
type ToolItem = Extract<ThreadItem, { type: "tool" }>;
const took = (a?: number, b?: number) => (a && b && b >= a ? ((b - a) / 1000).toFixed(1) + "s" : null);
/* ---- a turn's work: the task card ----
   Treatment C from the turns sandbox. A turn's work is ONE outlined card
   under one ATLAS, where it used to be a head narrating over a boxed row
   per step, the head flipping to "replied", and a second ATLAS on the reply.
   Closed, the card's line always says what is happening now: the lens at
   work, its task, how far through the plan, and a hairline of progress
   along its foot. Done, the same line is the turn's receipt: who worked, how
   many steps, how long. The chevron opens every step on one rail: done with
   its result, running with its lens's ident, still to come. Before the
   agent has answered there are no steps to show yet, so the turn is one
   thinking line. A run of rows with no head (the shortcut flows) is a card
   too, without a plan. */
/* a check that resolved this long ago is drawn resolved, not resolving */
const SETTLED_AFTER = 1500;
const settledAt = (end?: number) => !!end && Date.now() - end > SETTLED_AFTER;

function TaskTurn({ head, tools }: { head: HeadItem | null; tools: ToolItem[] }) {
  const [open, setOpen] = useState(false);
  const stepsId = useId();
  const plan = head?.plan ?? [];
  const total = Math.max(plan.length, tools.length);
  const running = tools.find((t) => t.status === "running");
  const done = tools.filter((t) => t.status === "done").length;
  const live = head ? head.status === "running" : !!running;

  if (!total) {
    if (!live) return null;
    return <p className="agent-think"><GlyphLoader size={15} working /><span className="agent-shim">{head?.what ?? "working"}…</span></p>;
  }

  /* what the line is on: the running step, or in the breath between two
     steps the one about to start; "writing the reply" only once every
     planned step is done */
  const cur = running?.tool ?? (live && done < plan.length ? plan[done] : undefined);
  const rm = cur ? toolMeta(cur) : undefined;
  const last = tools[tools.length - 1];
  const stalled = !!head && head.status === "done" && head.what === "stalled";
  const pct = live ? Math.min(1, (done + (running ? 0.5 : 0)) / total) : 1;
  const whos = [...new Set(tools.map((t) => toolMeta(t.tool)?.who ?? "atlas"))];
  const spent = head ? took(head.at, head.end) : took(tools[0]?.at, last?.end);
  const rows = live ? total : tools.length;

  return (
      <div className={"agent-task" + (open ? " is-open" : "") + (live ? "" : " is-done")}>
        <button
          type="button"
          className="agent-task__head"
          aria-expanded={open}
          aria-controls={open ? stepsId : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          {live ? (
            <>
              {cur ? <ToolCheck running mode={rm?.mode} size={13} /> : <GlyphLoader size={13} working />}
              <span className="agent-task__who">{rm?.who ?? "atlas"}</span>
              <span className="agent-task__txt ct-swap" key={cur ?? "between"}>
                <span className="agent-shim">
                  {cur ? (rm?.task ?? cur) : done ? "writing the reply" : (head?.what ?? "working")}…
                </span>
              </span>
              {plan.length > 0 && <span className="agent-task__n">{Math.min(done + (cur ? 1 : 0), total)}/{total}</span>}
            </>
          ) : (
            <>
              {stalled
                ? <ToolCheck running={false} rest settled size={13} />
                : <ToolCheck running={false} mode={last ? toolMeta(last.tool)?.mode : undefined} settled={settledAt(head?.end ?? last?.end)} size={13} />}
              <span className="agent-task__who">{whos.join(" · ")}</span>
              <span className="agent-task__txt ct-swap">
                {stalled ? "stalled" : head?.what === "stopped" ? "stopped" : tools.length === 1 ? (toolMeta(tools[0].tool)?.done ?? tools[0].tool) : tools.length + " steps"}
              </span>
              {spent && <span className="agent-task__n">{spent}</span>}
            </>
          )}
          <span className="agent-task__chev"><IconChevronDown width={12} height={12} /></span>
        </button>
        {open && (
          <ol className="agent-task__steps" id={stepsId}>
            {Array.from({ length: rows }, (_, k) => {
              const t = tools[k];
              const name = t ? t.tool : plan[k];
              const m = toolMeta(name);
              const st = !t ? "todo" : t.status === "running" ? "run" : "done";
              const time = t ? took(t.at, t.end) : null;
              return (
                <li
                  key={k}
                  className={"agent-step is-" + st}
                  title={t ? t.tool + (t.detail ? "(" + t.detail + ")" : "()") : undefined}
                >
                  <span className="agent-step__node">
                    {st === "todo"
                      ? <ToolCheck running={false} rest settled size={13} />
                      : <ToolCheck running={st === "run"} mode={m?.mode} settled={settledAt(t?.end)} size={13} />}
                  </span>
                  <span className="agent-step__body">
                    <span className="agent-step__t">
                      {st === "done" ? (m?.done ?? name) : st === "run" ? (m?.task ?? name) + "…" : (m?.task ?? name)}
                    </span>
                    <span className="agent-step__m">
                      {m?.who ?? "atlas"}{st === "run" ? " · working" : st === "done" && time ? " · " + time : ""}
                    </span>
                  </span>
                  {st === "done" && t?.result && <span className="agent-step__r" title={t.result}>{t.result.split(";")[0]}</span>}
                </li>
              );
            })}
          </ol>
        )}
        {plan.length > 0 && <span className="agent-task__bar" style={{ width: (pct * 100).toFixed(1) + "%" }} />}
      </div>
  );
}


/* ---- the offer strip ----
   One row of quick asks above the composer. It scrolls sideways — by wheel,
   by touch, or by pressing and pulling with the pointer — and whichever
   edge has more beyond it fades, so the row reads as continuing rather than
   cut. The fades are a mask on the track itself, so they hold over the
   panel's translucent ground. */
function OfferStrip({ opts, reveal, busy, onPick }: {
  opts: CtaOpt[];
  reveal: boolean;
  busy: boolean;
  onPick: (o: CtaOpt) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const read = () => setEdge({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read); ro.observe(el);
    return () => { el.removeEventListener("scroll", read); ro.disconnect(); };
  }, [opts]);
  /* a press and a pull is a scroll; a pull past a few pixels is not a click */
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  return (
    <div className={"agent-offers" + (edge.left ? " has-left" : "") + (edge.right ? " has-right" : "")}>
      <div
        ref={ref}
        className="agent-offers__track"
        role="group"
        aria-label="Quick asks"
        onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button !== 0) return; drag.current = { x: e.clientX, left: ref.current?.scrollLeft ?? 0, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current, el = ref.current;
          if (!d || !el || e.buttons === 0) return;
          const dx = e.clientX - d.x;
          if (!d.moved && Math.abs(dx) > 4) { d.moved = true; try { el.setPointerCapture(e.pointerId); } catch { /* not every pointer can be captured */ } }
          if (d.moved) el.scrollLeft = d.left - dx;
        }}
        onPointerUp={() => { setTimeout(() => { drag.current = null; }, 0); }}
        onPointerCancel={() => { drag.current = null; }}
        onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); e.preventDefault(); } }}
        onWheel={(e) => { const el = ref.current; if (el && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY; }}
      >
        {opts.map((o, i) => (
          <button
            key={o.key}
            type="button"
            className={"agent-cta agent-cta--pill agent-offers__cta" + (reveal ? " agent-cta--reveal" : "")}
            style={reveal ? { animationDelay: i * 60 + "ms" } : undefined}
            disabled={busy}
            onClick={() => onPick(o)}
          >
            <CtaFace opt={o} />
          </button>
        ))}
      </div>
    </div>
  );
}

function CtaFace({ opt }: { opt: CtaOpt }) {
  const Icon = ctaIcon(opt.key);
  const sub = opt.sub && !ARCH_NAMES.has(opt.sub) ? opt.sub : null;
  return (
    <>
      {Icon && <span className="agent-cta__i"><Icon width={15} height={15} /></span>}
      <span className="agent-cta__t">
        <span className="agent-cta__l">{opt.label}</span>
        {sub && <span className="agent-cta__s">{sub}</span>}
      </span>
    </>
  );
}

/* outcome icons: one stroke weight, one grid — folder, folder-check, drive */
function OutIcon({ kind }: { kind: OutRow["icon"] }) {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {kind === "drive" ? (
        <>
          <rect x="1.5" y="6.5" width="13" height="6" rx="1.5" />
          <path d="M4 6.5 5.8 3h4.4L12 6.5" />
          <circle cx="11.6" cy="9.5" r="0.9" fill="currentColor" stroke="none" />
        </>
      ) : kind === "check" ? (
        <path d="M3 8.5 6.5 12 13 4.5" />
      ) : (
        <>
          <path d="M1.5 5A1.5 1.5 0 0 1 3 3.5h3L7.5 5H13A1.5 1.5 0 0 1 14.5 6.5V11A1.5 1.5 0 0 1 13 12.5H3A1.5 1.5 0 0 1 1.5 11z" />
          {kind === "foldercheck" && <path d="M5.4 8.6 7.1 10.3 10.4 6.9" />}
        </>
      )}
    </svg>
  );
}

/** The tuning the page is server-rendered at. Shared, so the server and the first
 *  client render cannot disagree about which field was handed over. */
export const FIELD_DEFAULTS = { min: 0.82, mode: "blend" as const, edgesPerNode: 6 };

/* the chat panel's narrowest, and the field it always leaves showing */
const CHAT_MIN = 340, CHAT_SPARE = 160;

export default function GraphView({
  keyterms = [],
  initialGraph,
  readOnly = false,
}: {
  keyterms?: Keyterm[];
  /** The field, rendered on the server at FIELD_DEFAULTS. See app/page.tsx. */
  initialGraph?: { nodes: RawNode[]; edges: GEdge[] };
  /**
   * The hosted archive, where the middleware refuses every write and every
   * model call (see proxy.ts).
   *
   * Everything the FIELD does is client-side and still works: filtering,
   * sorting, releasing, panning, opening a card. What cannot work is anything
   * that leaves the browser. Knowing which is which up front is the whole
   * point of this flag: the alternative is a composer that invites a question
   * and answers it with a 403, which is what it used to do.
   */
  readOnly?: boolean;
}) {
  const dialogs = useDialogs();
  const router = useRouter();
  const initialNodeCount = initialGraph?.nodes.length ?? 0;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [minScore, setMinScore] = useState(FIELD_DEFAULTS.min);
  const [simMode, setSimMode] = useState<"blend" | "structure" | "color" | "aesthetic">(FIELD_DEFAULTS.mode);
  const [cap, setCap] = useState(80);
  const [panel, setPanel] = useState<"search" | "prompt">("prompt");
  const [conversationCollapsed, setConversationCollapsed] = useState(false);
  const [promptIds, setPromptIds] = useState<number[] | null>(null);
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [draft, setDraft] = useState("");
  const [promptBusy, setPromptBusy] = useState(false);
  /* the light table: outside finds on a TEMPORARY canvas docked to the
     panel's right edge, slid out from behind it. It opens DURING the turn —
     the moment the historian's row starts playing — and holds the images;
     the thread keeps only a one-line trace that can reopen it. */
  const [lightTable, setLightTable] = useState<LightTable | null>(null);
  const [ltBusy, setLtBusy] = useState(false);
  /* The search's odometer, held here because the server holds nothing between
     requests: query → source → how many that source has already handed over.
     Echoed back on every turn, which is the whole reason "pull more" can
     continue where the last pull stopped instead of re-reading page one. A
     ref, not state: nothing renders from it, and a re-render per pull would
     be a re-render for nobody. */
  const continuationRef = useRef<Record<string, Record<string, number>>>({});
  const [ltOpen, setLtOpen] = useState(false);
  /* the drawer of earlier conversations, out from the panel's left edge */
  const [histOpen, setHistOpen] = useState(false);
  /* which outside sources are switched on, for the refine card's platform
     row: every connected one, not only those the last search returned */
  const [connected, setConnected] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/connections").then((r) => r.json()).then((d: { connections?: { id: string; status?: string }[] }) => {
      if (!alive || !Array.isArray(d?.connections)) return;
      setConnected(d.connections.filter((c) => c.status !== "off").map((c) => c.id));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const toggleFilterTag = useCallback((name: string) => {
    setFilterTags((current) => current.includes(name)
      ? current.filter((item) => item !== name)
      : [...current, name]);
  }, []);
  const [searchQ, setSearchQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [openKind, setOpenKind] = useState<string | null>(null);
  /* a category with hundreds of terms (artist is 200+) needs a way in */
  const [termQ, setTermQ] = useState("");
  const TERM_SEARCH_AT = 12;
  const [sheetOpen, setSheetOpen] = useState(false); // mobile: the search/prompt bottom drawer
  const [filterSheetOpen, setFilterSheetOpen] = useState(false); // mobile: the filter drawer
  const [openFilterSec, setOpenFilterSec] = useState<string | null>(null); // one drawer section at a time

  const [selected, setSelected] = useState<number | null>(null);
  const [trail, setTrail] = useState<number[]>([]);

  /* The rail is its own row ABOVE the inspector and the stage
     (.work--railed), not a strip inside the stage. Selecting a card opens
     the inspector BELOW it, so the filter menu stays exactly where it was. */
  /* which room the collapsed panel is showing: null = the category list,
     a kind = that category's terms. Whether the panel is actually DEEP is
     derived later, from whether that room exists in kinds — never from the
     key alone. A drillKind pointing at a room that is not there (a stale
     value surviving a hot reload, a vocabulary that changed underneath it)
     used to put the track at translateX(-50%) with an EMPTY second pane:
     the category list slid out of view and the panel rendered as a void
     with a working footer. A dangling key now falls back to the category
     list, which is always a room that exists. */
  const [drillKind, setDrillKind] = useState<string | null>(null);
  const drillFindRef = useRef<HTMLInputElement | null>(null);
  /* The narrowing box is focused AFTER the traverse settles, and with
     preventScroll — the two halves of the fix for the room that rendered
     blank. autoFocus fired at mount, mid-slide, and the browser's
     scroll-into-view answered by scrolling the overflow:hidden viewport
     (scrollLeft 373) on top of the track's translateX(-378): both rooms
     ended off-screen. 300ms clears the 260ms traverse, and holds under
     reduced motion, where there is nothing to wait for anyway. */
  useEffect(() => {
    if (!drillKind) return;
    const t = window.setTimeout(() => drillFindRef.current?.focus({ preventScroll: true }), 300);
    return () => window.clearTimeout(t);
  }, [drillKind]);

  const [fieldSort, setFieldSort] = useState<FieldSortMode | null>(null);
  /* the home panel introduces itself: Atlas thinks, speaks, then its
     capabilities arrive one after another */
  const [boot, setBoot] = useState(0);
  const [liveCount, setLiveCount] = useState(0);
  /* the field goes first. The panel holds back until the pictures have
     actually arrived on screen, then slides in; a fallback releases it so an
     empty library can never strand it. */
  const [panelIn, setPanelIn] = useState(false);
  /* the archive is ready to be LOOKED AT: cards spawned, thumbnails decoded,
     canvas real. This is what releases the preloader -- and nothing more, so
     that the opening below still has an audience when the cover lifts. */
  const [assetsReady, setAssetsReady] = useState(false);
  /* the cover is off and the opening can play */
  const [revealed, setRevealed] = useState(false);

  /* depend on WHETHER cards exist, never on how many: the count is rewritten
     every 120ms as the field spawns, and depending on it restarted the timer
     on every tick so it never finished */
  const hasCards = liveCount > 0;
  /** thumbnails that have actually decoded, counted by the draw loop's loaders */
  const paintedRef = useRef(0);
  useEffect(() => { reportAtlasBoot(25); }, []);
  /*
    Loading: the archive has PICTURES ready, not merely cards.

    This is what the preloader waits on, so it has to mean the thing behind
    the cover is genuinely worth uncovering -- the thumbnails have decoded,
    not just been asked for.

    Gated on a count rather than a delay, because the delay that looks right
    against a warm local cache is far too short on a cold deployment. The
    backstop covers the case that should not happen: images that never arrive
    must not cost the reader the archive.
  */
  useEffect(() => {
    if (assetsReady) return;
    if (!hasCards) {
      reportAtlasBoot(45);
      /* an empty library has nothing to decode and must not wait for it */
      const t = setTimeout(() => setAssetsReady(true), initialNodeCount === 0 ? 0 : 2200);
      return () => clearTimeout(t);
    }
    const enough = Math.max(1, Math.min(liveCount, 18));
    const started = performance.now();
    reportAtlasBoot(55);
    const id = setInterval(() => {
      const decoded = Math.min(paintedRef.current, enough);
      reportAtlasBoot(55 + (decoded / enough) * 39);
      if (paintedRef.current < enough && performance.now() - started < 5000) return;
      clearInterval(id);
      setAssetsReady(true);
    }, 100);
    return () => clearInterval(id);
  }, [assetsReady, hasCards, initialNodeCount]);

  /* The final signal is deliberately rendered-state based. Hydration alone is
     not enough: the canvas must have a real bitmap, the first cards must exist
     (unless the library is empty), and the fonts that determine the chrome
     geometry must be settled.

     It no longer waits for the composer. The composer is part of the opening,
     and the opening cannot play until this signal has taken the cover away --
     waiting for it here is what made the whole introduction happen in the
     dark. */
  useEffect(() => {
    if (!assetsReady) return;
    let cancelled = false;
    let verifyTimer: ReturnType<typeof setTimeout> | undefined;
    let firstFrame = 0;
    let secondFrame = 0;

    const verify = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      const canvasReady = !!canvas && !!rect && rect.width > 0 && rect.height > 0
        && canvas.width > 0 && canvas.height > 0;
      const enough = Math.max(1, Math.min(liveCount, 18));
      const fieldReady = initialNodeCount === 0
        || (hasCards && paintedRef.current >= enough);
      if (canvasReady && fieldReady) {
        reportAtlasBoot(100, true);
        return;
      }
      verifyTimer = setTimeout(verify, 100);
    };

    reportAtlasBoot(96);
    void document.fonts.ready.catch(() => undefined).then(() => {
      if (cancelled) return;
      firstFrame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(verify);
      });
    });

    return () => {
      cancelled = true;
      if (verifyTimer) clearTimeout(verifyTimer);
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
    };
  }, [assetsReady, hasCards, initialNodeCount, liveCount]);

  /*
    Showing: the cover is off, so the opening can begin.

    Watched as an attribute rather than an event because four different paths
    end the boot -- the runtime's own exit, its 12s backstop, and the two
    fallbacks in AtlasPreloader when the runtime script never arrives at all.
    They agree on exactly one thing, which is this attribute. A session that
    has already booted starts "ready", so a revisit reveals from mount and
    behaves as it always did.
  */
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.atlasBoot === "ready") { setRevealed(true); return; }
    const obs = new MutationObserver(() => {
      if (root.dataset.atlasBoot !== "ready") return;
      obs.disconnect();
      setRevealed(true);
    });
    obs.observe(root, { attributes: true, attributeFilter: ["data-atlas-boot"] });
    return () => obs.disconnect();
  }, []);

  /* The draw loop reads performance.now(), so the wave is stamped in the same
     clock it will be measured against. Asked for less motion, it is stamped
     already spent: the pictures are simply there, with no branch added to the
     per-card path to say so. */
  useEffect(() => {
    if (!revealed || sim.current.revealAt !== null) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sim.current.revealAt = performance.now() - (still ? REVEAL_SPAN : 0);
  }, [revealed]);

  /*
    The panel arrives last, after the pictures it slides over.

    Letting it in while the field is still filling makes the opening read as
    one jumbled moment: a control to type into, over a picture still
    assembling. The order should be legible -- cards, then images, then the
    thing you type into -- so it waits out the picture wave and then takes a
    beat, which is what makes it read as its own move rather than the tail of
    the previous one.

    On a revisit there is no cover and the wave has long since run, so the
    remaining span is zero and only the beat is left.
  */
  useEffect(() => {
    if (panelIn || !revealed) return;
    const started = sim.current.revealAt;
    const waveLeft = started === null
      ? REVEAL_SPAN
      : Math.max(0, REVEAL_SPAN - (performance.now() - started));
    const t = setTimeout(() => setPanelIn(true), waveLeft + 420);
    return () => clearTimeout(t);
  }, [panelIn, revealed]);
  /* every step is reversible: a snapshot of the conversation before it, plus
     the action that produced it, so Back rewinds and Retry runs it again */
  const stepsRef = useRef<Exchange[]>([]);
  const [steps, setSteps] = useState(0);
  const [copied, setCopied] = useState<number | null>(null);
  const ledger = useRef<{ t: string; who: string; what: string }[]>([]);
  const pendingFolder = useRef<{ id: number; name: string } | null>(null);

  /* the grab thumb is REAL: drag a drawer down to dismiss it */
  const grabRef = useRef<{ startY: number; el: HTMLElement | null } | null>(null);
  function grabDown(e: React.PointerEvent) {
    const el = (e.currentTarget as HTMLElement).parentElement;
    grabRef.current = { startY: e.clientY, el };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (el) el.style.transition = "none";
  }
  function grabMove(e: React.PointerEvent) {
    const d = grabRef.current;
    if (!d?.el) return;
    const dy = Math.max(0, e.clientY - d.startY);
    d.el.style.transform = "translateY(" + dy + "px)";
  }
  function grabUp(e: React.PointerEvent, close: () => void) {
    const d = grabRef.current;
    grabRef.current = null;
    if (!d?.el) return;
    const el = d.el;
    const dy = Math.max(0, e.clientY - d.startY);
    el.style.transition = "";
    if (dy > 70) {
      close();
      requestAnimationFrame(() => { el.style.transform = ""; });
    } else {
      el.style.transform = "";
    }
  }
  /* Connections are OFF until asked for. The threads are the most active
     thing on a first landing and they pull the eye away from the images --
     and while the tagging is still being refined, what they assert is weaker
     than how loudly they assert it. The choice persists: someone who turns
     them on has said they want them, and should not have to say it again on
     every visit. Read in an effect, not the initializer, so the server and
     first client paint agree. */
  const [showWires, setShowWires] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem("atlas-wires") === "on") setShowWires(true); } catch { /* blocked storage */ }
  }, []);
  const setWires = (on: boolean) => {
    setShowWires(on);
    try { localStorage.setItem("atlas-wires", on ? "on" : "off"); } catch { /* blocked storage */ }
  };
  const [edgeTip, setEdgeTip] = useState<{ x: number; y: number; title: string; desc: string | null } | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastQueryRef = useRef("");


  /* thinking (0) -> the greeting (1) -> the capabilities, in sequence (2) */
  const skipBootRef = useRef(false);
  /* asleep: the panel empty, no opener at all. The film asks for it so a
     take can open on an empty panel, hold, and then wake Atlas -- and so
     the clear at the end lands on the same empty panel the take began on,
     which is what lets the loop join. Never set by the app itself. */
  const sleepRef = useRef(false);
  /* the film's ask for the intro, as state so the boot effect below runs
     on it; the ref remembers which ask has already played */
  const [intro, setIntro] = useState<{ at: number; delay: number } | null>(null);
  const introRanRef = useRef(0);
  /* The listeners live outside the boot effect, which returns early until
     the panel is in. The standby frame is asked to sleep the moment its
     field is up -- before its panel has mounted -- and an ask that lands
     then must still hold, so it is kept in refs and state and honoured
     whenever the boot effect next runs. Nothing but the film sends these. */
  useEffect(() => {
    const onIntro = (e: Event) => {
      sleepRef.current = false;
      setIntro({ at: Date.now(), delay: Number((e as CustomEvent).detail?.delay) || 0 });
    };
    const onSleep = () => { sleepRef.current = true; setIntro(null); setBoot(-1); };
    window.addEventListener("atlas:intro", onIntro);
    window.addEventListener("atlas:sleep", onSleep);
    return () => {
      window.removeEventListener("atlas:intro", onIntro);
      window.removeEventListener("atlas:sleep", onSleep);
    };
  }, []);
  /** the home block's own height, remembered so a drain can land ON it */
  const homeHRef = useRef(0);
  useEffect(() => {
    if (!panelIn || panel !== "prompt" || thread.length > 0) return;
    /* Straight to the finished state after a Clear. The intro is a
       first-impression sequence -- Atlas thinks, speaks, then its
       capabilities arrive -- and each stage makes the panel taller. Replayed
       after a drain it read as the window collapsing and then swelling back
       up over more than a second, which is not a greeting, it is a bounce.
       Seen once per visit is the point of it. */
    let a = 0, b = 0, d = 0;
    const play = () => {
      setBoot(0);
      a = window.setTimeout(() => setBoot(1), 900);
      b = window.setTimeout(() => setBoot(2), 1320);
    };
    /* The film's two asks. atlas:intro plays the intro again once the
       recorder is rolling -- a take has to wait for the field to settle,
       long after the intro played on its own -- and with a delay it first
       empties the panel and holds, so the take opens on nothing and Atlas
       wakes into it. atlas:sleep empties the panel and keeps it empty
       through a clear, so the take can end on the frame it began on. */
    if (intro && intro.at !== introRanRef.current) {
      introRanRef.current = intro.at;
      if (intro.delay > 0) { setBoot(-1); d = window.setTimeout(play, intro.delay); }
      else play();
    } else if (sleepRef.current) {
      setBoot(-1);
    } else if (skipBootRef.current) {
      skipBootRef.current = false;
      setBoot(2);
    } else {
      play();
    }
    return () => { clearTimeout(a); clearTimeout(b); clearTimeout(d); };
  }, [panel, thread.length, panelIn, intro]);

  /* Remember what the resting panel measures, while it is resting.

     Sampled to a settled value rather than read once: boot reaching 2 is
     the moment the capabilities START arriving, each on its own staggered
     reveal, so a single reading there caught the block half built -- 84px
     against a true 173 -- and floored the drain at less than half the
     right height. Keeping the largest reading over the following second
     lands on the finished size. */
  useEffect(() => {
    if (thread.length > 0 || boot < 2) return;
    let raf = 0;
    const until = performance.now() + 1200;
    const sample = () => {
      const sc = document.querySelector(".chatscroll") as HTMLElement | null;
      if (sc && !sc.style.minHeight) homeHRef.current = Math.max(homeHRef.current, sc.scrollHeight);
      if (performance.now() < until) raf = requestAnimationFrame(sample);
    };
    raf = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(raf);
  }, [thread.length, boot]);

  /* the composer starts one line tall and grows only when the draft does
     (Shift+Enter adds lines), like the chatgpt field */
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [draft]);

  /* the first thing asked becomes the conversation's TOPIC: the rail input
     locks read-only around it and titles the chat below */
  const topic = thread.find((m): m is Extract<ThreadItem, { type: "msg" }> => m.type === "msg" && m.role === "user")?.content
    /* a chat opened from a capability rather than a typed ask is still a chat, and needs a name in the list;
       one that only holds an answer is named by that answer */
    ?? (thread.some((m) => m.type === "skills") ? "Everything I can do"
      : thread.some((m) => m.type === "timeline") ? "Ledger"
      : thread.find((m): m is Extract<ThreadItem, { type: "msg" }> => m.type === "msg")?.content.slice(0, 48) ?? null);

  /* The thread as turns: a request, and everything that followed it. The
     request is where a turn starts and where going back lands. */
  const turns = useMemo(() => {
    const out: { ask: number | null; items: number[] }[] = [];
    thread.forEach((x, i) => {
      if (x.type === "msg" && x.role === "user") out.push({ ask: i, items: [] });
      else {
        if (!out.length) out.push({ ask: null, items: [] });
        out[out.length - 1].items.push(i);
      }
    });
    return out;
  }, [thread]);
  /* What has just been said is swept in; what was already there is simply
     there: a conversation opened from History, one brought back, or the
     panel shown again. So each item remembers when it was first drawn. */
  const bornRef = useRef(new WeakMap<ThreadItem, number>());
  const quietRef = useRef(false);
  const isFresh = (x: ThreadItem) => {
    let b = bornRef.current.get(x);
    if (b === undefined) { b = quietRef.current ? 0 : Date.now(); bornRef.current.set(x, b); }
    return Date.now() - b < 600;
  };
  useEffect(() => { quietRef.current = false; }, [thread]);
  /* a live set of suggestions ends the thread: the offers above the
     composer step aside, so only one set of next moves shows at a time */
  const lastItem = thread[thread.length - 1];
  const suggesting = !!lastItem && (lastItem.type === "ctas" || lastItem.type === "pick") && !lastItem.picked;
  const toolRunning = thread.some((x) => x.type === "tool" && x.status === "running");
  /* the composer: an image waiting to go, and the turn that is running, so
     it can be stopped */
  const [attached, setAttached] = useState<Attached | null>(null);
  const filesRef = useRef(new Map<string, File>());
  const [aside, setAside] = useState<{ n: number; thread: ThreadItem[]; canvas: CanvasState; steps: Exchange[];
    table: LightTable | null; open: boolean; mark: Record<string, Record<string, number>> } | null>(null);
  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const headRunning = thread.some((x) => x.type === "head" && x.status === "running");

  /* ---- History: the panel's memory ----
     One open chat, the rest in a list. The list is every conversation this
     browser has had, newest activity first; the open one is a member of it
     like any other and carries the dot. Typing continues the open one and
     brings it to the top; New starts an empty one and the last stays where
     it was. Kept in localStorage (lib/conversations.ts): the hosted copy
     must not remember one visitor's chats for the next, and locally one
     browser is the whole audience. */
  const [convos, setConvos] = useState<Convo<ThreadItem>[]>([]);
  const [currentId, setCurrentId] = useState("");
  const convosReady = useRef(false);
  /* a conversation being removed must not be written back by the sync
     below while its thread is still draining out of the panel */
  const deadIds = useRef(new Set<string>());
  useEffect(() => {
    setConvos(loadConvos<ThreadItem>());
    setCurrentId(newConvoId());
    convosReady.current = true;
  }, []);
  /* whatever the panel holds IS the open conversation: every change to the
     thread or the field it left behind lands in the list. An empty
     conversation is not kept, so a fresh panel adds nothing. at moves only
     when the thread grows -- re-reading is not activity. */
  useEffect(() => {
    if (!convosReady.current || !currentId || deadIds.current.has(currentId)) return;
    setConvos((prev) => {
      const i = prev.findIndex((c) => c.id === currentId);
      const was = i >= 0 ? prev[i] : null;
      if (!was && thread.length === 0) return prev;
      if (was && was.thread === thread && was.promptIds === promptIds && was.fieldSort === fieldSort && was.filterTags === filterTags && was.lightTable === lightTable) return prev;
      const grew = !was || was.thread.length !== thread.length;
      const next: Convo<ThreadItem> = {
        id: currentId,
        /* gone back to before the first request, it is about nothing yet */
        topic: (thread.length && was?.thread.length ? was.topic : "") || topic || "",
        createdAt: was?.createdAt ?? Date.now(),
        at: grew || !was ? Date.now() : was.at,
        thread, promptIds, fieldSort, filterTags, lightTable,
      };
      return i >= 0 ? prev.map((c, k) => (k === i ? next : c)) : [next, ...prev];
    });
  }, [thread, promptIds, fieldSort, filterTags, lightTable, currentId, topic]);
  useEffect(() => {
    if (!convosReady.current) return;
    const t = setTimeout(() => saveConvos(convos), 250);
    return () => clearTimeout(t);
  }, [convos]);
  const histRows = useMemo(() => convos.filter((c) => c.thread.length > 0).sort((a, b) => b.at - a.at), [convos]);
  const headTopic = thread.length ? convos.find((c) => c.id === currentId)?.topic || topic : null;
  /* the times in the list ("4 min") keep up while it is out */
  const [, histTick] = useState(0);
  useEffect(() => {
    if (!histOpen) return;
    const t = setInterval(() => histTick((n) => n + 1), 30_000);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setHistOpen(false); };
    window.addEventListener("keydown", esc);
    return () => { clearInterval(t); window.removeEventListener("keydown", esc); };
  }, [histOpen]);
  /* a stored thread comes back at rest: nothing is still running, and a
     refinement fork that was live when the page closed is passed over */
  const restoreItem = (x: ThreadItem): ThreadItem => {
    if (x.type === "tool") return { ...x, status: "done" };
    if (x.type === "head") return { ...x, status: "done" };
    if (x.type === "refine" && x.sent === null) return { ...x, sent: "-" };
    return x;
  };
  function openConvo(id: string) {
    const c = convos.find((x) => x.id === id);
    setHistOpen(false);
    if (!c || id === currentId) return;
    if (promptBusy) stopPrompt(false);
    /* the drawer takes 360ms to leave; the chat arrives as it goes, so the
       sliver at the right does not flick to the new one before the old one
       is out of the way */
    setTimeout(() => {
      setCurrentId(id);
      quietRef.current = true;
      setThread(c.thread.map(restoreItem));
      setAside(null); setAttached(null);
      setPromptIds(c.promptIds);
      setFieldSort((c.fieldSort as FieldSortMode | null) ?? null);
      setFilterTags(c.filterTags ?? []);
      setLightTable((c.lightTable as typeof lightTable) ?? null);
      setLtOpen(false);
      stepsRef.current = [];
      setSteps(0);
      continuationRef.current = {};
      logLedger("you", "opened “" + c.topic + "”");
    }, 240);
  }
  function removeConvo(id: string) {
    setConvos((prev) => prev.filter((c) => c.id !== id));
    if (id === currentId) { deadIds.current.add(id); setHistOpen(false); clearPrompt(); }
  }
  function clearHistory() {
    setConvos((prev) => prev.filter((c) => c.id === currentId));
  }

  /* the conversation keeps its newest message in view, like the analysis chat */
  useEffect(() => {
    if (!conversationCollapsed) {
      const sc = threadEndRef.current?.closest<HTMLElement>(".chatscroll");
      sc?.scrollTo({ top: restOf(sc), behavior: "smooth" });
    }
  }, [thread, promptBusy, conversationCollapsed]);

  /* dropdowns close on outside click or Escape */
  useEffect(() => {
    if (!openKind) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".graph-catwrap")) setOpenKind(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      document.getElementById("graph-filter-trigger-" + openKind)?.focus();
      setOpenKind(null);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [openKind]);

  /* live search settles for a beat before the field re-pools, so typing
     does not thrash the spawn animations */
  useEffect(() => {
    const t = setTimeout(() => setAppliedQ(searchQ.trim().toLowerCase()), 250);
    return () => clearTimeout(t);
  }, [searchQ]);

  /* the narrowing box belongs to whichever category is open, not to the rail.
     drillKind is in here because inside the collapsed panel openKind stays
     "all" while the category underneath changes — without it, a query typed
     into ARTIST would still be filtering MOOD after you backed out. */
  useEffect(() => { setTermQ(""); }, [openKind, openFilterSec, drillKind]);
  const narrowTerms = useCallback((items: Keyterm[]) => {
    const q = termQ.trim().toLowerCase();
    return q ? items.filter((t) => t.name.toLowerCase().includes(q)) : items;
  }, [termQ]);

  /* the keyterm vocabulary grouped the way the analysis writes it */
  const kinds = useMemo(() => {
    const groups = KIND_ORDER
      .map((k) => ({ kind: k as string, items: keyterms.filter((t) => t.kind === k) }))
      .filter((g) => g.items.length > 0);
    const known = new Set<string>(KIND_ORDER);
    const rest = keyterms.filter((t) => !known.has(t.kind));
    /* the remainder JOINS the manual group rather than becoming a second
       {kind:"tag"} — two groups with one kind meant two identical React keys
       everywhere kinds is mapped, and duplicate keys do not merely warn:
       they scramble which subtree gets which state on re-render */
    if (rest.length) {
      const manual = groups.find((g) => g.kind === "tag");
      if (manual) manual.items = [...manual.items, ...rest];
      else groups.push({ kind: "tag", items: rest });
    }
    return groups;
  }, [keyterms]);
  /* Checked terms are OR within a facet and AND across them.

     They used to be AND everywhere -- every() over the flat list -- and for
     the three facets holding exactly one value per image (work, carrier,
     period) that made any second tick a guaranteed nothing: an image cannot be
     of the 1930s AND the 1940s, so ticking 1930s (13) and 1940s (13) emptied a
     field that should hold 26. The counts beside the terms were telling the
     truth and the field was contradicting them.

     Across facets AND is still right and still what the eye expects: period
     1930s with work photograph is narrower than either alone. Within one facet
     the question is "or", because a facet's values are alternatives -- which is
     also why the arithmetic comes out, 13 and 13 giving 26 on a facet whose
     values cannot overlap, and something under the sum on one whose can. */
  const filterGroups = useMemo(() => {
    if (!filterTags.length) return [] as string[][];
    const kindOf = new Map(keyterms.map((t) => [t.name, t.kind]));
    const byKind = new Map<string, string[]>();
    for (const name of filterTags) {
      /* a term whose kind is outside the vocabulary groups with the manual
         tags, exactly as it does in `kinds` -- so it behaves here the way it
         looks in the panel */
      const k = kindOf.get(name) ?? "tag";
      const got = byKind.get(k);
      if (got) got.push(name);
      else byKind.set(k, [name]);
    }
    return [...byKind.values()];
  }, [filterTags, keyterms]);

  const matchesFilters = useCallback(
    (tags: string[]) => filterGroups.every((group) => group.some((t) => tags.includes(t))),
    [filterGroups],
  );

  const [raw, setRaw] = useState<{ nodes: RawNode[]; edges: GEdge[] }>(
    initialGraph ?? { nodes: [], edges: [] }
  );
  const [tip, setTip] = useState<{ id: number; label: string; x: number; y: number } | null>(null);
  const [linking, setLinking] = useState(false);
  const [collections, setCollections] = useState<{ id: number; name: string; depth: number }[]>([]);

  useEffect(() => {
    fetch("/api/collections").then((r) => r.json()).then((d) => setCollections(d.collections ?? [])).catch(() => {});
  }, []);

  /* the contextual door: a folder row's Save… arrives as ?save=<id> and
     drops straight into the same save flow the other three doors use */
  const searchParams = useSearchParams();
  useEffect(() => {
    if (!collections.length) return;
    const c = collections.find((x) => x.id === Number(searchParams.get("save")));
    if (!c) return;
    router.replace("/", { scroll: false });
    setPanel("prompt");
    setSheetOpen(true);
    void dispatchCta("folder:" + c.id, c.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collections, searchParams]);

  const sim = useRef<{
    nodes: GNode[]; edges: GEdge[]; byId: Map<number, GNode>;
    scale: number; ox: number; oy: number;
    dragging: GNode | null; panning: boolean; lastX: number; lastY: number;
    downX: number; downY: number;
    raf: number; images: Map<number, { lo?: HTMLImageElement; hi?: HTMLImageElement }>;
    hovered: GNode | null;
    hoveredEdge: GEdge | null;
    live: Map<number, { born: number; dying: number | null }>;
    wiring: { from: GNode; toX: number; toY: number } | null;
    /* when the opening wave started; null while the preloader still has the
       screen, after which every card holds its skeleton */
    revealAt: number | null;
  }>({
    nodes: [], edges: [], byId: new Map(),
    scale: 0.55, ox: 0, oy: 0,
    dragging: null, panning: false, lastX: 0, lastY: 0,
    downX: 0, downY: 0,
    raf: 0, images: new Map(),
    hovered: null,
    hoveredEdge: null,
    live: new Map(),
    wiring: null,
    revealAt: null,
  });

  const capRef = useRef(cap); capRef.current = cap;
  const showWiresRef = useRef(showWires); showWiresRef.current = showWires;
  const fieldSortRef = useRef<FieldSortMode | null>(null);

  // deep link: /?panel=prompt opens straight into prompt discovery
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("panel") === "prompt") setPanel("prompt");
  }, []);

  /* ---- data (metadata only; images stream per card) ----
     The effect ABORTS on cleanup: dev StrictMode mounts effects twice, and
     without the abort two identical fetches raced at load. The loser's
     setRaw landed ~0.5s after the field had spawned, rebuilt the pool, and
     the whole canvas visibly loaded twice. */
  const loadGraph = useCallback(async (signal?: AbortSignal) => {
    const d = await fetch("/api/graph?min=" + minScore + "&mode=" + simMode, { signal }).then((r) => r.json());
    setRaw({ nodes: d.nodes, edges: d.edges });
  }, [minScore, simMode]);
  /* What the server already handed over, so mounting does not immediately
     refetch a field that is already correct and rebuild the canvas under the
     reader. Anything the tune controls ask for beyond that is fetched as
     before. */
  const served = useRef(initialGraph ? FIELD_DEFAULTS.min + "|" + FIELD_DEFAULTS.mode : "");
  useEffect(() => {
    const want = minScore + "|" + simMode;
    if (served.current === want) return;
    const ac = new AbortController();
    loadGraph(ac.signal)
      .then(() => { served.current = want; })
      .catch(() => {});
    return () => ac.abort();
  }, [loadGraph, minScore, simMode]);

  /* ---- pool + homes: keyterm filter and prompt results narrow the pool;
     every pool image gets its fixed spiral home on the plane. Prompt matches
     are packed rank-first, so the best matches materialise at the centre. ---- */
  /* the search query narrows the pool ONLY in search mode — a leftover query
     must never silently intersect prompt results. Deriving the EFFECTIVE
     query (instead of depending on the mode itself) also means toggling
     Search/Prompt with no query never rebuilds the field. */
  const effectiveQ = panel === "search" ? appliedQ : "";

  useEffect(() => {
    const s = sim.current;
    let pool = filterTags.length ? raw.nodes.filter((n) => matchesFilters(n.tags)) : raw.nodes;
    const q = effectiveQ;
    if (q) {
      pool = pool.filter((n) =>
        n.label.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)));
    }
    if (promptIds) {
      const rank = new Map(promptIds.map((id, i) => [id, i]));
      pool = pool.filter((n) => rank.has(n.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    /* the Curator's sort: homes are handed out pool-order, so ordering the
       pool re-orders the whole layout */
    fieldSortRef.current = fieldSort;
    if (fieldSort) pool = [...pool].sort((a, b) => sortKey(a, fieldSort) - sortKey(b, fieldSort));

    const nodes: GNode[] = pool.map((n) => ({ ...n, x: 0, y: 0 }));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges = raw.edges.filter((e) => byId.has(e.source) && byId.has(e.target));

    if (fieldSort) {
      /* a sorted field reads as a GRID: row-major, top to bottom, no jitter */
      const cols = Math.max(4, Math.ceil(Math.sqrt(nodes.length * 1.5)));
      const rows = Math.ceil(nodes.length / cols);
      nodes.forEach((n, i) => {
        n.x = ((i % cols) - (cols - 1) / 2) * GRID_X;
        n.y = (Math.floor(i / cols) - (rows - 1) / 2) * GRID_Y;
      });
    } else {
      nodes.forEach((n, i) => {
        const { cx, cy } = spiralCell(i);
        n.x = cx * CELL + (hash01(n.id * 3 + 1) - 0.5) * 110;
        n.y = cy * CELL + (hash01(n.id * 5 + 2) - 0.5) * 110;
      });
    }

    s.nodes = nodes;
    s.byId = byId;
    s.edges = edges;
    s.live = new Map();
    s.hovered = null;
  }, [raw, filterTags, matchesFilters, promptIds, effectiveQ, fieldSort]);

  /* recentre camera when the arrangement itself changes */
  useEffect(() => {
    const s = sim.current;
    s.ox = 0; s.oy = 0;
    s.scale = 0.55;
    if (fieldSort) {
      /* a top-to-bottom grid greets you at its top row, not its middle
         (the pool effect above has already laid out s.nodes) */
      const n = s.nodes.length;
      const cols = Math.max(4, Math.ceil(Math.sqrt(n * 1.5)));
      const rows = Math.ceil(n / cols);
      const topY = -((rows - 1) / 2) * GRID_Y;
      const h = wrapRef.current?.clientHeight ?? 800;
      s.oy = 140 - h / 2 - topY * s.scale;
    }
    /* a handful of results is an answer: all of it belongs in sight, in the
       part of the canvas the open panels leave free */
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (wrap && s.nodes.length > 0 && s.nodes.length <= 60 && raw.nodes.length > 60) {
      let l = wrap.left, r = wrap.right, b = wrap.bottom;
      const chat = document.querySelector(".graph-below--chat:not(.is-collapsed)")?.getBoundingClientRect();
      if (chat && chat.width > 0) {
        if (chat.width > wrap.width * 0.8) b = Math.min(b, chat.top); // a phone's sheet
        else r = Math.min(r, chat.left);
      }
      const insp = document.querySelector(".inspector-shell")?.getBoundingClientRect();
      if (insp && insp.width > 0 && insp.right < r) l = Math.max(l, insp.right);
      const fw = r - l, fh = b - wrap.top;
      if (fw > 160 && fh > 120) {
        const xs = s.nodes.map((n) => n.x), ys = s.nodes.map((n) => n.y);
        const x0 = Math.min(...xs) - CARD_W, x1 = Math.max(...xs) + CARD_W, y0 = Math.min(...ys) - 120, y1 = Math.max(...ys) + 120;
        const fit = Math.max(0.3, Math.min(0.8, fw / (x1 - x0), fh / (y1 - y0)));
        s.scale = fit;
        s.ox = (l + r) / 2 - (wrap.left + wrap.right) / 2 - ((x0 + x1) / 2) * fit;
        s.oy = (wrap.top + b) / 2 - (wrap.top + wrap.bottom) / 2 - ((y0 + y1) / 2) * fit;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterTags, promptIds, effectiveQ, fieldSort]);

  /* ---- render loop: spawn management + paint ---- */
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    const s = sim.current;

    const fitCanvas = () => {
      const r = wrap.getBoundingClientRect();
      /* The world is anchored to the stage CENTRE below (W/2 + s.ox), so a
         stage that narrows by Δ slides the whole field — including the card
         just clicked — Δ/2 to the left in one frame. Opening the inspector
         moved everything ~300px sideways. Compensating ox by half the width
         change keeps the world still while the box around it changes. */
      const prevW = canvas.width / devicePixelRatio;
      if (prevW > 0 && r.width > 0) s.ox += (prevW - r.width) / 2;
      canvas.width = r.width * devicePixelRatio;
      canvas.height = r.height * devicePixelRatio;
      canvas.style.width = r.width + "px";
      canvas.style.height = r.height + "px";
      if (r.width > 0 && r.height > 0 && canvas.width > 0 && canvas.height > 0) {
        reportAtlasBoot(40);
      }
    };
    fitCanvas();
    const ro = new ResizeObserver(fitCanvas);
    ro.observe(wrap);

    const css = getComputedStyle(document.documentElement);
    const colAccent = () =>
      css.getPropertyValue("--accent").trim() ||
      css.getPropertyValue("--text-primary").trim() ||
      "#ffffff";
    const colBg = () => css.getPropertyValue("--bg").trim() || "#020202";
    const colSurface = () => css.getPropertyValue("--surface").trim() || "#0d0d0d";
    const colStrong = () => css.getPropertyValue("--border-strong").trim() || "#555";
    const colMuted = () => css.getPropertyValue("--text-muted").trim() || "#7b7b7b";
    const colLine = () => css.getPropertyValue("--network-line").trim() || "#c0c0c0";

    let lastLiveSync = 0;

    function step() {
      const nowT = performance.now();
      const W = canvas.width, H = canvas.height;

      // visible world rect
      const vw = W / devicePixelRatio / s.scale, vh = H / devicePixelRatio / s.scale;
      const vx0 = (-W / 2 / devicePixelRatio - s.ox) / s.scale;
      const vy0 = (-H / 2 / devicePixelRatio - s.oy) / s.scale;
      const vx1 = vx0 + vw, vy1 = vy0 + vh;
      const margin = CARD_W * 1.6;

      /* ---- Spawn management (throttled): cards inside the viewport come
         alive nearest-centre-first until the cap; cards that left the ground
         fade out and free their slot. ---- */
      if (nowT - lastLiveSync > 120) {
        lastLiveSync = nowT;
        const cx = (vx0 + vx1) / 2, cy = (vy0 + vy1) / 2;
        const inView: { n: GNode; d: number }[] = [];
        for (const n of s.nodes) {
          if (n.x > vx0 - margin && n.x < vx1 + margin && n.y > vy0 - margin && n.y < vy1 + margin) {
            inView.push({ n, d: (n.x - cx) ** 2 + (n.y - cy) ** 2 });
          }
        }
        inView.sort((a, b) => a.d - b.d);

        /* Zoom-aware budget: cards on a zoomed-out canvas cover few pixels,
           so the live cap scales with 1/scale^2 and the view FILLS instead of
           floating a handful of cards on black. Spawns are metered per tick,
           so a zoom-out or a fast pan streams cards in waves rather than
           decoding hundreds of thumbnails in one frame. */
        const zoomBoost = Math.max(1, (0.55 / s.scale) ** 2);
        const effCap = Math.min(s.nodes.length, Math.round(capRef.current * zoomBoost));

        const inViewIds = new Set(inView.map((v) => v.n.id));
        for (const [id, st] of s.live) {
          if (!inViewIds.has(id) && !st.dying) st.dying = nowT;
        }
        let alive = 0;
        for (const st of s.live.values()) if (!st.dying) alive++;
        let spawned = 0;
        for (const { n } of inView) {
          if (alive >= effCap || spawned >= 60) break;
          const st = s.live.get(n.id);
          if (!st) { s.live.set(n.id, { born: nowT, dying: null }); alive++; spawned++; }
          else if (st.dying) { st.dying = null; alive++; }
        }
        for (const [id, st] of s.live) {
          if (st.dying && nowT - st.dying > 300) s.live.delete(id);
        }
        setLiveCount(alive);
      }

      /* ---- Paint ---- */
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = colBg();
      ctx.fillRect(0, 0, W, H);
      ctx.setTransform(
        s.scale * devicePixelRatio, 0, 0, s.scale * devicePixelRatio,
        (W / 2 + s.ox * devicePixelRatio), (H / 2 + s.oy * devicePixelRatio),
      );

      const tS = nowT * SWAY_W;
      const px = (n: GNode) => n === s.dragging ? n.x : n.x + swayX(n.id, tS);
      const py = (n: GNode) => n === s.dragging ? n.y : n.y + swayY(n.id, tS);
      const fadeOf = (id: number) => {
        const st = s.live.get(id);
        if (!st) return 0;
        if (st.dying) return Math.max(0, 1 - (nowT - st.dying) / 300);
        return easeOut(Math.min(1, (nowT - st.born) / 300));
      };

      const accent = colAccent();
      const surface = colSurface();
      const strong = colStrong();
      const muted = colMuted();
      const lineCol = colLine();

      /* Wires between live cards: ONE quiet language. Every established
         connection is the same thin thread in the network-line colour;
         what KIND of connection it is lives in the diptych, not the paint. */
      if (showWiresRef.current && !fieldSortRef.current) for (const e of s.edges) {
        const fa = fadeOf(e.source), fb = fadeOf(e.target);
        if (fa <= 0 || fb <= 0) continue;
        const a = s.byId.get(e.source)!, b = s.byId.get(e.target)!;
        const { ax, ay, bx, by, dir } = wireEnds(a, b, px(a), py(a), px(b), py(b));
        const k = Math.max(40, Math.abs(bx - ax) * 0.5);
        const isHover = e === s.hoveredEdge;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.bezierCurveTo(ax + dir * k, ay, bx - dir * k, by, bx, by);
        /* the wire under the cursor answers in the active interaction color */
        ctx.lineWidth = (isHover ? 1.4 : 0.7) / Math.max(0.6, s.scale);
        ctx.strokeStyle = isHover ? accent : lineCol;
        ctx.globalAlpha = isHover ? 0.95 : (0.24 + e.score * 0.22) * Math.min(fa, fb);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1 / Math.max(0.6, s.scale);

      /* Live connection wire: dotted circles walking the curve while a
         connection is being drawn; it solidifies into a line on drop. */
      if (s.wiring) {
        const f = s.wiring.from;
        const fx0 = px(f), fy0 = py(f);
        const dir = s.wiring.toX >= fx0 ? 1 : -1;
        const p = portsOf(f, fx0, fy0);
        const ax = dir === 1 ? p.rx : p.lx;
        const bx = s.wiring.toX, by = s.wiring.toY;
        const k = Math.max(40, Math.abs(bx - ax) * 0.5);
        const c1x = ax + dir * k, c2x = bx - dir * k;
        const dotR = 2.2 / Math.max(0.55, Math.min(1.2, s.scale));
        const spacing = 15;
        ctx.fillStyle = lineCol;
        ctx.globalAlpha = 0.9;
        let prevX = ax, prevY = fy0, acc = 0;
        for (let i = 1; i <= 60; i++) {
          const t = i / 60, u = 1 - t;
          const x = u * u * u * ax + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * bx;
          const y = u * u * u * fy0 + 3 * u * u * t * fy0 + 3 * u * t * t * by + t * t * t * by;
          acc += Math.hypot(x - prevX, y - prevY);
          if (acc >= spacing) {
            ctx.beginPath();
            ctx.arc(x, y, dotR, 0, Math.PI * 2);
            ctx.fill();
            acc = 0;
          }
          prevX = x; prevY = y;
        }
        ctx.globalAlpha = 1;
      }

      /* Cards */
      const showText = s.scale >= 0.42;
      if (showText) ctx.font = '9px "Input Mono", ui-monospace, monospace';

      /* The opening wave, measured from the middle of the view. Negative
         means the cover is still up and nothing has crossed over yet; past
         REVEAL_SPAN it is spent, and cards spawned later by panning behave
         as they always have -- skeleton while streaming, picture once
         decoded. The distance is taken in screen pixels so the wave moves at
         the speed the eye sees it, whatever the zoom. */
      const revealT = s.revealAt === null ? -1 : nowT - s.revealAt;
      const waving = revealT >= 0 && revealT < REVEAL_SPAN;
      const viewCx = -s.ox / s.scale, viewCy = -s.oy / s.scale;

      for (const [id] of s.live) {
        const n = s.byId.get(id);
        if (!n) continue;
        const fade = fadeOf(id);
        if (fade <= 0) continue;
        const nx = px(n), ny = py(n);
        const { w, h, bodyH } = cardOf(n);
        const grow = 0.86 + 0.14 * fade; // hologram spawn: scale + fade in
        const cw = w * grow, ch = h * grow;
        const left = nx - cw / 2, top = ny - ch / 2;
        const rr = 5;

        ctx.globalAlpha = fade;

        ctx.beginPath();
        ctx.roundRect(left, top, cw, ch, rr);
        ctx.fillStyle = surface;
        ctx.fill();

        if (showText && fade > 0.6) {
          ctx.fillStyle = muted;
          const label = n.label.length > 20 ? n.label.slice(0, 19) + "…" : n.label;
          ctx.fillText(label.toUpperCase(), left + 7, top + 12.5, cw - 14);
        }

        /* Two resolution tiers: 128px thumbs for the far field, 320px once
           zoomed in. The low tier keeps a fully filled zoomed-out canvas
           light on memory; the high tier swaps in seamlessly on approach. */
        let entry = s.images.get(n.id);
        if (!entry) { entry = {}; s.images.set(n.id, entry); }
        const wantHi = s.scale >= 0.8;
        /* onload counts, so something outside the draw loop can tell how much of
           the field is pictures rather than skeletons. Only the first tier a
           card asks for is counted: a hi swapping in behind a lo is a
           refinement, not another card arriving. */
        if (wantHi && !entry.hi) {
          entry.hi = new Image();
          if (!entry.lo) entry.hi.onload = () => { paintedRef.current += 1; };
          entry.hi.src = "/api/img/" + n.id + "?s=320";
        }
        if (!wantHi && !entry.lo && !entry.hi) {
          entry.lo = new Image();
          entry.lo.onload = () => { paintedRef.current += 1; };
          entry.lo.src = "/api/img/" + n.id + "?s=128";
        }
        const hiOk = entry.hi?.complete && entry.hi.naturalWidth;
        const loOk = entry.lo?.complete && entry.lo.naturalWidth;
        const im = (wantHi && hiOk) ? entry.hi! : loOk ? entry.lo! : hiOk ? entry.hi! : null;

        /* how much of this card's picture the wave has uncovered */
        let shown = 1;
        if (revealT < 0) shown = 0;
        else if (waving) {
          const d = Math.hypot(nx - viewCx, ny - viewCy) * s.scale;
          const wait = Math.min(REVEAL_LEAD, d * REVEAL_SPREAD);
          shown = Math.max(0, Math.min(1, (revealT - wait) / REVEAL_FADE));
        }

        const bodyTop = top + HEADER_H * grow;
        const bw = cw - 2, bh = ch - HEADER_H * grow - 1;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(left + 1, bodyTop, bw, bh, [0, 0, rr - 1, rr - 1]);
        ctx.clip();
        /* Skeleton first, and it stays under a picture that is still crossing
           in: dominant-colour tint + a shimmer band sweeping across, drawn
           while the thumbnail streams -- or, during the opening, while a
           thumbnail that decoded behind the cover waits its turn. */
        if (!im || shown < 1) {
          ctx.fillStyle = hexA(n.hex, 0.16);
          ctx.fillRect(left + 1, bodyTop, bw, bh);
          const sweep = ((nowT / 850 + n.id * 0.161) % 1) * (bw + 120) - 60;
          const gx = left + 1 + sweep;
          const shine = ctx.createLinearGradient(gx - 55, 0, gx + 55, 0);
          shine.addColorStop(0, "rgba(160,160,160,0)");
          shine.addColorStop(0.5, "rgba(160,160,160,0.16)");
          shine.addColorStop(1, "rgba(160,160,160,0)");
          ctx.fillStyle = shine;
          ctx.fillRect(left + 1, bodyTop, bw, bh);
        }
        if (im && shown > 0) {
          const ir = im.naturalWidth / im.naturalHeight, br = bw / bh;
          let dw = bw, dh = bh, dx = left + 1, dy = bodyTop;
          if (ir > br) { dw = bh * ir; dx -= (dw - bw) / 2; }
          else { dh = bw / ir; dy -= (dh - bh) / 2; }
          if (shown < 1) ctx.globalAlpha = fade * shown;
          ctx.drawImage(im, dx, dy, dw, dh);
          if (shown < 1) ctx.globalAlpha = fade;
        }
        ctx.restore();

        ctx.beginPath();
        ctx.roundRect(left, top, cw, ch, rr);
        if (n === s.hovered || n === s.wiring?.from) {
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2.4 / Math.max(0.5, s.scale);
        } else {
          ctx.strokeStyle = strong;
          ctx.lineWidth = 1.1 / Math.max(0.5, s.scale);
        }
        ctx.stroke();

        /* connections off = clean images: no side ports either */
        if (showWiresRef.current && !fieldSortRef.current) {
          const pr = PORT_R / Math.max(0.55, Math.min(1, s.scale));
          for (const sideX of [left, left + cw]) {
            ctx.beginPath();
            ctx.arc(sideX, ny, pr, 0, Math.PI * 2);
            ctx.fillStyle = surface;
            ctx.fill();
            ctx.strokeStyle = n === s.hovered ? accent : strong;
            ctx.lineWidth = 1.4 / Math.max(0.5, s.scale);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }

      s.raf = requestAnimationFrame(step);
    }
    s.raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(s.raf); ro.disconnect(); };
  }, []);

  /* ---- interaction (live cards only) ---- */
  const toWorld = useCallback((cx: number, cy: number) => {
    const s = sim.current;
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: (cx - r.left - r.width / 2 - s.ox) / s.scale,
      y: (cy - r.top - r.height / 2 - s.oy) / s.scale,
    };
  }, []);

  const liveNodes = useCallback((): GNode[] => {
    const s = sim.current;
    const out: GNode[] = [];
    for (const [id, st] of s.live) {
      if (st.dying) continue;
      const n = s.byId.get(id);
      if (n) out.push(n);
    }
    return out;
  }, []);

  const pick = useCallback((cx: number, cy: number): GNode | null => {
    const s = sim.current;
    const w = toWorld(cx, cy);
    const tS = performance.now() * SWAY_W;
    const pad = 4 / s.scale;
    let best: GNode | null = null;
    let bestD = Infinity;
    for (const n of liveNodes()) {
      const card = cardOf(n);
      const nx = n.x + swayX(n.id, tS), ny = n.y + swayY(n.id, tS);
      if (Math.abs(w.x - nx) <= card.w / 2 + pad && Math.abs(w.y - ny) <= card.h / 2 + pad) {
        const d = (nx - w.x) ** 2 + (ny - w.y) ** 2;
        if (d < bestD) { bestD = d; best = n; }
      }
    }
    return best;
  }, [toWorld, liveNodes]);

  const pickPort = useCallback((cx: number, cy: number): GNode | null => {
    if (!showWiresRef.current || fieldSortRef.current) return null; // no ports while connections are off or a grid is up
    const s = sim.current;
    const w = toWorld(cx, cy);
    const tS = performance.now() * SWAY_W;
    const hit = Math.max(8, 10 / s.scale);
    for (const n of liveNodes()) {
      const nx = n.x + swayX(n.id, tS), ny = n.y + swayY(n.id, tS);
      const p = portsOf(n, nx, ny);
      if (Math.hypot(w.x - p.lx, w.y - ny) < hit || Math.hypot(w.x - p.rx, w.y - ny) < hit) return n;
    }
    return null;
  }, [toWorld, liveNodes]);

  const pickEdge = useCallback((cx: number, cy: number) => {
    const s = sim.current;
    const w = toWorld(cx, cy);
    const thresh = 10 / s.scale;
    let best: GEdge | null = null;
    let bestD = thresh;
    for (const e of s.edges) {
      const la = s.live.get(e.source), lb = s.live.get(e.target);
      if (!la || la.dying || !lb || lb.dying) continue;
      const a = s.byId.get(e.source), b = s.byId.get(e.target);
      if (!a || !b) continue;
      const d = wireDist(w.x, w.y, a, b);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }, [toWorld]);

  /* messages only (the model never sees tool rows or proposals as history) */
  const historyOf = (items: ThreadItem[]): ChatMsg[] =>
    items.filter((i): i is Extract<ThreadItem, { type: "msg" }> => i.type === "msg")
      .map((i) => ({ role: i.role, content: i.content }));

  const fmtDetail = (tool: string, args: Record<string, unknown>): string => {
    if (tool.startsWith("ability:")) return String(args.detail ?? "");
    if (tool === "search_library") return "“" + String(args.query ?? "") + "”";
    if (tool === "filter_by_terms") return (Array.isArray(args.terms) ? args.terms.join(args.match === "any" ? " or " : " and ") : "");
    if (tool === "open_picker") return String(args.kind ?? "");
    if (tool === "propose_folder") return "“" + String(args.name ?? "") + "”";
    if (tool === "sort_field") return String(args.by ?? "");
    if (tool === "search_outside") {
      return "“" + String(args.query ?? "") + "”"
        + (args.medium ? " · " + String(args.medium) + "s" : "")
        + [args.colour, args.light].filter(Boolean).map((x) => " · " + String(x)).join("")
        + (args.source ? " · " + String(args.source) : "");
    }
    return "";
  };
  /** what a tool came back with, said; miss when it found nothing */
  const readResult = (raw: string): { text: string; miss: boolean } => {
    const f = (n: unknown) => Number(n).toLocaleString("en-GB");
    const im = (n: unknown) => f(n) + " image" + (Number(n) === 1 ? "" : "s");
    let r: Record<string, unknown>;
    try { r = JSON.parse(raw); } catch { return { text: "done", miss: false }; }
    const unknown = Array.isArray(r.unknown) && r.unknown.length ? "; " + r.unknown.map((u) => "“" + u + "”").join(", ") + (r.unknown.length === 1 ? " is not a keyterm" : " are not keyterms") : "";
    if (typeof r.said === "string") return { text: r.said, miss: !!r.miss };
    if (r.listed) return { text: f(r.tags) + " tags on " + im(r.images), miss: false };
    if (r.opened != null) return { text: r.opened ? f(r.choices) + " to choose from" : "nothing filed there", miss: !r.opened };
    if (r.staged != null) return { text: r.staged ? im(r.count) + ", waiting for you" : "nothing to file", miss: !r.staged };
    if (r.sorted) return { text: r.sorted === "off" ? "back in its own order" : "in order", miss: false };
    if (r.shown != null) return { text: im(r.shown), miss: Number(r.shown) === 0 };
    /* search_outside: total_matched is the population the sources reported,
       so a capped preview never reads as everything there is */
    if (r.found != null) {
      if (r.looked_at != null) return { text: im(r.found) + " of " + f(r.looked_at) + " checked", miss: Number(r.found) === 0 };
      const of = typeof r.total_matched === "number" && r.total_matched > Number(r.found) ? " of about " + f(r.total_matched) : "";
      return { text: f(r.found) + of + ", " + f(r.keepable ?? 0) + " free to keep", miss: Number(r.found) === 0 };
    }
    if (r.matched === 0) return { text: "none carry them all" + unknown, miss: true };
    if (r.count != null) return { text: im(r.count) + (Number(r.added) > 0 ? ", " + f(r.added) + " new" : "") + unknown, miss: Number(r.count) === 0 };
    if (r.released) return { text: "everything", miss: false };
    return { text: "done", miss: false };
  };

  /* The turn's head: ATLAS appears in the thread and narrates; whatever
     follows until the conversation returns to the user nests beneath it.
     One head per stretch of work — a user interjection (Accept) closes the
     block and the next work opens a new one, so the chat order stays honest. */
  function pushHead(what: string, plan?: string[]) {
    setThread((it) => [...it, { type: "head", what, status: "running", at: Date.now(), ...(plan ? { plan } : {}) }]);
  }
  /* the steps the running head will take, once the agent has said */
  function planHead(plan: string[]) {
    setThread((it) => {
      for (let k = it.length - 1; k >= 0; k--) {
        const x = it[k];
        if (x.type !== "head") continue;
        if (x.status !== "running") break;
        return it.map((y, j) => (j === k && y.type === "head" ? { ...y, plan } : y));
      }
      return it;
    });
  }
  /* both walk back to the LAST head and touch it only while it still runs */
  function retitleHead(what: string) {
    setThread((it) => {
      for (let k = it.length - 1; k >= 0; k--) {
        const x = it[k];
        if (x.type !== "head") continue;
        if (x.status !== "running") break;
        return it.map((y, j) => (j === k && y.type === "head" ? { ...y, what } : y));
      }
      return it;
    });
  }
  function closeHead(what: string) {
    setThread((it) => {
      for (let k = it.length - 1; k >= 0; k--) {
        const x = it[k];
        if (x.type !== "head") continue;
        if (x.status !== "running") break;
        return it.map((y, j) => (j === k && y.type === "head" ? { ...y, what, status: "done" as const, end: Date.now() } : y));
      }
      return it;
    });
  }

  /* a tool row lives on screen: it appears RUNNING with the lens's ident
     working, holds ~2s so the work is visible, then resolves into the pixel
     check. The head narrates whatever the row is doing. */
  async function playToolRow(tool: string, detail: string, result: string, found: { miss?: boolean } = {}, holdMs = 700) {
    const meta = toolMeta(tool);
    if (meta) retitleHead(meta.task);
    let index = -1;
    const at = Date.now();
    setThread((it) => {
      index = it.length;
      return [...it, { type: "tool", tool, detail, result, status: "running", at }];
    });
    await new Promise((r) => setTimeout(r, holdMs));
    setThread((it) => it.map((x, i) => (i === index && x.type === "tool" && x.at === at ? { ...x, ...found, status: "done" as const, end: Date.now() } : x)));
    await new Promise((r) => setTimeout(r, 120));
  }

  function atlasEnabled(): boolean {
    try {
      const v = JSON.parse(localStorage.getItem("atlas-agents-enabled") || "{}");
      return v.atlas !== false;
    } catch { return true; }
  }

  /* The Historian's switch travels WITH the request: the server drops the
     outside-search tool for a turn that says false, so switching the lens off
     in Agents genuinely retires the capability rather than hiding a button. */
  /** every archetype switch, as the request carries them */
  function agentSwitches(): Record<string, boolean> {
    try {
      const v = JSON.parse(localStorage.getItem("atlas-agents-enabled") || "{}") as Record<string, unknown>;
      const out: Record<string, boolean> = {};
      for (const k of ["archivist", "curator", "historian", "manager"]) out[k] = v[k] !== false;
      return out;
    } catch { return { archivist: true, curator: true, historian: true, manager: true }; }
  }

  function historianEnabled(): boolean {
    try {
      const v = JSON.parse(localStorage.getItem("atlas-agents-enabled") || "{}");
      return v.historian !== false;
    } catch { return true; }
  }

  /* Sources this reader switched off in Connections. On the hosted archive
     that is the only honest meaning a switch can have — nothing connects
     there — so it travels with the request and the server drops those
     sources from the sweep. A preference that never left the browser would
     be a switch attached to nothing. */
  function mutedSources(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem("atlas-sources-muted") || "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch { return []; }
  }

  /** every id currently forming the field, in the order it is laid out */
  function fieldIds(): number[] {
    return sim.current.nodes.map((n) => n.id);
  }
  /* Above this the client CONFIRMS before writing. The server keeps its own
     higher ceiling in /api/export; this number is only where asking starts. */
  const DISK_CAP = 400;

  /* the session ledger: everything Atlas does, everything you decide */
  function logLedger(who: string, what: string) {
    const d = new Date();
    ledger.current.push({ t: String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"), who, what });
  }
  function pushStep(action: Action) {
    setAside(null);
    stepsRef.current.push({ thread, promptIds, fieldSort, filterTags, search: appliedQ, action });
    setSteps(stepsRef.current.length);
  }
  /* ---- going back ----
     A request carries the canvas as it stood before it, so going back puts
     both back: the thread ends just before it, its words return to the
     composer, and what came after is set aside until something new is said. */
  const hereNow = (): CanvasState => ({ promptIds, fieldSort, filterTags, search: appliedQ });
  const asked = (content: string, files?: Attached[]): ThreadItem =>
    ({ type: "msg", role: "user", content, at: Date.now(), before: hereNow(), ...(files ? { files } : {}) });
  function putCanvas(c: CanvasState) {
    setPromptIds(c.promptIds); setFieldSort(c.fieldSort); setFilterTags(c.filterTags);
    setSearchQ(c.search); setAppliedQ(c.search);
  }
  function goBack(i: number, words = true) {
    const m = thread[i];
    if (m?.type !== "msg" || m.role !== "user") return;
    if (promptBusy) stopPrompt(false);
    const n = thread.slice(i).filter((x) => x.type === "msg" && x.role === "user").length;
    setAside({ n, thread: thread.map(restoreItem), canvas: hereNow(), steps: stepsRef.current, table: lightTable, open: ltOpen, mark: continuationRef.current });
    if (i === 0) skipBootRef.current = true;
    quietRef.current = true;
    /* the choices that stood there are live again */
    setThread(thread.slice(0, i).map((x, k) => (k === i - 1 && (x.type === "ctas" || x.type === "pick") ? { ...x, picked: null } : k === i - 1 && x.type === "refine" ? { ...x, sent: null } : x)));
    /* the panel of outside finds goes back too, if what is going changed it */
    if (thread.slice(i).some((x) => x.type === "candidates")) {
      const was = tableAfter(thread.slice(0, i));
      continuationRef.current = was.mark;
      if (was.table) setLightTable(was.table);
      setLtOpen(!!was.table);
    }
    if (m.before) putCanvas(m.before);
    stepsRef.current = stepsRef.current.slice(0, Math.max(0, stepsRef.current.length - n));
    setSteps(stepsRef.current.length);
    setDraft(words ? m.content : ""); setAttached(m.files?.[0] ?? null);
    logLedger("you", "went back to before “" + m.content + "”");
    composerRef.current?.focus();
  }
  /* what is going fades first, then the thread ends there. The call goes
     through a ref so it reads the thread as it is after the fade. */
  const [leaving, setLeaving] = useState<number | null>(null);
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  function revertTo(i: number, words = true) {
    if (leaving !== null) return;
    if (promptBusy) stopPrompt(false);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { goBack(i, words); return; }
    setLeaving(i);
    setTimeout(() => { goBackRef.current(i, words); setLeaving(null); }, 140);
  }
  function bringBack() {
    if (!aside) return;
    quietRef.current = true;
    setThread(aside.thread); putCanvas(aside.canvas);
    setLightTable(aside.table); setLtOpen(aside.open); continuationRef.current = aside.mark;
    stepsRef.current = aside.steps; setSteps(aside.steps.length);
    setAside(null); setDraft(""); setAttached(null);
  }
  /** stop the turn that is running: what it had done stays, nothing more lands */
  function stopPrompt(say = true) {
    runRef.current++;
    abortRef.current?.abort();
    setPromptBusy(false);
    setThread((it) => [
      ...it.filter((x) => !(x.type === "tool" && x.status === "running"))
        .map((x) => (x.type === "head" && x.status === "running" ? { ...x, status: "done" as const, what: "stopped", end: Date.now() } : x)),
      ...(say ? [{ type: "msg" as const, role: "assistant" as const, content: "Stopped." }] : []),
    ]);
  }
  function restore(st: Exchange) {
    setThread(st.thread);
    setPromptIds(st.promptIds);
    setFieldSort(st.fieldSort);
    setFilterTags(st.filterTags);
    setSearchQ(st.search); setAppliedQ(st.search);
    setSteps(stepsRef.current.length);
  }
  /** undo ONE exchange: the last response and its change to the canvas go,
      everything before stays. Files already written to disk stay written. */
  function undoLast() {
    /* the same as reverting to the last request, so it can be brought back */
    const i = thread.findLastIndex((x) => x.type === "msg" && x.role === "user");
    if (i >= 0) { revertTo(i); return; }
    const st = stepsRef.current.pop();
    if (st) restore(st);
  }
  async function copyReply(text: string, i: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied((c) => (c === i ? null : c)), 1400);
    } catch { /* clipboard blocked */ }
  }

  const pushAtlas = (content: string) => setThread((t) => [...t, { type: "msg", role: "assistant", content }]);
  /*
    Every action that writes, in one place.

    The hosted archive refuses all of them at the middleware, so offering one
    is offering a dead end: the reader picks "Save a folder", answers two more
    questions, and only then finds out nothing here can be written. Filtering
    centrally rather than at each call site means a follow-up set added later
    cannot reintroduce the dead end by forgetting.
  */
  const WRITES = new Set([
    "tag", "dedupe", "dedupe-go",
    "save", "save-new", "save-existing", "save-local", "save-atlas", "save-disk", "save-both",
    "post-save",
  ]);
  const pushCtas = (options: CtaOpt[]) =>
    setThread((t) => [
      ...t,
      {
        type: "ctas",
        options: readOnly ? options.filter((o) => !WRITES.has(o.key) && !o.key.startsWith("into:")) : options,
        picked: null,
      },
    ]);
  const pushOutcome = (rows: OutRow[]) => setThread((t) => [...t, { type: "outcome", rows }]);
  /* a finished task never dead-ends: Atlas hands back the moves that make
     sense from where the conversation now stands, plus a way to the full
     menu. Called at the END of a flow, never mid-question. */
  function pushNext(keys: string[]) {
    pushCtas([...keys.map((k) => CTA_META[k]).filter(Boolean), CTA_META.skills]);
  }

  const retireCtas = () => setThread((it) => it.map((x) =>
    (x.type === "ctas" || x.type === "pick") && !x.picked ? { ...x, picked: "-" }
    : x.type === "refine" && x.sent === null ? { ...x, sent: "-" }
    : x));

  /* ---- what the chat knows before it answers ----
     The task map (lib/tasks.ts, docs/task-map.md) runs on these: what is
     showing, what narrows it, and what that set divides into. Read from the
     field's own data, so a count in the chat is the count on the canvas. */
  const kindOfTerm = useMemo(() => new Map(keyterms.map((t) => [t.name, t.kind])), [keyterms]);
  const kindOf = (name: string) => kindOfTerm.get(name) ?? "tag";
  /** the images a combination of narrowings leaves, by the canvas's rules */
  function setFor(tags: string[], ids: number[] | null, q: string): RawNode[] {
    const by = new Map<string, string[]>();
    for (const t of tags) by.set(kindOf(t), [...(by.get(kindOf(t)) ?? []), t]);
    const groups = [...by.values()];
    const keep = ids ? new Set(ids) : null;
    return raw.nodes.filter((n) =>
      (!keep || keep.has(n.id))
      && groups.every((g) => g.some((t) => n.tags.includes(t)))
      && (!q || n.label.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q))));
  }
  function tally(kind: string, nodes: RawNode[]): PickItem[] {
    const n = new Map<string, number>();
    for (const x of nodes) for (const t of new Set(x.tags)) if (kindOf(t) === kind) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n].map(([name, count]) => ({ name, count }));
  }
  /** what is showing apart from this category's own filter: choosing another
      artist replaces the artist, and keeps everything else that narrows */
  const besides = (kind: string) => {
    const tags = filterTags.filter((t) => kindOf(t) !== kind);
    return { tags, narrowed: tags.length > 0 || !!effectiveQ || !!promptIds, nodes: setFor(tags, promptIds, effectiveQ) };
  };
  const narrowedNow = filterTags.length > 0 || !!promptIds || !!effectiveQ;
  const selectedArtist = selected === null ? null
    : raw.nodes.find((n) => n.id === selected)?.tags.find((t) => kindOf(t) === "artist") ?? null;

  /** the category that divides a set best: most images covered by terms that
      hold some of them but not all */
  function splitter(nodes: RawNode[], not: string[]): string | null {
    let best: string | null = null, top = 0;
    for (const kind of ["work", "period", "artist", "subject", "mood", "color", "style"]) {
      if (not.includes(kind)) continue;
      const parts = tally(kind, nodes).filter((x) => x.count > 1 && x.count < nodes.length);
      if (parts.length < 2) continue;
      const covered = nodes.filter((n) => parts.some((p) => n.tags.includes(p.name))).length;
      if (covered > top) { top = covered; best = kind; }
    }
    return best;
  }
  const kindWord = (kind: string) => (KIND_LABEL[kind] ?? kind).toLowerCase().replace("color", "colour").replace("manual", "tag").replace("work", "kind of work");

  /** the next moves for a set that has just formed: read from the set, not
      from a fixed list, and never one that would lead nowhere */
  function nextFor(nodes: RawNode[], o: { term?: string; tags: string[]; extra?: CtaOpt[] }) {
    const n = nodes.length, kind = o.term ? kindOf(o.term) : null;
    const out: CtaOpt[] = [...(o.extra ?? [])];
    if (kind) out.push({ key: "pick:" + kind + ":library", label: "Another " + kindWord(kind) });
    const by = n > 8 ? splitter(nodes, o.tags.map(kindOf)) : null;
    if (by) out.push({ key: "pick:" + by + ":field", label: "Narrow by " + kindWord(by) });
    if (n > 3) out.push({ key: "sort", label: "Sort these" });
    if (n > 3 && n <= 80) out.push(can("theme"), can("sequence"));
    if (n > 0 && n <= 12) out.push({ key: "like:set", label: n === 1 ? "Find more like it" : "Find more like these" });
    if (kind === "artist" && historianEnabled() && (connected ?? []).length > 0) out.push({ key: "outside:" + o.term, label: "Look in the museums" });
    if (n > 0) out.push({ key: "save-new", label: n === 1 ? "File it in a folder" : "File these in a folder" });
    out.push(CTA_META["post-release"]);
    pushCtas(out);
  }
  /** a set, said: how many, whose, and what kinds of work they are */
  function describeSet(nodes: RawNode[], term: string, others: string[]): string {
    const n = nodes.length, im = n + " image" + (n === 1 ? "" : "s");
    const kindsOfWork = n > 3 ? tally("work", nodes).sort((a, b) => b.count - a.count).slice(0, 3) : [];
    return (kindOf(term) === "artist" ? im + " by " + term : im + " under “" + term + "”")
      + (others.length ? ", within " + others.map((x) => "“" + x + "”").join(" and ") : "") + "."
      + (kindsOfWork.length > 1 && kindOf(term) !== "work" ? " " + kindsOfWork.map((x) => x.name + " " + x.count).join(", ").replace(/^./, (c) => c.toUpperCase()) + "." : "");
  }
  /** a step done here, with no model: what it was given, what it found, and
      the sentence that says so */
  const pushWorks = (content: string, nodes: RawNode[], tool: string, detail: string) =>
    setThread((t) => [...t,
      { type: "tool", tool, detail, result: nodes.length + " image" + (nodes.length === 1 ? "" : "s"), status: "done", miss: !nodes.length },
      { type: "msg", role: "assistant", content, works: nodes.map((n) => n.id) }]);

  /* the quick asks follow what is in hand: the open image first, then a way
     back out when something narrows the field */
  const offers = useMemo(() => {
    const out: CtaOpt[] = [];
    if (selected !== null) {
      out.push({ key: "like:" + selected, label: "More like this image" });
      const who = raw.nodes.find((n) => n.id === selected)?.tags.find((t) => keyterms.some((k) => k.kind === "artist" && k.name === t));
      if (who) out.push({ key: "only:" + who, label: "More by " + who });
    }
    if (selected !== null) out.push(can("symbols"), can("fromimage", "Where is this from?"), can("maker", "Check who made it"));
    if (filterTags.length || promptIds) out.push(CTA_META["post-release"], can("theme"), can("sequence"), can("essay", "Make a visual essay"));
    return [...out, ...(readOnly ? READ_ONLY_CTAS : HOME_CTAS)];
  }, [selected, raw.nodes, keyterms, filterTags, promptIds, readOnly]);
  const pickAt = thread.findLastIndex((x) => x.type === "pick" && !x.picked);
  const pickKind = pickAt < 0 ? null : (thread[pickAt] as Extract<ThreadItem, { type: "pick" }>).kind;
  const pickLists = useMemo(() => {
    if (!pickKind) return null;
    const rest = besides(pickKind);
    return { library: tally(pickKind, raw.nodes), field: rest.narrowed ? tally(pickKind, rest.nodes) : null, size: rest.nodes.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickKind, raw.nodes, keyterms, filterTags, promptIds, effectiveQ]);

  /* kept and passed: what "Learn your eye" learns from. In this browser only. */
  const [marks, setMarks] = useState<Marks>({ keep: [], pass: [] }), marksRef = useRef(marks);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("atlas-eye") || "{}"), nums = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is number => Number.isSafeInteger(n)) : []);
      const was = { keep: nums(v.keep), pass: nums(v.pass) }; marksRef.current = was; setMarks(was);
    } catch { /* blocked storage */ }
  }, []);
  function mark(id: number, keep: boolean) {
    const was = marksRef.current, off = (keep ? was.keep : was.pass).includes(id), rest = { keep: was.keep.filter((x) => x !== id), pass: was.pass.filter((x) => x !== id) };
    const now: Marks = off ? rest : keep ? { ...rest, keep: [id, ...rest.keep].slice(0, 400) } : { ...rest, pass: [id, ...rest.pass].slice(0, 400) };
    marksRef.current = now; setMarks(now);
    try { localStorage.setItem("atlas-eye", JSON.stringify(now)); } catch { /* blocked storage */ }
  }
  const titles = useMemo(() => new Map(raw.nodes.map((n) => [n.id, n.label])), [raw.nodes]);
  const titleOf = (id: number) => titles.get(id) ?? "";
  /* what the buttons under a card do */
  const onPieceAct = (piece: PieceData) => async (a: Act): Promise<string | void> => {
    if (a.do === "run") { void sendPrompt(a.label, false, undefined, { id: a.ability, args: a.args ?? {} }); return; }
    if (a.do === "show") { setFilterTags([]); setSearchQ(""); setAppliedQ(""); setPromptIds(a.ids); setFieldSort(a.ordered ? "sequence" : null); return; }
    if (a.do === "copy") { await navigator.clipboard.writeText(a.text); return "Copied"; }
    if (a.do === "download") { const l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([a.text], { type: "text/plain" })); l.download = a.name; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 4000); return "Downloaded"; }
    if (a.do === "sheet") { window.open("/api/sheet?ids=" + (piece.ids ?? []).join(",") + "&title=" + encodeURIComponent(piece.title), "_blank", "noopener"); return; }
    if (a.do === "page") {
      /* opened first, filled after: a window opened later is blocked */
      const w = window.open("about:blank", "_blank"), at = "/show#" + (await pack(piece, titleOf));
      if (w) { w.opener = null; w.location.replace(new URL(at, location.href).href); } else router.push(at);
      return;
    }
    if (a.op === "merge" && !(await dialogs.confirm({ title: a.label + "?", message: "Every image filed under the other spelling moves to this one. The ledger keeps a record.", confirmLabel: "Merge" }))) return;
    const res = await fetch("/api/abilities/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: a.op, data: a.data }) }), d = await res.json();
    if (!res.ok) throw new Error(d.error || "It couldn’t be saved");
    logLedger("you", a.label.toLowerCase());
    router.refresh();
    return d.say || a.done || "Saved.";
  };

  function openInPanel(id: number) {
    setTrail((t) => (selected !== null && selected !== id ? [...t, selected] : t));
    setSelected(id);
  }

  function onCta(index: number, key: string, label: string) {
    setThread((it) => it.map((x, i) => (i === index && x.type === "ctas" ? { ...x, picked: key } : x)));
    void dispatchCta(key, label);
  }

  /* words put in the composer for you to finish or send */
  function startAsk(words: string) {
    setTreeOpen(false); setPanel("prompt"); setSheetOpen(true); setDraft(words);
    setTimeout(() => { const el = composerRef.current; el?.focus(); el?.setSelectionRange(words.length, words.length); }, 60);
  }
  /* the skill tree's "Try", from the documentation: /?ask=… */
  useEffect(() => {
    const ask = searchParams.get("ask");
    if (!ask) return;
    router.replace("/", { scroll: false });
    startAsk(ask.slice(0, 200));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  /* ---- the skill flows. Conversation, home CTAs, the "/" palette and
     contextual triggers all dispatch here ---- */
  async function dispatchCta(key: string, label: string) {
    /* these two are questions for the agent, asked for you */
    if (key.startsWith("whole:")) { retireCtas(); void sendPrompt(key.slice(6), true); return; }
    if (key === "tree") { setTreeOpen(true); return; }
    const able = parseKey(key);
    if (able) { void sendPrompt(label, false, undefined, able); return; }
    if (key === "museums") { startAsk("search the museums for "); return; }
    if (key.startsWith("outside:")) { retireCtas(); void sendPrompt("Search the museums for " + key.slice(8)); return; }
    pushStep({ kind: "cta", key, label });
    setThread((t) => [...t, asked(label)]);
    retireCtas();
    if (!atlasEnabled()) { pushAtlas("Atlas is switched off. Turn it on under Agents in the sidebar and I can act again."); return; }

    if (key === "make" || key === "check") {
      pushAtlas(key === "make"
        ? (narrowedNow ? "From the " + poolSize + " images showing. What shall I make?" : "What shall I make? I’ll ask what it should be about.")
        : "What shall I check?");
      pushCtas(key === "make" ? [
        can("essay", undefined, "images, an argument, sources"), can("exhibition", undefined, "a case, a wall, a text"),
        can("wall", undefined, "to scale"), can("walltext", undefined, "an introduction and labels"),
        can("sheet", "Contact sheet", "a PDF"), can("publish", "A page", "with a link to send"),
      ] : [
        can("doubt", "The entries", "what contradicts itself"), can("authority", "The artists’ names", "against public records"),
        can("rights", "The permissions", "what may be shown"), can("fixity", "The files", "that none has changed"),
      ]);
      return;
    }
    if (key === "find") {
      /* the ways in, with what is behind each; or say it below */
      pushAtlas("What are you after? Describe it below, or start from a list.");
      pushCtas(["artist", "work", "subject", "period", "mood", "color"]
        .map((k) => ({ k, n: tally(k, raw.nodes).length }))
        .filter((x) => x.n > 0)
        .map(({ k, n }) => ({ key: "pick:" + k + ":library", label: "By " + kindWord(k), sub: n + " to choose from" })));
      composerRef.current?.focus();
      return;
    }

    if (key === "tag") {
      try {
        /* Counted from the table, not from the field. The field carries
           every image, tagged or not, so "total minus nodes" was zero with
           an untagged upload sitting right there on the canvas -- measured. */
        const [all, none] = await Promise.all([
          fetch("/api/list?limit=1").then((r) => r.json()),
          fetch("/api/list?analyzed=no&limit=1").then((r) => r.json()),
        ]);
        const total = Number(all.total ?? 0);
        const untagged = Number(none.total ?? 0);
        if (untagged) {
          pushAtlas(untagged + " of " + total + " images are not on the field yet: no keyterms. Today they are catalogued through the Analyze studio; the overnight pass is the next build. Want to go there?");
          pushCtas([{ key: "go-analyze", label: "Open the Analyze studio", sub: "catalogue" }, { key: "home", label: "Not now" }]);
        } else {
          pushAtlas("Every image already carries keyterms. The field is fully tagged.");
          pushNext(["sort", "find", "save"]);
        }
      } catch {
        pushAtlas("Could not count the untagged just now. The Analyze studio is in the sidebar.");
      }
      return;
    }
    if (key === "go-analyze") { router.push("/analyze"); return; }
    if (key === "home" || key === "skills") {
      setThread((t) => [...t, { type: "skills" }]);
      return;
    }

    if (key === "sort") {
      if (poolSize < 2) { pushAtlas(poolSize ? "Only one image is showing, so there is nothing to sort." : "Nothing is showing, so there is nothing to sort."); pushCtas([CTA_META["post-release"], CTA_META.find]); return; }
      pushAtlas("Sort " + (poolSize === raw.nodes.length ? "all " : "the ") + poolSize + " images showing" + (fieldSort ? (fieldSort === "sequence" ? " (now in sequence)" : " (now by " + fieldSort + ")") : "") + " into a grid, top to bottom.");
      pushCtas([
        { key: "sort-colour", label: "By colour", sub: "greys, then the wheel" },
        { key: "sort-light", label: "By light", sub: "dark → bright" },
        { key: "sort-period", label: "By period", sub: "decade bands" },
        { key: "sort-kind", label: "By kind", sub: "work-type lanes" },
        ...(fieldSort ? [{ key: "sort-off", label: "Undo the sort", sub: "original order" }] : []),
      ].filter((o) => o.key !== "sort-" + fieldSort));
      return;
    }
    if (key === "sort-colour" || key === "sort-light" || key === "sort-period" || key === "sort-kind") {
      const mode = key.slice(5) as FieldSortMode;
      await playToolRow("sort_field", "by " + mode, poolSize + " images, in order");
      setFieldSort(mode);
      logLedger("curate", "sorted the field by " + mode);
      pushAtlas(mode === "colour"
        ? "Done. A grid, top to bottom: the greys first, dark to light, then the hue wheel sweeps the rows."
        : mode === "light"
        ? "Done. A grid, top to bottom: dark at the top, bright at the bottom."
        : mode === "period"
        ? "Done. A grid in decade bands, earliest at the top; the undated gather at the end."
        : "Done. A grid in work-type lanes: photographs, posters, spreads, screens, each kind together.");
      pushNext(["save", "find", "post-release"]);
      return;
    }
    if (key === "sort-off") {
      setFieldSort(null);
      logLedger("curate", "released the sort");
      pushAtlas("Released. Every card is back at its spiral home.");
      pushNext(["sort", "find", "save"]);
      return;
    }

    if (key === "save") {
      const n = poolSize;
      pushAtlas("There are " + n + " images on the field. I can file them somewhere new, add them to a folder you already have, or mirror a folder to real files on your disk.");
      pushCtas([CTA_META["save-new"], CTA_META["save-existing"], CTA_META["save-local"], CTA_META.skills]);
      return;
    }

    /* a new folder: named by you, staged as a proposal, written only on accept */
    if (key === "save-new") {
      const ids = fieldIds();
      if (!ids.length) {
        pushAtlas("There is nothing on the field to file. Find or filter something first and I will file exactly what is showing.");
        pushNext(["find", "filter"]);
        return;
      }
      const name = await dialogs.prompt({
        title: "New folder",
        message: "Atlas stages it as a proposal. Nothing is written until you accept.",
        label: "Name",
        placeholder: "e.g. Solitude",
        confirmLabel: "Stage it",
      });
      if (!name) { pushAtlas("Left it alone."); pushNext(["save", "find"]); return; }
      setThread((t) => [...t, { type: "proposal", name: name.slice(0, 60), note: "A new folder for what is on the field.", ids, status: "pending" }]);
      logLedger("file", "proposed “" + name + "” · " + ids.length + " images");
      return;
    }

    /* an existing folder: the same staged write, aimed at a name that exists */
    if (key === "save-existing") {
      if (!collections.length) { pushAtlas("You have no folders yet. Create one first."); pushNext(["save-new"]); return; }
      const ids = fieldIds();
      if (!ids.length) {
        pushAtlas("There is nothing on the field to add. Find or filter something first and I will add exactly what is showing.");
        pushNext(["find", "filter"]);
        return;
      }
      pushAtlas("Which folder should these " + ids.length + " join?");
      pushCtas([...collections.slice(0, 6).map((c) => ({ key: "into:" + c.id, label: c.name, sub: "folder" })), CTA_META.skills]);
      return;
    }
    if (key.startsWith("into:")) {
      const c = collections.find((x) => x.id === Number(key.slice(5)));
      const ids = fieldIds();
      if (!c || !ids.length) return;
      setThread((t) => [...t, { type: "proposal", name: c.name, note: "Adding to the folder you already have.", ids, status: "pending" }]);
      logLedger("file", "proposed " + ids.length + " into “" + c.name + "”");
      return;
    }

    /* the disk: real files under ~/Atlas Exports, copies only */
    if (key === "save-local") {
      const onField = fieldIds();
      pushAtlas("Which images should become real files? You pick where they land, and the originals are never touched.");
      pushCtas([
        ...(onField.length ? [{ key: "disk:field", label: "What is on the canvas", sub: onField.length + " images" }] : []),
        ...collections.slice(0, 6).map((c) => ({ key: "disk:" + c.id, label: c.name, sub: "folder" })),
        CTA_META.skills,
      ]);
      return;
    }
    if (key.startsWith("disk:")) {
      const isField = key === "disk:field";
      const c = isField ? null : collections.find((x) => x.id === Number(key.slice(5)));
      if (!isField && !c) return;
      const source: { collectionId?: number; ids?: number[]; name?: string } =
        isField ? { ids: fieldIds(), name: "Canvas" } : { collectionId: c!.id };
      const sourceName = isField ? "the canvas" : c!.name;
      if (isField) {
        const n = source.ids?.length ?? 0;
        if (!n) { pushAtlas("There is nothing on the canvas to save."); return; }
        /* The cap is there so one tap cannot ship the whole archive by
           accident. Accidents are answered by ASKING, not by refusing: a
           narrowed field of 450 is a deliberate choice, and a wall in front of
           it is the tool arguing with a decision the human already made. */
        if (n > DISK_CAP) {
          const go = await dialogs.confirm({
            title: "Write " + n + " files?",
            message:
              "That is a large save: " + n + " copies under the folder you pick. Originals in the library are never touched, and nothing in the archive changes.",
            confirmLabel: "Write them",
          });
          if (!go) {
            pushAtlas("Left it alone. Narrow the field and ask again if you want fewer.");
            pushNext(["find", "filter", "save-local"]);
            return;
          }
        }
      }
      /* the native dialog first: save anywhere on the machine. The picker
         must open inside the click's user activation, before any fetch. */
      const picker = (window as unknown as { showDirectoryPicker?: (o: { mode: string }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
      if (picker) {
        let dir: FileSystemDirectoryHandle;
        try {
          dir = await picker.call(window, { mode: "readwrite" });
        } catch {
          pushAtlas("Left it alone.");
          pushNext(["save-local", "find"]);
          return;
        }
        try {
          const d = await fetch("/api/export", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...source, list: true }),
          }).then((r) => r.json());
          if (!Array.isArray(d.files)) throw new Error(d.error || "listing failed");
          let written = 0;
          for (const f of d.files as { id: number; filename: string }[]) {
            const blob = await fetch("/api/img/" + f.id + "?full=1").then((r) => r.blob());
            const fh = await dir.getFileHandle(f.filename, { create: true });
            const w = await fh.createWritable();
            await w.write(blob);
            await w.close();
            written++;
          }
          await playToolRow("export_folder", sourceName + " → " + dir.name, "written · " + written);
          pushOutcome([{ icon: "drive", text: dir.name + " · " + written + " files, where you chose" }]);
          logLedger("file", "saved " + sourceName + " into " + dir.name + " · " + written + " files");
        } catch (e) {
          pushAtlas("Writing there failed: " + (e instanceof Error ? e.message.slice(0, 120) : "unknown"));
        }
        pushNext(["save-local", "find", "sort"]);
        return;
      }
      /* no picker in this browser: the server mirrors to ~/Atlas Exports and
         opens the folder in Explorer so the files are in hand */
      try {
        const res = await fetch("/api/export", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...source, open: true }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "export failed");
        await playToolRow("export_folder", sourceName, "copied · " + d.count);
        pushOutcome([{ icon: "drive", text: d.path + " · " + d.count + " files · opened in Explorer" }]);
        logLedger("file", "mirrored " + sourceName + " to disk · " + d.count + " files");
      } catch (e) {
        pushAtlas("The disk door refused: " + (e instanceof Error ? e.message.slice(0, 120) : "unknown"));
      }
      pushNext(["save-local", "find", "sort"]);
      return;
    }

    /* the tag list by hand: the same view list_tags opens, over whatever is
       on the field now, with no model in the loop */
    if (key === "tags") {
      const ids = fieldIds();
      const byId = new Map(raw.nodes.map((n) => [n.id, n]));
      const names = new Set<string>();
      for (const id of ids) for (const t of byId.get(id)?.tags ?? []) names.add(t);
      const f = (n: number) => n.toLocaleString("en-GB");
      logLedger("curate", "opened the tag list · " + names.size + " tags");
      setThread((t) => [...t, {
        type: "msg", role: "assistant",
        content: names.size
          ? f(names.size) + " tags across the " + f(ids.length) + " images on the field, grouped by kind. Tap one to narrow the field to it."
          : "None of the " + f(ids.length) + " images on the field carry tags yet.",
        tags: { ids },
      }]);
      pushNext(["find", "filter", "sort"]);
      return;
    }

    /* the Curator's filter, driven from the conversation */
    if (key === "filter") {
      /* the categories first, in the order the Filters menu lists them, so
         the ask reads like the menu: pick a category, then a keyterm in it.
         A flat top-six across every kind put "poster" beside "melancholy"
         beside "1960s" with nothing saying which was which. */
      /* only categories that hold something in what is showing */
      const cats = kinds.map((g) => ({ kind: g.kind, n: tally(g.kind, besides(g.kind).nodes).length })).filter((g) => g.n > 0);
      if (!cats.length) { pushAtlas("Nothing showing carries keyterms."); pushCtas([CTA_META["post-release"], CTA_META.find]); return; }
      pushAtlas(narrowedNow ? "Narrow the " + poolSize + " showing by which category?" : "Filter by which category?");
      pushCtas(cats.map((g) => ({ key: "pick:" + g.kind + ":auto", label: KIND_LABEL[g.kind] ?? g.kind, sub: g.n + " keyterm" + (g.n === 1 ? "" : "s") })));
      return;
    }
    /* one category: its picker. auto opens on what is showing when
       something narrows it. (filter-kind: is the key old threads kept.) */
    if (key.startsWith("pick:") || key.startsWith("filter-kind:")) {
      const [, kind, scope = "auto", ...q] = key.split(":");
      const rest = besides(kind);
      const inField = scope !== "library" && rest.narrowed && tally(kind, rest.nodes).length > 0;
      if (!tally(kind, raw.nodes).length) { pushAtlas("Nothing is filed under " + kindWord(kind) + " yet."); pushNext(["find", "filter"]); return; }
      const query = q.join(":");
      pushAtlas(query ? "More than one match. Which one?" : "Choose " + (/^[aeiou]/.test(kindWord(kind)) ? "an " : "a ") + kindWord(kind) + ".");
      setThread((t) => [...t, { type: "pick", kind, scope: inField ? "field" : "library", ...(query ? { query } : {}), picked: null }]);
      return;
    }
    /* only: the whole library, narrowed to this. within: what is showing,
       narrowed further; the term takes the place of its own category's. */
    if (/^(?:only|within|term):/.test(key)) {
      const term = key.slice(key.indexOf(":") + 1);
      const within = !key.startsWith("only:");
      const others = within ? filterTags.filter((t) => kindOf(t) !== kindOf(term)) : [];
      const ids = within ? promptIds : null;
      const q = within ? effectiveQ : "";
      const nodes = setFor([...others, term], ids, q);
      setFilterTags([...others, term]);
      if (!within) { setPromptIds(null); setSearchQ(""); setAppliedQ(""); }
      lastQueryRef.current = term;
      logLedger("curate", "showed “" + term + "” · " + nodes.length + " images");
      pushWorks(describeSet(nodes, term, others), nodes, "filter_by_terms", term + (others.length ? ", within " + others.join(" and ") : ""));
      nextFor(nodes, { term, tags: [...others, term] });
      return;
    }
    /* what looks like the image in hand, or like the few that are showing */
    if (key.startsWith("like:")) {
      const from = key === "like:set" ? setFor(filterTags, promptIds, effectiveQ).map((n) => n.id) : [Number(key.slice(5))];
      const have = new Set(from);
      const near: number[] = [];
      for (const e of raw.edges.filter((x) => x.kind === "similarity" && have.has(x.source) !== have.has(x.target)).sort((a, b) => b.score - a.score)) {
        const id = have.has(e.source) ? e.target : e.source;
        if (!near.includes(id)) near.push(id);
        if (near.length >= 24) break;
      }
      const one = from.length === 1 ? raw.nodes.find((n) => n.id === from[0]) : null;
      const what = one ? "“" + one.label + "”" : "these " + from.length;
      /* few pictures are close by eye alone; the rest of the answer is what
         shares their keyterms, a rare one counting for more than a common one */
      const looks = near.length;
      if (near.length < 8) {
        const uses = new Map<string, number>();
        for (const n of raw.nodes) for (const t of n.tags) uses.set(t, (uses.get(t) ?? 0) + 1);
        const mine = new Set(raw.nodes.filter((n) => have.has(n.id)).flatMap((n) => n.tags));
        const kin = raw.nodes.filter((n) => !have.has(n.id) && !near.includes(n.id))
          .map((n) => ({ id: n.id, shared: n.tags.filter((t) => mine.has(t)) }))
          .filter((x) => x.shared.length > 1)
          .map((x) => ({ id: x.id, s: x.shared.reduce((a, t) => a + Math.log(raw.nodes.length / (uses.get(t) ?? 1)), 0) }))
          .sort((a, b) => b.s - a.s);
        near.push(...kin.slice(0, 12 - near.length).map((x) => x.id));
      }
      if (!near.length) { pushAtlas("Nothing else here looks close enough to " + what + "."); pushNext(["find", "filter"]); return; }
      const byId = new Map(raw.nodes.map((n) => [n.id, n]));
      const nodes = near.map((id) => byId.get(id)).filter((n): n is RawNode => !!n);
      setFilterTags([]); setSearchQ(""); setAppliedQ("");
      setPromptIds([...from, ...near]);
      logLedger("curate", "found " + nodes.length + " like " + what);
      pushWorks(looks === nodes.length
        ? nodes.length + " that look" + (nodes.length === 1 ? "s" : "") + " like " + what + ", closest first."
        : looks ? nodes.length + " like " + what + ": " + looks + " by eye, the rest by the keyterms they share."
        : nodes.length + " like " + what + ", by the keyterms they share.", nodes, "expand_similar", what);
      nextFor(nodes, { tags: [] });
      return;
    }
    /* the standing filters lifted, so an answer they were hiding shows whole */
    if (key === "lift") {
      const nodes = setFor([], promptIds, "");
      setFilterTags([]); setSearchQ(""); setAppliedQ("");
      pushWorks("Filters off. " + nodes.length + " images.", nodes, "release_field", "");
      nextFor(nodes, { tags: [] });
      return;
    }

    /* the Archivist's integrity pass */
    if (key === "dedupe") {
      try {
        const d = await fetch("/api/dedupe").then((r) => r.json());
        if (!d.duplicates) { pushAtlas("The library is clean: no duplicate copies."); pushNext(["tag", "find"]); return; }
        await playToolRow("scan_duplicates", "sha256 + fingerprints", d.duplicates + " found");
        pushAtlas(d.duplicates + " duplicate cop" + (d.duplicates === 1 ? "y" : "ies") + " across " + d.groups + " group" + (d.groups === 1 ? "" : "s") + ". The highest-resolution copy of each survives; your source originals are untouched.");
        pushCtas([{ key: "dedupe-go", label: "Remove them", sub: "catalogue" }, CTA_META.skills]);
      } catch {
        pushAtlas("The duplicate scan failed. Check the server log.");
      }
      return;
    }
    if (key === "dedupe-go") {
      try {
        const r = await fetch("/api/dedupe", { method: "POST" }).then((x) => x.json());
        await playToolRow("remove_duplicates", "keep highest resolution", "removed · " + r.removed);
        pushOutcome([{ icon: "check", text: r.removed + " duplicate cop" + (r.removed === 1 ? "y" : "ies") + " removed" }]);
        logLedger("catalogue", "removed " + r.removed + " duplicates");
        router.refresh();
      } catch {
        pushAtlas("Removing them failed. Check the server log.");
      }
      pushNext(["tag", "find", "sort"]);
      return;
    }
    /* the contextual door (a folder row's Save…) still asks where it should live */
    if (key.startsWith("folder:")) {
      const c = collections.find((x) => x.id === Number(key.slice(7)));
      if (!c) return;
      pendingFolder.current = { id: c.id, name: c.name };
      pushAtlas("Where should “" + c.name + "” live? Originals are never touched.");
      pushCtas([
        { key: "save-atlas", label: "Keep in Atlas", sub: "searchable · on the field" },
        { key: "save-disk", label: "Save to disk", sub: "real files · ~/Atlas Exports" },
        { key: "save-both", label: "Both", sub: "digital and mirrored" },
      ]);
      return;
    }
    if (key === "save-atlas" || key === "save-disk" || key === "save-both") {
      const f = pendingFolder.current;
      if (!f) return;
      const rows: OutRow[] = [];
      if (key !== "save-disk") {
        rows.push({ icon: "foldercheck", text: f.name + " kept in Atlas" });
        logLedger("file", "kept “" + f.name + "” digital");
      }
      if (key !== "save-atlas") {
        try {
          const res = await fetch("/api/export", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ collectionId: f.id }),
          });
          const d = await res.json();
          if (!res.ok) throw new Error(d.error || "export failed");
          await playToolRow("export_folder", "“" + f.name + "”", "copied · " + d.count);
          rows.push({ icon: "drive", text: f.name + " → " + d.path + " · " + d.count + " files" });
          logLedger("file", "mirrored “" + f.name + "” to disk · " + d.count + " files");
        } catch (e) {
          pushAtlas("The disk door refused: " + (e instanceof Error ? e.message.slice(0, 120) : "unknown"));
        }
      }
      if (rows.length) pushOutcome(rows);
      pendingFolder.current = null;
      pushNext(["save", "sort", "find"]);
      return;
    }

    if (key === "post-save") {
      const ids = fieldIds();
      if (!ids.length) { pushAtlas("Nothing is on the field to file right now."); return; }
      const name = folderNameFrom(lastQueryRef.current);
      setThread((t) => [...t, { type: "proposal", name, note: "Named after your search.", ids, status: "pending" }]);
      logLedger("curate", "proposed “" + name + "” · " + ids.length + " images");
      return;
    }
    if (key === "post-release") {
      setPromptIds(null); setFieldSort(null); setFilterTags([]); setSearchQ(""); setAppliedQ("");
      logLedger("curate", "released the field");
      setThread((t) => [...t, { type: "tool", tool: "release_field", detail: "", result: raw.nodes.length + " images", status: "done" }]);
      pushAtlas("All " + raw.nodes.length + " images are back on the canvas.");
      pushCtas([CTA_META.find, CTA_META.artists, CTA_META.filter, CTA_META.sort]);
      return;
    }

    if (key === "timeline") {
      /* the durable ledger first; the hosted copy has none and answers 403,
         which leaves the session list on its own, as before */
      let archive: LedgerRow[] | undefined;
      try {
        const r = await fetch("/api/events?limit=40");
        if (r.ok) {
          const d = await r.json() as { events: { at: number; agent: string; action: string; title: string | null; detail: Record<string, unknown> }[] };
          archive = (d.events ?? []).map(describeEvent);
        }
      } catch { /* no ledger to read */ }
      setThread((t) => [...t, { type: "timeline", archive }]);
      pushNext(["tag", "sort", "find", "save"]);
      return;
    }
  }

  /** whole: ask the same thing of the entire library, dropping whatever
      narrows it now (a search that found nothing inside a filter) */
  async function sendPrompt(override?: string, whole = false, refine?: RefineAsk, ability?: AbilityAsk) {
    const tagsNow = whole ? [] : filterTags;
    const qNow = whole ? "" : effectiveQ;
    const text = (override ?? draft).trim();
    if (promptBusy) return;
    if (attached && override === undefined) { void sendImage(text, attached); return; }
    if (!text) return;
    if (text.startsWith("/") && !ability) {
      setDraft("");
      const head = text.toLowerCase().split(/\s/)[0];
      const cmd = COMMANDS.find((c) => c.cmd.startsWith(head));
      if (cmd) void dispatchCta(cmd.key, cmd.label);
      else pushAtlas("No such command. Try " + COMMANDS.map((c) => c.cmd).join(", ") + ".");
      return;
    }
    /* a task the map recognises whole goes straight to its component; the
       agent gets everything it does not */
    const task = refine || ability ? null : resolveTask(text, {
      terms: keyterms, narrowed: narrowedNow,
      selected: selected === null ? null : { id: selected, artist: selectedArtist },
    });
    if (task && !whole) { setDraft(""); void dispatchCta(task, text); return; }
    lastQueryRef.current = text;
    pushStep({ kind: "prompt", text });
    if (whole) { setFilterTags([]); setPromptIds(null); setSearchQ(""); setAppliedQ(""); }
    retireCtas();
    const history = [...historyOf(thread), { role: "user" as const, content: text }];
    setThread((t) => [...t, asked(text, ability?.files)]);
    setDraft("");
    if (!atlasEnabled()) {
      setThread((it) => [...it, { type: "msg", role: "assistant", content: "Atlas is switched off. Turn it on under Agents in the sidebar and I can act again." }]);
      return;
    }
    setPromptBusy(true);
    pushHead(ability ? abilityFace(ability.id).name.toLowerCase() : "sifting the archive");
    const me = ++runRef.current, live = () => me === runRef.current;
    const ctl = new AbortController();
    abortRef.current = ctl;
    try {
      const res = await fetch("/api/agent", {
        signal: ctl.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: whole ? [{ role: "user", content: text }] : history, field: whole ? [] : fieldIds(), historian: historianEnabled(), agents: agentSwitches(), mute: mutedSources(),
          /* the keyterms standing on the field. The ids above already arrive
             narrowed by them, so without this the agent answers from inside
             a box it cannot see the walls of. */
          filters: tagsNow,
          /* the image open in the image panel: what "this one" means */
          selected,
          continuation: continuationRef.current,
          /* the refine card's settings, run as they stand */
          ...(refine ? { refine } : {}),
          ...(ability ? { ability: { id: ability.id, args: { ...(ability.id === "taste" ? marksRef.current : {}), ...ability.args } }, ...(ability.picture ? { picture: ability.picture } : {}) } : {}),
          narrowed: narrowedNow && !whole,
          table: (lightTable?.items ?? []).slice(0, 60),
          /* what the table already shows — the identities, not just the
             count, so a pull dedupes against the real table and the number
             the agent quotes is the number the human can see */
          stripHeld: lightTable?.items.length ?? 0,
          stripKeys: lightTable?.items.map((c) => c.source + ":" + c.remoteId) ?? [],
        }),
      });
      const d = await res.json();
      if (!live()) return;
      if (!res.ok) throw new Error(d.error || "the agent failed");
      /* the odometer comes back advanced by whatever this turn pulled */
      if (d.continuation && typeof d.continuation === "object") continuationRef.current = d.continuation;
      let ltShown = false;
      const pieces = (Array.isArray(d.pieces) ? d.pieces : []) as PieceData[], next = (Array.isArray(d.next) ? d.next : []) as CtaOpt[];
      const toolLog = (d.toolLog ?? []) as { tool: string; args: Record<string, unknown>; result: string }[];
      if (toolLog.length) planHead(toolLog.map((t) => t.tool));
      for (const t of toolLog) {
        /* the light table slides out AS the historian's row starts playing,
           so the finds are on the canvas while the work is still visible */
        if (!ltShown && (t.tool === "search_outside" || t.tool.startsWith("ability:")) && d.candidates?.items?.length) {
          ltShown = true;
          setLightTable((prev) => mergeCandidates(prev, d.candidates));
          setLtOpen(true);
        }
        const r = readResult(t.result);
        await playToolRow(t.tool, fmtDetail(t.tool, t.args), r.text, { miss: r.miss });
        if (!live()) return;
        logLedger(toolMeta(t.tool)?.who ?? "curate", t.tool + " " + fmtDetail(t.tool, t.args));
      }
      /* Releasing is the one case where the agent hands back NO ids on
         purpose: it is asking the field to stop being narrowed rather than to
         show a different set. Handled before the ids, because an empty list
         means "found nothing" everywhere else. The sort goes with it, since
         "show everything again" means the library as it was, not the library
         re-formed into somebody's grid. */
      if (d.release) { setPromptIds(null); setFieldSort(null); setFilterTags([]); setSearchQ(""); setAppliedQ(""); }
      /* [] means the agent narrowed to nothing, not "show nothing": the
         field it found nothing in is the field worth keeping on screen */
      else if (Array.isArray(d.ids) && d.ids.length) {
        setPromptIds(d.ids);
        /* an ability chose these itself, so nothing else narrows them; and if
           it put them in an order, the canvas keeps it */
        if (pieces.length) { setFilterTags([]); setSearchQ(""); setAppliedQ(""); }
        if (d.ordered) setFieldSort("sequence"); else if (fieldSort === "sequence") setFieldSort(null);
      }
      if (d.sort) {
        /* "off" is the agent undoing its own grid: the set on the canvas is
           untouched, only the arrangement goes back to the field's own order */
        const off = d.sort.by === "off";
        const m = ["colour", "light", "period", "kind"].includes(d.sort.by) ? (d.sort.by as FieldSortMode) : "light";
        setFieldSort(off ? null : m);
        logLedger("curate", off ? "put the field back in its own order" : "sorted the field by " + d.sort.by + " · grid");
      }
      if (d.proposal) {
        setThread((it) => [
          ...it.map((x) => (x.type === "proposal" && x.status === "pending" ? { ...x, status: "superseded" as const } : x)),
          { type: "proposal", name: d.proposal.name, note: d.proposal.note ?? "", ids: d.proposal.ids, exists: !!d.proposal.exists, status: "pending" },
        ]);
        logLedger("curate", "proposed “" + d.proposal.name + "” · " + d.proposal.ids.length + " images");
      }
      if (d.candidates && Array.isArray(d.candidates.items) && d.candidates.items.length) {
        setThread((it) => [...it, { type: "candidates", query: String(d.candidates.query ?? ""), items: d.candidates.items, totals: d.candidates.totals,
          pulled: d.candidates.pulled === true, mark: continuationRef.current,
          ...(d.candidates.narrowed ? { narrowed: d.candidates.narrowed } : {}) }]);
        logLedger("research", "searched outside · " + d.candidates.items.length + " candidates");
      }
      closeHead("replied");
      /* list_tags: the list rides on the reply, under its one sentence */
      const tags = d.tagList ? { ids: Array.isArray(d.tagList.ids) ? (d.tagList.ids as number[]) : null } : null;
      /* what it found, as the canvas will show it: standing filters still cut */
      const found = Array.isArray(d.ids) && d.ids.length && !d.release ? (d.ids as number[]) : null;
      const inView = found ? new Set((pieces.length ? setFor([], found, "") : setFor(tagsNow, found, qNow)).map((n) => n.id)) : null;
      const works = found ? found.filter((id) => inView!.has(id)) : [];
      setThread((it) => [...it, { type: "msg", role: "assistant", content: d.reply, ...(tags ? { tags } : works.length && !pieces.length ? { works } : {}) }, ...pieces.map((piece): ThreadItem => ({ type: "piece", piece }))]);
      if (tags) logLedger("curate", "opened the tag list");
      if (next.length) pushCtas(next);
      else if (pieces.length) { if (found) pushCtas([CTA_META["post-release"]]); } // the card carries its own next moves
      else if (d.candidates && Array.isArray(d.candidates.items) && d.candidates.items.length) {
        /* an outside search's follow-up is a REFINE surface, not generic
           chips: colour, light, period, kinds and platforms, plus the
           human's own words — layered into the next search */
        const srcs = [...new Set((d.candidates.items as Candidate[]).map((c) => c.source))];
        const totals: Record<string, number> = d.candidates.totals ?? {};
        /* what the strip now holds against what the sources say exists, less
           everything already handed over for these words — the same
           arithmetic the agent is given, so the block and the sentence
           beside it can never quote different numbers */
        const query = String(d.candidates.query ?? "");
        const pop = Object.values(totals).reduce((a, b) => a + b, 0);
        const taken = Object.values(continuationRef.current)
          .reduce((a, per) => a + Object.values(per ?? {}).reduce((x, y) => x + (y ?? 0), 0), 0);
        /* the wording the LAST refinement narrowed from, so this block can
           offer one step back */
        const prev = [...thread].reverse().find((x) => x.type === "refine") as
          Extract<ThreadItem, { type: "refine" }> | undefined;
        /* down a chain of refinements the subject stays the human's subject;
           the probes' own words (three qualities glued to three synonyms)
           are not what the next sentence should open with */
        const chained = !!prev && !!refine;
        const base = chained ? prev.base : query;
        const prevWords = prev ? (prev.query ?? prev.base) : null;
        setThread((it) => [...it, {
          type: "refine",
          base,
          query,
          sources: srcs.map((id) => ({ id, total: totals[id] ?? null })),
          sent: null,
          held: (d.candidates.items as Candidate[]).length,
          remaining: pop ? Math.max(0, pop - taken) : null,
          prev: prevWords && prevWords !== query ? prevWords : null,
        }]);
      } else if (refine) {
        /* nothing matched: the card comes back, to ask for something else */
        const was = [...thread].reverse().find((x) => x.type === "refine");
        if (was?.type === "refine") setThread((it) => [...it, { ...was, sent: null }]);
      } else if (d.picker && typeof d.picker.kind === "string") {
        const { kind, query } = d.picker as { kind: string; query?: string };
        setThread((it) => [...it, { type: "pick", kind, scope: "library", ...(query ? { query } : {}), picked: null }]);
      } else if (found && !d.proposal) {
        const hidden = found.length - works.length;
        nextFor(raw.nodes.filter((n) => inView!.has(n.id)), {
          tags: tagsNow,
          extra: hidden > 0 ? [{ key: "lift", label: "Show all " + found.length + ", without the filters" }] : [],
        });
      } else if (!d.proposal) {
        /* nothing found inside a filter is not nothing in the library */
        const missed = toolLog.some((t) => /^(?:search_library|filter_by_terms)$/.test(t.tool) && /"(?:count|matched)":0\b/.test(t.result));
        pushCtas(narrowedNow && !whole && missed
          ? [{ key: "whole:" + text, label: "Search the whole library" }, CTA_META["post-release"]]
          : narrowedNow && !whole && !d.release
          ? [CTA_META.filter, CTA_META.sort, CTA_META["post-release"]]
          : [CTA_META.find, CTA_META.artists, CTA_META.filter]);
      }
    } catch (e) {
      if (!live()) return;
      closeHead("stalled");
      setThread((it) => [...it, { type: "msg", role: "assistant", content: "That failed: " + (e instanceof Error ? e.message.slice(0, 140) : "unknown") + ". Try again." }]);
    } finally {
      if (live()) setPromptBusy(false);
    }
  }

  /* the panel goes on with its own search: no model, and the same mark the
     chat reads, so neither serves the other's pictures twice */
  async function moreFinds() {
    const t = lightTable, m = t?.more; if (!t || !m || ltBusy) return;
    setLtBusy(true);
    try {
      const mark = continuationRef.current[m.key] ?? {}, p = new URLSearchParams({ q: m.q, limit: m.only.length === 1 && m.only[0] === "arena" ? "100" : "20", at: m.only.map((s) => s + ":" + (mark[s] ?? 0)).join(",") });
      if (m.medium) p.set("medium", m.medium); if (m.from) p.set("from", String(m.from)); if (m.to) p.set("to", String(m.to));
      const r = await fetch("/api/sources/search?" + p), d = await r.json(); if (!r.ok) throw new Error(d.error);
      const now = { ...mark }; for (const c of d.consumed as { source: string; consumed: number }[]) now[c.source] = (now[c.source] ?? 0) + c.consumed;
      continuationRef.current = { ...continuationRef.current, [m.key]: now };
      const dry = [...(d.exhausted as string[]), ...(d.failed as { source: string }[]).map((f) => f.source)], only = m.only.filter((s) => !dry.includes(s));
      setLightTable((was) => (was && was.at === t.at ? mergeCandidates(was, { query: t.query, items: d.results, pulled: true, ...(only.length ? { more: { ...m, only } } : {}) }) : was));
      logLedger("research", "went on with “" + m.q + "” · " + d.results.length + " more");
    } catch { setLightTable((was) => (was && was.at === t.at ? { ...was, more: undefined } : was)); } finally { setLtBusy(false); }
  }

  async function acceptProposal(index: number) {
    const p = thread[index];
    if (!p || p.type !== "proposal" || p.status !== "pending") return;
    setThread((it) => it.map((x, i) => (i === index && x.type === "proposal" ? { ...x, status: "accepted" as const } : x)));
    retireCtas();
    logLedger("you", "accepted “" + p.name + "”");
    try {
      const res = await fetch("/api/agent/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: p.name, ids: p.ids }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "apply failed");
      /* The write is DONE the moment this resolves -- 361ms, measured.
         What used to make the folder crawl in was everything after it:
         first the tool rows, which held it 4.8 seconds, and then
         router.refresh(), which re-renders the whole page server-side --
         including the 925-node graph and its 4133 edges -- and takes about
         2.9 seconds to deliver one new sidebar row.

         So the sidebar is told directly and immediately. The refresh still
         runs, to reconcile counts and anything else the server knows, but
         nothing waits for it. */
      window.dispatchEvent(new CustomEvent("atlas:folder-created", {
        detail: { id: d.collectionId, name: d.name, count: d.filed },
      }));
      router.refresh();
      /* your Accept closed the last block; the filing opens a new one */
      pushHead(d.created ? "filing the accepted folder" : "adding to the folder",
        d.created ? ["create_collection", "add_to_collection"] : ["add_to_collection"]);
      /* "created" was narrated for every accept, including the ones that
         reused an existing folder and added nothing new — the row said a
         thing happened that did not. The apply route now says which. */
      if (d.created) await playToolRow("create_collection", "“" + d.name + "”", "created");
      await playToolRow("add_to_collection", d.filed + " ids → " + d.name, d.filed ? "filed · " + d.filed : "already there");
      logLedger("file", (d.created ? "filed " : "added ") + d.filed + " into “" + d.name + "”");
      closeHead(d.created ? "filed" : "added");
      setThread((it) => [...it, { type: "msg", role: "assistant", content:
        d.created ? "Filed. " + d.name + " is in your folders now."
        : d.filed ? "Added " + d.filed + " image" + (d.filed === 1 ? "" : "s") + " to " + d.name + "."
        : "Nothing to add — every one of these was already in " + d.name + "." }]);
      pushNext(["save", "find", "sort"]);
    } catch (e) {
      setThread((it) => [...it, { type: "msg", role: "assistant", content: "Applying failed: " + (e instanceof Error ? e.message.slice(0, 120) : "unknown") }]);
    }
  }
  function rejectProposal(index: number) {
    const p = thread[index];
    if (p?.type === "proposal") {
      logLedger("you", "rejected “" + p.name + "”");
      /* a no is worth keeping: it is part of what Atlas learns your eye from */
      if (!readOnly) void fetch("/api/abilities/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "reject", data: { name: p.name, ids: p.ids } }) }).catch(() => {});
    }
    retireCtas();
    setThread((it) => it.map((x, i) => (i === index && x.type === "proposal" ? { ...x, status: "rejected" as const } : x)));
    setThread((it) => [...it, { type: "msg", role: "assistant", content: "Left everything untouched." }]);
    pushNext(["find", "sort", "save"]);
  }

  /* Clear undoes the conversation AND what the conversation did to the
     field. Releasing the ids but leaving the grid behind meant "Clear" left
     the canvas in a state only the cleared conversation had asked for.

     It does not blink out. The messages fold away bottom to top, each one
     collapsing to nothing as it fades, and the panel's height rides down
     WITH them: the panel is sized by its content, so pinning every item at
     its measured height and animating those heights to zero collapses the
     component in exact unison with the content clearing. Nothing here
     guesses at a target height. The container's gap eases out over the same
     sweep, or fourteen ghost pixels per message would be left standing
     after their messages had gone. */
  /* The panel grows the way it drains. Clearing folds each message away and
     the panel rides down with them; arriving is the mirror. Every element
     that lands in the thread OPENS -- height animated from nothing to its
     measured size, the container gap absorbed by an easing margin, content
     fading in -- and an element that grows in place (the thinking line
     becoming the reply) glides between its old height and its new one
     instead of stepping. WAAPI with measured pixels, because CSS cannot do
     this: Chrome drops height keyframes whose other end is auto, even with
     interpolate-size. Effects, not styles, so nothing lingers to fight the
     clear-drain inline styles later. */
  useEffect(() => {
    /* keyed on panelIn: the panel mounts AFTER the field has painted, so an
       effect that looked for .chatscroll once at mount found nothing and
       silently never attached */
    const scroll = document.querySelector(".chatscroll") as HTMLElement | null;
    if (!scroll || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    /* the same ease-out the stylesheet uses: --motion-ease */
    const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
    const known = new WeakMap<Element, number>();

    /* The pin-keeper. The app pins the thread to its bottom when a row
       lands -- but it pins against a row this effect has just collapsed to
       zero, and the row then grows BELOW the fold: the newest message, and
       a proposal card whole buttons, ended up past the visible bottom with
       nothing re-pinning. So while any slot animation is running, if the
       thread was at its bottom when the animation began, it is HELD at the
       bottom every frame until the last animation ends. */
    let animating = 0;
    let holdPin = false;
    const pinLoop = () => {
      if (holdPin && scroll) scroll.scrollTop = restOf(scroll);
      if (animating > 0) requestAnimationFrame(pinLoop);
      else holdPin = false;
    };
    /* a card opened further by its reader grows where it is */
    const beginAnim = (card = false) => {
      const nearBottom = !card && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 60;
      if (animating === 0) {
        holdPin = nearBottom;
        animating++;
        requestAnimationFrame(pinLoop);
      } else {
        holdPin = holdPin || nearBottom;
        animating++;
      }
    };
    const endAnim = () => { animating = Math.max(0, animating - 1); };

    const ro = new ResizeObserver((entries) => {
      /* the drain owns every height in here while it runs */
      if (scroll.dataset.draining) return;
      const sizing = document.body.classList.contains("chat-resizing");
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (sizing) { known.set(el, el.getBoundingClientRect().height); continue; }
        /* While one of OUR animations drives this element, every reading is
           a mid-flight value: recording those into known is what once made
           each finished glide spawn the next -- an endless 24px->120px loop
           that held a proposal card collapsed for good. Skip entirely; the
           animation itself writes the terminal height when it lands. (The
           entry fade content-in fills forever, so the check names only the
           slot animations.) */
        if (el.getAnimations().some((a) => a.id.startsWith("slot-"))) continue;
        const h = el.getBoundingClientRect().height;
        const prev = known.get(el);
        known.set(el, h);
        if (prev === undefined || Math.abs(h - prev) < 8) continue;
        el.style.overflow = "clip"; /* hidden would cut the line to the next turn */
        beginAnim(prev > 60 && !!el.querySelector(".pc"));
        const anim = el.animate(
          [{ height: prev + "px" }, { height: h + "px" }],
          { duration: 200, easing: EASE }
        );
        anim.id = "slot-glide";
        anim.onfinish = () => { el.style.overflow = ""; known.set(el, el.getBoundingClientRect().height); endAnim(); };
        anim.oncancel = () => { el.style.overflow = ""; endAnim(); };
      }
    });

    const open = (el: HTMLElement) => {
      /* Nothing opens during a drain. The home block lands in the same
         commit the thread is emptied, and playing its entry animation
         there meant it grew from nothing INSIDE the space the drain had
         just floored -- the panel dipped for a frame and sprang back. It
         belongs at full height immediately: the floor is already holding
         exactly its size. */
      if (scroll.dataset.draining) return;
      const h = el.getBoundingClientRect().height;
      if (h < 2) return;
      known.set(el, h);
      ro.observe(el);
      /* Inline the closed state BEFORE the animation exists: a fresh WAAPI
         animation is created pending and applies nothing until the next
         frame, so without this the browser paints the mutation frame at
         full height -- one visible pop, then a grow. Mutation callbacks run
         before paint; inline styles land in the same frame. */
      el.style.height = "0px";
      el.style.marginTop = "-14px";
      el.style.opacity = "0";
      el.style.overflow = "clip"; /* hidden would cut the line to the next turn */
      void el.offsetHeight;
      beginAnim();
      const anim = el.animate(
        [
          { height: "0px", marginTop: "-14px", opacity: 0, transform: "translateY(4px)" },
          { height: h + "px", marginTop: "0px", opacity: 1, transform: "none" },
        ],
        { duration: 180, easing: EASE }
      );
      anim.id = "slot-open";
      anim.onfinish = () => {
        el.style.height = ""; el.style.marginTop = ""; el.style.opacity = ""; el.style.overflow = "";
        known.set(el, el.getBoundingClientRect().height);
        endAnim();
      };
      anim.oncancel = () => {
        el.style.height = ""; el.style.marginTop = ""; el.style.opacity = ""; el.style.overflow = "";
        endAnim();
      };
    };

    for (const el of scroll.children) { known.set(el, el.getBoundingClientRect().height); ro.observe(el); }
    const mo = new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n instanceof HTMLElement && n.parentElement === scroll) open(n);
      }
    });
    mo.observe(scroll, { childList: true });
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [panelIn]);

  /* ---- the panel's width ----
     Its left edge is a handle: drag it to any width between CHAT_MIN and
     what the stage can spare, double-click for the default, arrows from the
     keyboard. The width is a CSS variable, so a drag never re-renders the
     conversation, and it is remembered in this browser. */
  const chatDrag = useRef<{ x: number; w: number } | null>(null);
  useEffect(() => {
    try {
      const w = Number(localStorage.getItem("atlas-chat-w"));
      if (w) document.documentElement.style.setProperty("--chat-w", Math.max(CHAT_MIN, w) + "px");
    } catch { /* blocked storage */ }
  }, []);
  function sizeChat(w: number | null) {
    const root = document.documentElement;
    if (w === null) root.style.removeProperty("--chat-w");
    else {
      /* some of the field, and the outside finds if they are open, keep their room */
      const stage = document.querySelector(".graph-top")?.clientWidth ?? innerWidth;
      const table = document.querySelector<HTMLElement>(".lighttable.is-in")?.offsetWidth ?? 0;
      root.style.setProperty("--chat-w", Math.round(Math.max(CHAT_MIN, Math.min(stage - table - CHAT_SPARE, w))) + "px");
    }
    try {
      if (w === null) localStorage.removeItem("atlas-chat-w");
      else localStorage.setItem("atlas-chat-w", String(parseInt(root.style.getPropertyValue("--chat-w"), 10)));
    } catch { /* blocked storage */ }
  }
  /* while it is being sized the rows follow at once, without their glide */
  const chatSizing = (on: boolean) => {
    if (on) document.body.classList.add("chat-resizing");
    else requestAnimationFrame(() => requestAnimationFrame(() => { if (!chatDrag.current) document.body.classList.remove("chat-resizing"); }));
  };
  const chatWidth = (el: Element) => el.parentElement!.getBoundingClientRect().width;
  const endChatDrag = () => { if (chatDrag.current) { chatDrag.current = null; chatSizing(false); } };

  const clearingRef = useRef(false);
  function clearPrompt() {
    const finish = () => {
      clearingRef.current = false;
      /* boot resets in the SAME commit as the thread. The reset normally
         rides an effect, which runs after paint, so the home block mounted
         for one frame in its finished state -- text and all four
         capabilities at full height -- before snapping back to "thinking".
         After a 300px collapse, that flash read as the panel bouncing. */
      /* the home block arrives finished, and the drain below has already
         floored the panel at its height, so this settles rather than grows */
      if (sleepRef.current) setBoot(-1);
      else { skipBootRef.current = true; setBoot(2); }
      setThread([]);
      setAside(null); setAttached(null);
      setPromptIds(null);
      setFieldSort(null);
      setLightTable(null);
      setLtOpen(false);
      stepsRef.current = [];
      setSteps(0);
      /* the conversation that just drained is already in the list; the
         panel now belongs to a new one, kept only once something is said */
      setCurrentId(newConvoId());
      continuationRef.current = {};
    };
    const scroll = document.querySelector(".chatscroll") as HTMLElement | null; // the view renders exactly one
    if (clearingRef.current) return;
    if (promptBusy) stopPrompt(false);
    const drawer = document.querySelector(".lighttable.is-in") as HTMLElement | null;
    const nothingToDrain = thread.length === 0 && !drawer;
    if (conversationCollapsed || !scroll || nothingToDrain || matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
    clearingRef.current = true;

    scroll.dataset.draining = "1";
    /* Floor the collapse at the height the home block is about to occupy.
       Without it the panel fell all the way to nothing and then climbed
       back as home mounted -- collapse, pause, expand. With it the descent
       simply stops where home begins, and the swap changes no height at
       all. */
    if (homeHRef.current) scroll.style.minHeight = homeHRef.current + "px";
    /* Atlas's introduction is not part of what goes. It is the same element
       before and after, so collapsing it here left it at nothing for good:
       no introduction, and a line running up to a square nobody could see. */
    const items = (Array.from(scroll.children) as HTMLElement[]).filter((el) => !el.classList.contains("agent-home"));
    const heights = items.map((el) => el.offsetHeight);   // read before any write

    /* the same ease-out the stylesheet uses: --motion-ease */
    const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
    const DUR = 300;
    /* the sweep climbs the thread at a fixed step, capped so a long
       conversation drains in about half a second rather than scrolling
       credits */
    const step = Math.min(26, Math.max(8, Math.round(320 / Math.max(1, items.length))));
    const total = Math.max(0, items.length - 1) * step + DUR;

    items.forEach((el, i) => {
      /* Cancel what is already animating this element FIRST. Every message
         still carries its entry fade, and any that grew in place carries a
         glide too -- both fill forwards, and a filled animation outranks
         inline styles. That is why the fade looked broken: the CSS
         transition set here could never run, so opacity did not ease at
         all, it snapped to zero the moment the old fill was dropped, and
         the height was left crawling down on its own afterwards. Measured
         on the first frame of a drain: four of six messages already at
         opacity 0 while still at their full 57, 32, 32 and 90 pixels. */
      el.getAnimations().forEach((a) => a.cancel());
      el.style.minHeight = "0";
      el.style.overflow = "hidden";
      /* ONE animation per element, carrying height and opacity together, so
         they cannot come apart again: the row shrinks exactly as it fades. */
      el.animate(
        [
          { height: heights[i] + "px", opacity: 1, marginTop: "0px", marginBottom: "0px", paddingTop: getComputedStyle(el).paddingTop, paddingBottom: getComputedStyle(el).paddingBottom },
          { height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px", paddingTop: "0px", paddingBottom: "0px" },
        ],
        { duration: DUR, delay: (items.length - 1 - i) * step, easing: EASE, fill: "both" },
      );
    });
    /* the row gaps go with them, over the whole sweep, or fourteen pixels
       per message would be left standing after the messages had gone */
    scroll.animate([{ rowGap: "14px" }, { rowGap: "0px" }], { duration: total, easing: EASE, fill: "both" });

    if (drawer) {
      const w = drawer.getBoundingClientRect().width;
      drawer.getAnimations().forEach((a) => a.cancel());
      drawer.animate(
        [
          { width: w + "px", opacity: 1, transform: "translateX(0px)", easing: "linear" },
          { width: w * 0.34 + "px", opacity: 0, transform: "translateX(44px)", offset: 0.94 },
          { width: "0px", opacity: 0, transform: "translateX(44px)" },
        ],
        { duration: total, easing: EASE, fill: "both" },
      );
    }

    window.setTimeout(() => {
      finish();
      /* the container is released only after React has swapped the zeroed
         items for the home block: released in the same tick, the gaps
         reappeared under zero-height messages for one frame and the panel
         visibly bounced before settling */
      /* The flag outlives the swap by a frame so the home block mounts
         under it and skips its entry animation, then the floor and the
         flag come off together -- home is already filling the space. */
      requestAnimationFrame(() => {
        scroll.getAnimations().forEach((a) => a.cancel());
        requestAnimationFrame(() => {
          delete scroll.dataset.draining;
          scroll.style.minHeight = "";
        });
      });
    }, total + 60);
  }

  /* upload an image; the field re-forms around its closest matches. The
     upload is fingerprinted in memory and never joins the library. */
  /* ---- an image handed over ----
     It waits in the composer as a chip, so it can go with words. The full
     build compares it by look, on the server; the public copy takes no
     uploads, so there it is compared by colour, here in the browser. */
  async function attachFile(f: File) {
    if (!f.type.startsWith("image/")) return;
    try {
      const a = await readImage(f);
      filesRef.current.set(a.id, f);
      setAttached(a);
      composerRef.current?.focus();
    } catch (e) { pushAtlas((e instanceof Error ? e.message : "That file could not be read") + "."); }
  }
  /* the picture itself, small enough to send: for the questions only looking
     can answer (where is this from, what does it mean) */
  async function askOfPicture(text: string, img: Attached, id: string, file: File) {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    setAttached(null);
    void sendPrompt(text, false, undefined, { id, args: {}, picture: c.toDataURL("image/jpeg", 0.85), files: [img] });
  }
  async function sendImage(text: string, img: Attached) {
    const want = parseKey(resolveTask(text, { terms: [], narrowed: false, selected: null }) ?? "")?.id, held = filesRef.current.get(img.id);
    if (want && held && ["fromimage", "symbols"].includes(want)) { try { await askOfPicture(text, img, want, held); return; } catch { /* compared by look instead */ } }
    const me = ++runRef.current, live = () => me === runRef.current;
    const said = text || "Find more like this";
    lastQueryRef.current = img.name.replace(/\.\w+$/, "");
    pushStep({ kind: "prompt", text: said });
    retireCtas();
    setThread((t) => [...t, asked(said, [img])]);
    setDraft(""); setAttached(null);
    setPromptBusy(true);
    pushHead("looking at the image");
    try {
      await playToolRow("look_image", img.name, img.w + " × " + img.h + ", " + img.hex + " on average");
      if (!live()) return;
      /* a keyterm said beside the image narrows what it is compared with */
      const words = " " + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
      const among = keyterms.filter((t) => t.kind !== "artist" && t.name.length > 3 && (words.includes(" " + t.name.toLowerCase() + " ") || words.includes(" " + t.name.toLowerCase() + "s "))).slice(0, 2).map((t) => t.name);
      const pool = among.length ? setFor(among, null, "") : raw.nodes;
      const file = filesRef.current.get(img.id);
      const byLook = !readOnly && !!file;
      let nodes: RawNode[];
      if (byLook) {
        const fd = new FormData();
        fd.append("file", file!);
        const res = await fetch("/api/similar", { method: "POST", body: fd });
        const d = await res.json();
        if (!live()) return;
        if (!res.ok) throw new Error(d.error || "similarity search failed");
        const inPool = new Map(pool.map((n) => [n.id, n]));
        nodes = (d.ids as number[]).map((id) => inPool.get(id)).filter((n): n is RawNode => !!n);
      } else nodes = nearestByColour(img.hex, pool, 12);
      await playToolRow("compare_image", pool.length + (among.length ? " images under " + among.join(" and ") : " images") + ", by " + (byLook ? "look" : "colour"),
        nodes.length ? nodes.length + " closest" : "nothing close", { miss: !nodes.length });
      if (!live()) return;
      if (nodes.length) { setFilterTags([]); setSearchQ(""); setAppliedQ(""); setPromptIds(nodes.map((n) => n.id)); }
      logLedger("curate", "matched " + img.name + " · " + nodes.length + " images");
      closeHead("replied");
      setThread((t) => [...t, {
        type: "msg", role: "assistant", works: nodes.map((n) => n.id),
        content: nodes.length
          ? "The " + nodes.length + " closest to " + img.name + " by " + (byLook ? "look" : "colour") + "."
          : "Nothing here is close to " + img.name + ".",
      }]);
      nextFor(nodes, { tags: [] });
    } catch (err) {
      if (!live()) return;
      closeHead("stalled");
      pushAtlas("That failed: " + (err instanceof Error ? err.message.slice(0, 140) : "unknown") + ". Try again.");
    } finally { if (live()) setPromptBusy(false); }
  }

  async function disconnectEdge(e: React.MouseEvent) {
    e.preventDefault();
    if (!showWiresRef.current) return;
    const edge = pickEdge(e.clientX, e.clientY);
    if (!edge) return;
    const ok = await dialogs.confirm({
      title: "Disconnect these two images?",
      message: edge.kind === "manual"
        ? "This removes the link you drew between them."
        : "This severs the automatic connection; it will not be drawn again.",
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;
    const cut = await write("/api/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: edge.source, b: edge.target, kind: edge.kind }),
    });
    if (!cut.ok) {
      await dialogs.alert({ title: "Still connected", message: cut.message });
      return;
    }
    await loadGraph();
  }

  async function createLink(fromId: number, toId: number) {
    setLinking(true);
    try {
      const made = await write("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromId, toId, kind: "relates" }),
      });
      if (!made.ok) {
        await dialogs.alert({ title: "Link not drawn", message: made.message });
        return;
      }
      await loadGraph();
    } finally {
      setLinking(false);
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return; // right/middle clicks never drag, pan, or wire
    const s = sim.current;
    const port = pickPort(e.clientX, e.clientY);
    if (port) {
      const w = toWorld(e.clientX, e.clientY);
      s.wiring = { from: port, toX: w.x, toY: w.y };
    } else {
      const hit = pick(e.clientX, e.clientY);
      if (hit) s.dragging = hit;
      else s.panning = true;
    }
    s.lastX = e.clientX; s.lastY = e.clientY;
    s.downX = e.clientX; s.downY = e.clientY;
    (e.target as Element).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const s = sim.current;
    if (s.wiring || s.dragging || s.panning) { s.hoveredEdge = null; setEdgeTip(null); }
    if (s.wiring) {
      const w = toWorld(e.clientX, e.clientY);
      s.wiring.toX = w.x; s.wiring.toY = w.y;
      const over = pick(e.clientX, e.clientY);
      s.hovered = over && over !== s.wiring.from ? over : null;
    } else if (s.dragging) {
      const w = toWorld(e.clientX, e.clientY);
      s.dragging.x = w.x; s.dragging.y = w.y;
    } else if (s.panning) {
      s.ox += e.clientX - s.lastX;
      s.oy += e.clientY - s.lastY;
      s.lastX = e.clientX; s.lastY = e.clientY;
    } else {
      const hov = pick(e.clientX, e.clientY);
      s.hovered = hov;
      s.hoveredEdge = hov || !showWiresRef.current ? null : pickEdge(e.clientX, e.clientY);
      const wrap = wrapRef.current!.getBoundingClientRect();
      setTip(hov ? { id: hov.id, label: hov.label, x: e.clientX - wrap.left, y: e.clientY - wrap.top } : null);
      /* a hovered wire explains itself: what KIND of connection, and what
         actually joins the two images (score, shared keyterms, or a hand) */
      const he = s.hoveredEdge;
      if (he) {
        const na = s.byId.get(he.source), nb = s.byId.get(he.target);
        const shared = na && nb ? na.tags.filter((t) => nb.tags.includes(t)).slice(0, 4) : [];
        const title = he.kind === "manual"
          ? "Manual link"
          : he.kind === "tag"
            ? "Keyterm connection"
            : "Similarity " + Math.round(he.score * 100) + "% · " + simMode;
        const desc = he.kind === "manual"
          ? "drawn by hand between these two"
          : shared.length
            ? "shared: " + shared.join(", ")
            : he.kind === "tag" ? null : "visual fingerprint match";
        setEdgeTip({ x: e.clientX - wrap.left, y: e.clientY - wrap.top, title, desc });
      } else {
        setEdgeTip(null);
      }
      canvasRef.current!.style.cursor = pickPort(e.clientX, e.clientY) ? "crosshair" : hov || s.hoveredEdge ? "pointer" : "var(--cursor-grab)";
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    if (e.button !== 0) return; // right-click is disconnect's, never diptych's
    const s = sim.current;
    const wasDrag = s.dragging;
    const wasWiring = s.wiring;
    const moved = Math.hypot(e.clientX - s.downX, e.clientY - s.downY) > 5;
    s.dragging = null; s.panning = false; s.wiring = null;

    if (wasWiring) {
      const target = pick(e.clientX, e.clientY);
      if (target && target.id !== wasWiring.from.id) createLink(wasWiring.from.id, target.id);
      return;
    }
    if (moved) return;
    if (wasDrag) {
      setSelected(wasDrag.id);
      setTrail([]);
      return;
    }
    const edge = showWiresRef.current ? pickEdge(e.clientX, e.clientY) : null;
    if (edge) window.location.href = "/diptych?a=" + edge.source + "&b=" + edge.target;
  }
  /* Zoom about a point: the pixel under the cursor stays under the cursor,
     which is what makes a pinch feel like it is moving the field rather
     than resizing it. */
  const zoomAt = useCallback((cx: number, cy: number, factor: number) => {
    const el = canvasRef.current;
    if (!el) return;
    const s = sim.current;
    const next = Math.max(0.08, Math.min(6, s.scale * factor));
    if (next === s.scale) return;
    const r = el.getBoundingClientRect();
    const mx = cx - r.left - r.width / 2;
    const my = cy - r.top - r.height / 2;
    s.ox = mx - ((mx - s.ox) * next) / s.scale;
    s.oy = my - ((my - s.oy) * next) / s.scale;
    s.scale = next;
  }, []);

  /*
    Zoom hangs off a NON-PASSIVE native listener rather than React's onWheel.

    React registers wheel passively, so preventDefault() inside an onWheel
    handler is ignored -- the field zoomed AND the browser zoomed the whole
    window underneath it, which is what a trackpad pinch did. Claiming the
    event here keeps the gesture inside the canvas.

    It is attached to the CANVAS, not the stage, so the panels floating over
    it keep their own scrolling: a wheel over the conversation scrolls the
    conversation, because that event never reaches this element.
  */
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      /* A trackpad pinch arrives as a wheel event with ctrlKey set and a
         delta of a few units; a mouse notch is about 100. Taking the factor
         from an exponent of the delta makes both continuous, so a pinch
         glides where the old fixed 1.12 step used to jump. */
      const k = e.ctrlKey ? 0.01 : 0.0018;
      const factor = Math.min(2.4, Math.max(0.4, Math.exp(-e.deltaY * k)));
      zoomAt(e.clientX, e.clientY, factor);
    };
    el.addEventListener("wheel", onWheelNative, { passive: false });

    /* Safari answers a pinch with its own gesture events, and its `scale`
       is cumulative for the gesture, so each step is the ratio since last. */
    type GestureEvent = Event & { scale: number; clientX: number; clientY: number };
    let last = 1;
    const onGestureStart = (e: Event) => { e.preventDefault(); last = 1; };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as GestureEvent;
      if (!g.scale || !last) return;
      zoomAt(g.clientX, g.clientY, g.scale / last);
      last = g.scale;
    };
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);

    return () => {
      el.removeEventListener("wheel", onWheelNative);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, [zoomAt]);

  /* the pill tells the truth: the pool it reports is the SAME pool the
     field forms from, prompt results included */
  const poolSize = useMemo(() => {
    let pool = filterTags.length ? raw.nodes.filter((n) => matchesFilters(n.tags)) : raw.nodes;
    const q = effectiveQ;
    if (q) {
      pool = pool.filter((n) =>
        n.label.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)));
    }
    if (promptIds) {
      const rank = new Set(promptIds);
      pool = pool.filter((n) => rank.has(n.id));
    }
    return pool.length;
  }, [raw.nodes, filterTags, matchesFilters, effectiveQ, promptIds]);


  /* the collapsed panel's second room, and the number on its chip. The chip
     counts CATEGORIES engaged while Clear counts TERMS — two different facts,
     rather than the same integer printed twice. */
  const drillGroup = drillKind ? kinds.find((g) => g.kind === drillKind) ?? null : null;
  /* deep only when the room is real — see the drillKind note above */
  const drillDeep = drillGroup !== null;
  const engagedKinds = useMemo(
    () => kinds.filter((g) => g.items.some((t) => filterTags.includes(t.name))).length,
    [kinds, filterTags],
  );

  /* the tuning controls, shared by the desktop dropdown and the mobile
     filter drawer */
  const tuneControls = (
    <>
      <Select
        value={simMode}
        onChange={(v) => setSimMode(v as typeof simMode)}
        ariaLabel="What similarity means"
        width="100%"
        options={[
          { value: "blend", label: "Similarity: blend" },
          { value: "structure", label: "Similarity: structure" },
          { value: "color", label: "Similarity: colour" },
          { value: "aesthetic", label: "Similarity: aesthetic" },
        ]}
      />
      <label>
        <span className="mono-xs">cards on field · {cap >= poolSize && poolSize > 0 ? "all " + poolSize : cap}</span>
        <input
          type="range" min="20" max={Math.max(60, poolSize)} step="10"
          value={Math.min(cap, Math.max(60, poolSize))}
          onChange={(e) => setCap(Number(e.target.value))}
        />
      </label>
      <label>
        <span className="mono-xs">similarity ≥ {(minScore * 100).toFixed(0)}%</span>
        <input
          type="range" min="0.7" max="0.95" step="0.01"
          value={minScore}
          onChange={(e) => setMinScore(Number(e.target.value))}
        />
      </label>
      <div className="graph-tune__toggle">
        <span className="mono-xs">connections</span>
        <button
          type="button"
          className={"graph-switch" + (showWires ? " is-on" : "")}
          onClick={() => setWires(!showWires)}
          role="switch"
          aria-checked={showWires}
          aria-label="Show connections"
        >
          <span aria-hidden>{showWires ? "on" : "off"}</span>
          <i aria-hidden />
        </button>
      </div>
    </>
  );

  return (
    <>
      <header className="topbar">
        <div className="topbar__lede">
          <h1 className="topbar__title">Network</h1>
          <span className="pill pill--static">{poolSize} media</span>
          {linking && <span className="pill pill--static"><span className="spin" style={{ width: 10, height: 10 }} /> linking</span>}
        </div>
        <div className="topbar__spacer" />
        {/* the repo, beside the theme switch: the full build lives there */}
        <a className="gh-link" href={REPO_URL} target="_blank" rel="noreferrer" title="Atlas on GitHub — the full build" aria-label="Atlas on GitHub">
          <IconGitHub width={16} height={16} />
        </a>
        <ThemeToggle />
      </header>
      {/* The rail heads the work area and spans it; the inspector and the
          stage share the row beneath (see .work--railed). */}
      <div className="work work--railed">
        <div className="graph-rail">
          <button
            className={"graph-rail__cat graph-filterbtn" + (filterTags.length > 0 ? " has-active" : "")}
            onClick={() => { setFilterSheetOpen(true); setSheetOpen(false); }}
          >
            Filter
            {filterTags.length > 0 && <span className="cat-count">{filterTags.length}</span>}
          </button>
          {/* One FILTERS door at every width, onto a panel with two rooms:
              the categories, and one category's terms. Laid out along the
              rail they ran to thirteen menus, and folding the sidebar was
              enough to swap one form for the other.
              .graph-catwrap is load-bearing, not decoration: the away
              handler above tests .closest(".graph-catwrap"), so the panel
              gets dismiss-on-outside-click for free, and the
              graph-filter-trigger- id convention keeps Escape's refocus
              working with no second listener. */}
            <>
              {/* No vocabulary, no door: an untagged archive would open an
                  empty panel. */}
              {kinds.length > 0 && (
              <span className="graph-catwrap graph-drillwrap" data-filter-kind="all">
                <button
                  type="button"
                  id="graph-filter-trigger-all"
                  className={
                    "graph-rail__cat graph-drillbtn" +
                    (openKind === "all" ? " is-open" : "") +
                    (filterTags.length > 0 ? " has-active" : "")
                  }
                  onClick={() => setOpenKind(openKind === "all" ? null : "all")}
                  aria-expanded={openKind === "all"}
                  aria-controls="graph-filter-panel-all"
                >
                  Filters
                  {engagedKinds > 0 && <span className="cat-count">{engagedKinds}</span>}
                  <IconChevronDown />
                </button>
                {openKind === "all" && (
                  <div
                    id="graph-filter-panel-all"
                    className="graph-drop graph-drop--terms graph-drop--drill"
                    role="group"
                    aria-label="Filters"
                  >
                    {/* one window, two panes, one track. The frame never
                        resizes — not between rooms, not between a
                        four-term category and a two-hundred-term one —
                        because a box that breathes slides Clear out from
                        under the cursor mid-gesture. */}
                    {/* The invariant, enforced where it can never rot: the viewport
                        NEVER scrolls — rooms move only by the track's transform. Any
                        scroll that sneaks in (a focus chase, find-in-page, a future
                        focusable child) is undone in the same event. */}
                    <div
                      className="drill__viewport"
                      onScroll={(e) => {
                        if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
                        if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
                      }}
                    >
                      <div className={"drill__track" + (drillDeep ? " is-deep" : "")}>
                        <div className="drill__pane" inert={drillDeep || undefined}>
                          <div className="drill__bar">
                            <span className="drill__here">Filters</span>
                            {filterTags.length > 0 && <span className="cat-count">{filterTags.length}</span>}
                          </div>
                          {kinds.map((g) => {
                            const selCount = g.items.filter((t) => filterTags.includes(t.name)).length;
                            return (
                              <button
                                key={g.kind}
                                type="button"
                                className={"drill__cat" + (selCount > 0 ? " has-active" : "")}
                                onClick={() => setDrillKind(g.kind)}
                              >
                                <span className="drill__kind">{KIND_LABEL[g.kind] ?? g.kind}</span>
                                {selCount > 0 && <span className="cat-count">{selCount}</span>}
                                <span className="drill__total">{g.items.length}</span>
                                <IconCaret className="drill__chev" width={11} height={11} />
                              </button>
                            );
                          })}
                        </div>
                        <div className="drill__pane" inert={!drillDeep || undefined}>
                          {drillGroup && (() => {
                            const selCount = drillGroup.items.filter((t) => filterTags.includes(t.name)).length;
                            const visibleTerms = alphabetizeTerms(narrowTerms(drillGroup.items));
                            return (
                              <>
                                <button type="button" className="drill__bar drill__back" onClick={() => setDrillKind(null)}>
                                  <IconArrowLeft className="drill__arrow" width={13} height={13} />
                                  <span className="drill__crumb">Filters</span>
                                  <span className="drill__sep" aria-hidden>/</span>
                                  <span className="drill__here">{KIND_LABEL[drillGroup.kind] ?? drillGroup.kind}</span>
                                  {selCount > 0 && <span className="cat-count">{selCount}</span>}
                                </button>
                                {drillGroup.items.length > TERM_SEARCH_AT && (
                                  <div className="drop-find">
                                    {/* NO autoFocus. It fired while the track was still
                                        traversing, and the browser answered by scrolling
                                        the overflow:hidden viewport to chase the input —
                                        scrollLeft 373 stacked on translateX(-378), both
                                        panes off-screen, the room rendered as a void
                                        (measured). The deliberate focus happens after the
                                        traverse, with preventScroll, in the effect above. */}
                                    <input
                                      ref={drillFindRef}
                                      value={termQ}
                                      placeholder={"Search " + drillGroup.items.length + " " + (KIND_LABEL[drillGroup.kind] ?? drillGroup.kind).toLowerCase() + " terms..."}
                                      onChange={(e) => setTermQ(e.target.value)}
                                      aria-label={"Narrow the " + drillGroup.kind + " list"}
                                    />
                                    {termQ && <span className="drop-find__n" role="status" aria-live="polite">{visibleTerms.length} of {drillGroup.items.length}</span>}
                                  </div>
                                )}
                                <div className="graph-drop__list">
                                  {visibleTerms.length === 0 && (
                                    <span className="drop-find__none">nothing matches &ldquo;{termQ}&rdquo;</span>
                                  )}
                                  {visibleTerms.map((t) => (
                                    <FilterCheckboxRow
                                      key={t.id}
                                      term={t}
                                      checked={filterTags.includes(t.name)}
                                      onToggle={toggleFilterTag}
                                    />
                                  ))}
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                    <div className="drill__foot">
                      <span className="mono-xs">
                        {filterTags.length > 0
                          ? filterTags.length + (filterTags.length === 1 ? " term" : " terms · any per category, every category")
                          : "no filters · all media showing"}
                      </span>
                      {filterTags.length > 0 && (
                        <button className="graph-rail__clear" onClick={() => setFilterTags([])} title="Remove all selected keyterms">
                          Clear<span className="cat-count">{filterTags.length}</span>
                        </button>
                      )}
                    </div>
                    <span className="u-visually-hidden" role="status" aria-live="polite">
                      {drillGroup
                        ? (KIND_LABEL[drillGroup.kind] ?? drillGroup.kind) + " filters, " + drillGroup.items.length + " terms"
                        : "All filter categories, " + kinds.length}
                    </span>
                  </div>
                )}
              </span>
              )}
              {/* Clear stays ON the rail as well as in the panel: removing
                  everything should never require opening anything. */}
              {filterTags.length > 0 && (
                <button
                  className="graph-rail__clear"
                  onClick={() => setFilterTags([])}
                  title="Remove all selected keyterms"
                >
                  Clear<span className="cat-count">{filterTags.length}</span>
                </button>
              )}
            </>
          <span className="graph-catwrap graph-tunewrap">
            <button
              type="button"
              id="graph-filter-trigger-tune"
              className={"graph-rail__cat" + (openKind === "tune" ? " is-open" : "")}
              onClick={() => setOpenKind(openKind === "tune" ? null : "tune")}
              aria-expanded={openKind === "tune"}
              aria-controls="graph-filter-panel-tune"
            >
              Settings<IconChevronDown />
            </button>
            {openKind === "tune" && (
              <div id="graph-filter-panel-tune" className="graph-drop graph-drop--tune">{tuneControls}</div>
            )}
          </span>
          <span className="graph-catwrap graph-helpwrap">
            <button
              type="button"
              id="graph-filter-trigger-help"
              className={"graph-rail__cat" + (openKind === "help" ? " is-open" : "")}
              onClick={() => setOpenKind(openKind === "help" ? null : "help")}
              aria-label="How the field works"
              title="How the field works"
              aria-expanded={openKind === "help"}
              aria-controls="graph-filter-panel-help"
            >
              <i className="info-i" aria-hidden />
            </button>
            {openKind === "help" && (
              <div id="graph-filter-panel-help" className="graph-drop graph-drop--help">
                <div className="help-row">
                  <svg viewBox="0 0 16 16" aria-hidden><path d="M8 1.5v13M1.5 8h13M8 1.5 6 3.5M8 1.5l2 2M8 14.5l-2-2M8 14.5l2-2M1.5 8l2-2M1.5 8l2 2M14.5 8l-2-2M14.5 8l-2 2" /></svg>
                  <span className="mono-xs">pan to spawn more of the field</span>
                </div>
                <div className="help-row">
                  <svg viewBox="0 0 16 16" aria-hidden><circle cx="3.2" cy="8" r="1.8" /><path d="M5 8h6.5M11.5 8 9.5 6M11.5 8l-2 2" /></svg>
                  <span className="mono-xs">drag a port onto a card to connect</span>
                </div>
                <div className="help-row">
                  <svg viewBox="0 0 16 16" aria-hidden><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z" /><circle cx="8" cy="8" r="1.7" /></svg>
                  <span className="mono-xs">hover a wire to see what it means</span>
                </div>
                <div className="help-row">
                  <svg viewBox="0 0 16 16" aria-hidden><rect x="1.5" y="3.5" width="5.6" height="9" rx="1" /><rect x="8.9" y="3.5" width="5.6" height="9" rx="1" /></svg>
                  <span className="mono-xs">click a wire for a diptych</span>
                </div>
                <div className="help-row">
                  <svg viewBox="0 0 16 16" aria-hidden><path d="M1.5 8h4.5M10 8h4.5M8.9 5.9l-1.8 4.2" /></svg>
                  <span className="mono-xs">right-click a wire to disconnect</span>
                </div>
                <div className="help-row">
                  <svg viewBox="0 0 16 16" aria-hidden><path d="M1.5 8s2.4-4 6.5-4c1.2 0 2.3.35 3.2.85M14.5 8s-2.4 4-6.5 4c-1.2 0-2.3-.35-3.2-.85M2.5 13.5l11-11" /></svg>
                  <span className="mono-xs">hide connections under tune</span>
                </div>
              </div>
            )}
          </span>
          <div className="graph-rail__spacer" />
          <div className={"viewswitch" + (panel === "search" ? " is-search" : "")} role="group" aria-label="Mode">
            {/* Switching mode shows a different panel. That is ALL it does.
                Search used to call clearPrompt() on the way in, which threw away the
                conversation, the ids the agent had put on the field, the colour grid and the
                undo history: a whole session, discarded by a control that looks like a tab.
                Nothing needed it. effectiveQ below already ignores the query outside search
                mode, so a stale query cannot silently intersect the agent's results, and the
                input says "Search the field" because that is what it does: it narrows what
                is showing rather than starting again. Clear, in the conversation's own head,
                is the one door that empties it. */}
            <button className={panel === "prompt" ? "is-active" : ""} onClick={() => { setPanel("prompt"); setSheetOpen(true); }}>Prompt</button>
            <button className={panel === "search" ? "is-active" : ""} onClick={() => { setPanel("search"); setSheetOpen(true); }}>Search</button>
          </div>
        </div>

        {selected !== null && (
          <div className="inspector-shell">
            <Inspector
              key={selected}
              imageId={selected}
              collections={collections}
              onClose={() => { setSelected(null); setTrail([]); }}
              onNavigate={(id) => {
                setTrail((t) => (selected !== null ? [...t, selected] : t));
                setSelected(id);
              }}
              onBack={trail.length ? () => {
                const t = [...trail];
                const prev = t.pop()!;
                setTrail(t);
                setSelected(prev);
              } : null}
              onRowPatch={() => {}}
              onRemoved={() => loadGraph().catch(() => {})}
              readOnly={readOnly}
            />
          </div>
        )}

        <main className="pane pane--flush" tabIndex={-1}>
          <div className="graph-stage" ref={wrapRef}>
            {poolSize === 0 && (
              <div className="graph-empty" role="status">
                <b>Nothing on the field.</b>
                <span>
                  {effectiveQ
                    ? <>No image matches &ldquo;{effectiveQ}&rdquo;.</>
                    : filterTags.length
                      ? <>No image carries {filterTags.length === 1 ? "that term" : "every one of those categories"}.</>
                      : <>The library has nothing to show.</>}
                </span>
                {(effectiveQ || filterTags.length > 0) && (
                  <button
                    type="button"
                    onClick={() => { setFilterTags([]); setSearchQ(""); setAppliedQ(""); setPromptIds(null); }}
                  >
                    Show everything again
                  </button>
                )}
              </div>
            )}
            <canvas
              ref={canvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onContextMenu={disconnectEdge}
            />
            <div className="graph-top">
              {/* mobile: the whole filter section as a bottom drawer */}
              <div className={"graph-below graph-filtersheet" + (filterSheetOpen ? " is-open" : "")} aria-label="Filters">
                <div
                  className="sheet-grab"
                  onPointerDown={grabDown}
                  onPointerMove={grabMove}
                  onPointerUp={(e) => grabUp(e, () => setFilterSheetOpen(false))}
                  onPointerCancel={(e) => grabUp(e, () => {})}
                ><i aria-hidden /></div>
                <div className="filtersheet__head">
                  <span className="mono-label">Filters</span>
                  <div className="filtersheet__actions">
                    {filterTags.length > 0 && (
                      <button className="graph-rail__clear" onClick={() => setFilterTags([])}>
                        Clear<span className="cat-count">{filterTags.length}</span>
                      </button>
                    )}
                    <button className="closebtn" onClick={() => setFilterSheetOpen(false)}>Close</button>
                  </div>
                </div>
                <div className="filtersheet__scroll">
                  {kinds.map((g) => {
                    const sel = g.items.filter((t) => filterTags.includes(t.name)).length;
                    const open = openFilterSec === g.kind;
                    return (
                      <div key={g.kind} className={"fsec" + (open ? " is-open" : "")}>
                        <button
                          className="fsec__head"
                          onClick={() => setOpenFilterSec(open ? null : g.kind)}
                          aria-expanded={open}
                        >
                          <IconCaret className={"term-group__caret" + (open ? " is-open" : "")} />
                          <span className="mono-xs fsec__kind">{KIND_LABEL[g.kind] ?? g.kind}</span>
                          {sel > 0 && <span className="cat-count">{sel}</span>}
                          <span className="fsec__total">{g.items.length}</span>
                        </button>
                        <div className={"fsec__wrap" + (open ? " is-open" : "")}>
                          <div className="fsec__list">
                            {g.items.length > TERM_SEARCH_AT && (
                              <div className="drop-find drop-find--sheet">
                                <input
                                  value={termQ}
                                  placeholder={"Search " + g.items.length + " terms..."}
                                  onChange={(e) => setTermQ(e.target.value)}
                                  tabIndex={open ? 0 : -1}
                                  aria-label={"Narrow the " + g.kind + " list"}
                                />
                              </div>
                            )}
                            {narrowTerms(g.items).map((t) => {
                              const on = filterTags.includes(t.name);
                              return (
                                <FilterCheckboxRow
                                  key={t.id}
                                  term={t}
                                  checked={on}
                                  onToggle={toggleFilterTag}
                                  tabIndex={open ? 0 : -1}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div className={"fsec" + (openFilterSec === "tune" ? " is-open" : "")}>
                    <button
                      className="fsec__head"
                      onClick={() => setOpenFilterSec(openFilterSec === "tune" ? null : "tune")}
                      aria-expanded={openFilterSec === "tune"}
                    >
                      <IconCaret className={"term-group__caret" + (openFilterSec === "tune" ? " is-open" : "")} />
                      <span className="mono-xs fsec__kind">Settings</span>
                      <span className="fsec__total" />
                    </button>
                    <div className={"fsec__wrap" + (openFilterSec === "tune" ? " is-open" : "")}>
                      <div className="fsec__tune">{tuneControls}</div>
                    </div>
                  </div>
                </div>
              </div>

              {panelIn && panel === "search" && (
                <div className={"graph-below" + (sheetOpen && !filterSheetOpen ? " is-open" : "")}>
                  <div
                    className="sheet-grab"
                    onPointerDown={grabDown}
                    onPointerMove={grabMove}
                    onPointerUp={(e) => grabUp(e, () => setSheetOpen(false))}
                    onPointerCancel={(e) => grabUp(e, () => {})}
                  ><i aria-hidden /></div>
                  <div className="filtersheet__head sheet-only">
                    <span className="mono-label">Search</span>
                    <button className="closebtn" onClick={() => setSheetOpen(false)}>Close</button>
                  </div>
                  <div className="graph-rail__input">
                    <input
                      value={searchQ}
                      placeholder="Search the field: title, keyterm, artist, anything..."
                      onChange={(e) => setSearchQ(e.target.value)}
                      aria-label="Search the field"
                    />
                    {searchQ && (
                      <button className="xbtn" onClick={() => setSearchQ("")} aria-label="Clear search" title="Clear">
                        <IconX width={11} height={11} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {panelIn && panel === "prompt" && (
                /* chatdock: the panel plus its light-table drawer, one piece
                   of furniture — the drawer docks behind the panel's right
                   edge and slides out when outside finds arrive */
                <div className="chatdock">
                <div className={"graph-below graph-below--chat" + (conversationCollapsed ? " is-collapsed" : "") + (sheetOpen && !filterSheetOpen ? " is-open" : "")}>
                  <div
                    className="chat-edge"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Chat panel width. Drag, or use the left and right arrows."
                    title="Drag to resize · double-click to reset"
                    tabIndex={0}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      chatDrag.current = { x: e.clientX, w: chatWidth(e.currentTarget) };
                      chatSizing(true);
                    }}
                    onPointerMove={(e) => { const d = chatDrag.current; if (d && e.clientX !== d.x) sizeChat(d.w + d.x - e.clientX); }}
                    onPointerUp={endChatDrag}
                    onPointerCancel={endChatDrag}
                    onLostPointerCapture={endChatDrag}
                    onDoubleClick={() => { chatSizing(true); sizeChat(null); chatSizing(false); }}
                    onKeyDown={(e) => {
                      const by = e.key === "ArrowLeft" ? 24 : e.key === "ArrowRight" ? -24 : 0;
                      if (!by) return;
                      e.preventDefault(); chatSizing(true); sizeChat(chatWidth(e.currentTarget) + by); chatSizing(false);
                    }}
                  />
                  <div
                    className="sheet-grab"
                    onPointerDown={grabDown}
                    onPointerMove={grabMove}
                    onPointerUp={(e) => grabUp(e, () => setSheetOpen(false))}
                    onPointerCancel={(e) => grabUp(e, () => {})}
                  ><i aria-hidden /></div>
                  <div className="chatbox">
                    <div className="chathead">
                      <span className={"mono-label graph-topic" + (headTopic ? " has-topic" : "")} title={headTopic ?? undefined}>
                        {headTopic ?? "Agent"}
                      </span>
                      <div className="filtersheet__actions">
                        {(thread.length > 0 || promptIds) && (
                          <button className="closebtn" onClick={clearPrompt} title="Start a new conversation. This one is kept in History.">New</button>
                        )}
                        <button className="closebtn sheet-only" onClick={() => setSheetOpen(false)}>Close</button>
                        <button
                          type="button"
                          className="closebtn histpill"
                          onClick={() => setHistOpen((o) => !o)}
                          aria-expanded={histOpen}
                          aria-controls="graph-history"
                          title="Your conversations"
                        >
                          <IconClock width={11} height={11} />
                          History
                        </button>
                        <button
                          type="button"
                          className="chathead__toggle"
                          onClick={() => setConversationCollapsed((collapsed) => !collapsed)}
                          aria-expanded={!conversationCollapsed}
                          aria-controls="graph-conversation-content"
                          aria-label={conversationCollapsed ? "Expand conversation" : "Collapse conversation"}
                          title={conversationCollapsed ? "Expand conversation" : "Collapse conversation"}
                        >
                          <IconChevronDown
                            width={14}
                            height={14}
                            className={"chathead__chevron" + (conversationCollapsed ? "" : " is-expanded")}
                          />
                        </button>
                      </div>
                    </div>
                    {/* The combination, made visible where it is acted on.
                        Keyterms, the search box and the agent's own results
                        all narrow the same field and INTERSECT — so an answer
                        of eleven can be eleven because of a filter pinned ten
                        minutes ago, on the far side of the stage, with the
                        menu shut. The conversation is where that number gets
                        read, so the standing terms belong here too, and each
                        one lifts from the same spot rather than sending the
                        human back across the rail to find it. */}
                    {!conversationCollapsed && filterTags.length > 0 && (
                      <div className="chatfilters">
                        <span className="mono-xs chatfilters__k">narrowed by</span>
                        {filterTags.map((t) => (
                          <button
                            key={t}
                            type="button"
                            className="chatfilters__chip"
                            onClick={() => toggleFilterTag(t)}
                            title={"Stop narrowing by " + t}
                          >
                            {t}<span aria-hidden>×</span>
                          </button>
                        ))}
                        {filterTags.length > 1 && (
                          <button type="button" className="chatfilters__all" onClick={() => setFilterTags([])}>
                            clear all
                          </button>
                        )}
                      </div>
                    )}
                    <div
                      id="graph-conversation-content"
                      className="conversation-body"
                      hidden={conversationCollapsed}
                    >
                    <div className={"chatstage" + (histOpen ? " is-hist" : "")}>
                    <div id="graph-history" className={"chat-hist" + (histOpen ? " is-open" : "")} aria-hidden={!histOpen}>
                      {/* the bar: a new conversation as the same grey pill the
                          head uses, and the way out at the far right */}
                      <div className="chat-hist__bar">
                        <button type="button" className="closebtn chat-hist__new" onClick={() => { setHistOpen(false); clearPrompt(); }}>
                          <IconPlus width={11} height={11} />New conversation
                        </button>
                        <button type="button" className="chat-hist__close" aria-label="Close history" title="Close history" onClick={() => setHistOpen(false)}>
                          <IconX width={11} height={11} />
                        </button>
                      </div>
                      <div className="chat-hist__list" role="listbox" aria-label="Conversations">
                        {histRows.map((c, i) => (
                          <button
                            key={c.id}
                            type="button"
                            className={"chat-hist__row" + (c.id === currentId ? " is-on" : "")}
                            /* its place in the settle, capped: past the
                               seventh row they all arrive together */
                            style={{ ["--i" as string]: Math.min(i, 7) }}
                            role="option"
                            aria-selected={c.id === currentId}
                            onClick={() => openConvo(c.id)}
                            title={c.topic}
                          >
                            {c.id === currentId && <span className="chat-hist__dot" aria-hidden />}
                            <span className="chat-hist__t">{c.topic || "Untitled"}</span>
                            <span
                              className="chat-hist__x"
                              role="button"
                              tabIndex={-1}
                              title="Remove this conversation"
                              aria-label="Remove this conversation"
                              onClick={(e) => { e.stopPropagation(); removeConvo(c.id); }}
                            >×</span>
                          </button>
                        ))}
                        {histRows.length === 0 && (
                          <div className="chat-hist__empty">Nothing kept yet. Ask something and it will be here.</div>
                        )}
                      </div>
                      <div className="chat-hist__foot">
                        <span>{histRows.length} conversation{histRows.length === 1 ? "" : "s"}</span>
                        <span className="sp" />
                        {histRows.length > 1 && <button type="button" onClick={clearHistory}>clear history</button>}
                      </div>
                    </div>
                    <div className="chatscroll">
                    {/* The opener is the agent's first turn, and it stays: the
                        conversation reads from its first word, and nothing is
                        ever wiped. A hello and a short introduction; the
                        offers live above the composer, not in the message. */}
                    {boot >= 0 && (
                    <div className={"agent-home" + (thread.length > 0 || promptBusy ? " is-started" : "")}>
                      <div className="chat-msg is-ai">
                        <span className="mono-xs ct-who">atlas</span>
                        {boot === 0 && thread.length === 0 && !promptBusy ? (
                          <p className="agent-home__think"><GlyphLoader size={15} working /></p>
                        ) : (
                          <>
                            <Sweep className="agent-home__say" fresh={boot === 1} text={readOnly
                              ? "Hi, I’m Atlas. I can search this archive, filter it by keyterm, sort what is showing, and search through the connected museums, Are.na and more."
                              : "Hi, I’m Atlas. One agent, four skills: I find and filter the archive, sort what is showing, search through the connected museums, Are.na and more, and save what is worth keeping."} />
                            {/* the one instruction, on its own line so it stands a little apart */}
                            <Sweep className="agent-home__say agent-home__cmd" fresh={boot === 1} text="Type “/” to see every command." />
                          </>
                        )}
                      </div>
                    </div>
                    )}
                    {(() => {
                      const lastAi = thread.findLastIndex((x) => x.type === "msg" && x.role === "assistant");
                      /* what one item of the thread shows, inside its turn's ATLAS */
                      const show = (m: ThreadItem, i: number): React.ReactNode => {
                      if (m.type === "head" || m.type === "tool") return null;
                      if (m.type === "msg") {
                        /* the answer in full white, then a line for each further fact */
                        const said = points(m.content), fresh = isFresh(m);
                        return (
                          <div key={i} className="ct-msg">
                            <Sweep className="ct-say" text={said[0] ?? ""} fresh={fresh} />
                            {said.slice(1).map((x, k) => <Sweep key={k} className="ct-more" text={x} fresh={fresh} />)}
                            <Late fresh={fresh}>
                            {m.tags && (
                              <TagList
                                ids={m.tags.ids}
                                nodes={raw.nodes}
                                terms={keyterms}
                                order={KIND_ORDER}
                                label={KIND_LABEL}
                                picked={filterTags}
                                onPick={(name) => setFilterTags((f) => (f.includes(name) ? f.filter((x) => x !== name) : [...f, name]))}
                                onClear={() => setFilterTags([])}
                                onOpen={openInPanel}
                              />
                            )}
                            {m.works && <WorksStrip ids={m.works} nodes={raw.nodes} selected={selected} onOpen={openInPanel} />}
                            {/* a question whose answer is the list below has nothing to copy */}
                            {thread[i + 1]?.type !== "pick" && (
                              <div className="msg-acts">
                                {i === lastAi && steps > 0 && (
                                  <button onClick={undoLast} disabled={promptBusy} title="Undo this exchange" aria-label="Undo this exchange">
                                    <IconUndo width={16} height={16} />
                                  </button>
                                )}
                                <button onClick={() => void copyReply(m.content, i)} title="Copy this reply" aria-label="Copy this reply">
                                  {copied === i ? <IconCheck width={16} height={16} /> : <IconCopy width={16} height={16} />}
                                </button>
                              </div>
                            )}
                            </Late>
                          </div>
                        );
                      }
                      if (m.type === "piece") {
                        return (
                          <Late key={i} fresh={isFresh(m)}>
                            <Piece piece={m.piece} readOnly={readOnly} busy={promptBusy} titleOf={titleOf} onOpen={(id) => { if (raw.nodes.some((n) => n.id === id)) openInPanel(id); }} onAct={onPieceAct(m.piece)} marks={marks} onMark={mark} />
                          </Late>
                        );
                      }
                      if (m.type === "pick") {
                        if (m.picked || !pickLists || i !== pickAt) return null;
                        const word = kindWord(m.kind);
                        const choose = (key: string, label: string) => {
                          setThread((it) => it.map((x, j) => (j === i && x.type === "pick" ? { ...x, picked: key } : x)));
                          void dispatchCta(key, label);
                        };
                        return (
                          <KeytermPicker
                            key={i}
                            noun={word}
                            plural={word === "kind of work" ? "kinds of work" : word === "process" ? "processes" : word + "s"}
                            library={pickLists.library}
                            field={pickLists.field}
                            fieldSize={pickLists.size}
                            startScope={m.scope}
                            startQuery={m.query}
                            onPick={(name, scope) => choose((scope === "field" ? "within:" : "only:") + name, name)}
                            onSearch={(q) => void sendPrompt("Search for “" + q + "”")}
                          />
                        );
                      }
                      if (m.type === "ctas") {
                        /* only the live set draws. A choice once made is said
                           by your own bubble below it, and a set passed over
                           is spent; neither stays on as a dimmed row. A set
                           of one-line asks takes the round form; choices
                           with a line of detail stay cards. */
                        if (m.picked) return null;
                        const pills = m.options.every((o) => !o.sub || ARCH_NAMES.has(o.sub));
                        return (
                          <Late key={i} fresh={isFresh(m)} className={"agent-ctas" + (pills ? " agent-ctas--pills" : "")}>
                            {m.options.map((o) => (
                              <button
                                key={o.key}
                                className={"agent-cta" + (pills ? " agent-cta--pill" : "")}
                                onClick={() => onCta(i, o.key, o.label)}
                              >
                                <CtaFace opt={o} />
                              </button>
                            ))}
                          </Late>
                        );
                      }
                      if (m.type === "timeline") {
                        const row = (e: LedgerRow, j: number) => (
                          <div key={j} className="agent-tl__row">
                            <span className="agent-tl__t">{e.t}</span>
                            <span className={"agent-tl__who" + (e.who === "you" ? " is-you" : "")}>{e.who}</span>
                            <span className="agent-tl__what">{e.what}</span>
                          </div>
                        );
                        return (
                          <div key={i} className="agent-tl">
                            <span className="mono-label">Ledger · this session</span>
                            {ledger.current.length === 0 ? (
                              <p className="agent-tl__empty">Nothing yet. Every search, sort, proposal and decision from this session collects here.</p>
                            ) : ledger.current.map(row)}
                            {/* the archive's own ledger, newest first: what
                                every agent and the human did, kept across
                                sessions. Absent on the hosted copy. */}
                            {m.archive && (
                              <>
                                <span className="mono-label" style={{ marginTop: 6 }}>Ledger · this archive</span>
                                {m.archive.length === 0
                                  ? <p className="agent-tl__empty">The ledger is empty.</p>
                                  : m.archive.map(row)}
                              </>
                            )}
                          </div>
                        );
                      }
                      if (m.type === "skills") {
                        return (
                          <div key={i} className="agent-skills">
                            <span className="mono-label">Everything I can do</span>
                            {SKILLS.map((grp) => (
                              <div key={grp.arch} className="agent-skills__grp">
                                <div className="agent-skills__head">
                                  <b>{grp.arch}</b><span>{grp.note}</span>
                                </div>
                                <div className="agent-ctas">
                                  {[...grp.keys.map((k) => CTA_META[k]), ...grp.able.map((k) => can(k))].filter((o) => !readOnly || !WRITES.has(o.key)).map((o) => {
                                    const k = o.key;
                                    return (
                                      <button key={k} className="agent-cta" onClick={() => void dispatchCta(o.key, o.label)}>
                                        <CtaFace opt={o} />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                            <button className="agent-cta agent-skills__tree" onClick={() => setTreeOpen(true)}><CtaFace opt={{ key: "tree", label: "Open the skill tree" }} /></button>
                          </div>
                        );
                      }
                      if (m.type === "outcome") {
                        return (
                          <div key={i} className="agent-out">
                            {m.rows.map((r, j) => (
                              <div key={j} className="agent-out__row">
                                <OutIcon kind={r.icon} />
                                <span>{r.text}</span>
                              </div>
                            ))}
                          </div>
                        );
                      }
                      if (m.type === "refine") {
                        return (
                          <RefineBlock
                            key={i}
                            item={m}
                            busy={promptBusy}
                            platforms={connected}
                            onBack={() => {
                              const k = thread.findIndex((x, j) => j > i && x.type === "msg" && x.role === "user");
                              if (k > 0) revertTo(k, false);
                            }}
                            onGo={(text, ask) => {
                              setThread((it) => it.map((x, j) => (j === i && x.type === "refine" ? { ...x, sent: text } : x)));
                              void sendPrompt(text, false, ask);
                            }}
                          />
                        );
                      }
                      if (m.type === "candidates") {
                        /* the images live on the light table, docked to the
                           panel's right; the thread keeps a one-line trace
                           that can put them back on it */
                        return (
                          <div key={i} className="agent-cands agent-cands--line">
                            <div className="agent-cands__t">
                              from outside · “{m.query}” · {m.items.length} candidate{m.items.length === 1 ? "" : "s"},{" "}
                              {m.items.filter((c) => c.keepable).length} keepable
                            </div>
                            <button
                              className="agent-cands__open"
                              onClick={() => { setLightTable(mergeCandidates(null, m)); setLtOpen(true); }}
                            >
                              on the light table
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div key={i} className={"agent-prop" + (m.status !== "pending" ? " is-" + m.status : "")}>
                          <div className="agent-prop__t">proposal &middot; {
                            m.status === "pending" ? "needs you"
                            : m.status === "superseded" ? "replaced"
                            : m.status
                          }</div>
                          <p>
                            {/* "Create" on a name that already exists was a lie told at the
                                decision point: the write path reuses the folder whose slug
                                matches and adds to it. The card now says which it is. */}
                            {m.exists
                              ? <>Add {m.ids.length} image{m.ids.length === 1 ? "" : "s"} to the existing folder <b>{m.name}</b>.</>
                              : <>Create <b>{m.name}</b> and file {m.ids.length} image{m.ids.length === 1 ? "" : "s"} into it.</>}
                            {m.note ? " " + m.note : ""} Nothing is written until you accept.
                          </p>
                          {m.status === "pending" ? (
                            <div className="agent-prop__row">
                              <button className="agent-prop__yes" onClick={() => acceptProposal(i)}>Accept</button>
                              <button className="agent-prop__no" onClick={() => rejectProposal(i)}>Reject</button>
                            </div>
                          ) : null}
                        </div>
                      );
                      };
                      return turns.map((t, ti) => {
                        const live = ti === turns.length - 1 && (promptBusy || headRunning || toolRunning);
                        const ask = t.ask === null ? null : thread[t.ask];
                        const worked = t.items.some((i) => { const x = thread[i]; return x.type === "tool" && x.status === "done"; });
                        /* a head and the steps after it are one task card, drawn where they start */
                        const cards = new Map<number, { head: HeadItem | null; tools: ToolItem[] }>();
                        let card: { head: HeadItem | null; tools: ToolItem[] } | null = null;
                        for (const i of t.items) {
                          const x = thread[i];
                          if (x.type === "head") cards.set(i, (card = { head: x, tools: [] }));
                          else if (x.type === "tool") { if (!card) cards.set(i, (card = { head: null, tools: [] })); card.tools.push(x); }
                          else card = null;
                        }
                        return (
                          <article key={"turn" + (t.ask ?? -1)} className={"ct-turn" + (leaving !== null && t.ask !== null && t.ask >= leaving ? " is-leaving" : "")}>
                            {ask?.type === "msg" && t.ask !== null && (
                              <Ask text={ask.content} files={ask.files} at={ask.at} locked={toolRunning && !promptBusy} onBack={() => revertTo(t.ask!)} />
                            )}
                            {(t.items.length > 0 || live) && (
                              <div className={"ct-atlas" + (live ? " is-working" : worked ? " is-done" : "")}>
                                <span className="mono-xs ct-who">atlas</span>
                                {t.items.map((i) => {
                                  const c = cards.get(i);
                                  if (!c) return show(thread[i], i);
                                  /* what each step came to, said as it lands */
                                  const lines = c.tools.map((r) => ({ r, l: r.status === "done" ? stepLine(r) : null })).filter((x) => x.l).slice(-3);
                                  return (
                                    <div key={i} className="ct-work">
                                      <TaskTurn head={c.head} tools={c.tools} />
                                      {lines.map(({ r, l }) => <Sweep key={r.at} className="ct-more" lead={l![0]} text={l![1]} fresh={isFresh(r)} />)}
                                    </div>
                                  );
                                })}
                                {live && !t.items.length && <p className="agent-think"><GlyphLoader size={15} working /><span className="agent-shim">reading your request…</span></p>}
                              </div>
                            )}
                          </article>
                        );
                      });
                    })()}
                      {(thread.length > 0 || promptBusy) && <div ref={threadEndRef} />}
                    </div>
                    </div>
                    {draft.trim().startsWith("/") && (
                      <div className="agent-palette" aria-label="Commands">
                        {COMMANDS.filter((c) => c.cmd.startsWith(draft.trim().toLowerCase().split(/\s/)[0])).map((c) => (
                          <button
                            key={c.cmd}
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); setDraft(""); void dispatchCta(c.key, c.label); }}
                          >
                            <b>{c.cmd}</b>
                            <span>{c.hint}</span>
                            <i>{c.arch}</i>
                          </button>
                        ))}
                      </div>
                    )}
                    {/* the quick asks: one row above the composer, scrolling
                        sideways, its edges fading where it runs on. They are
                        the composer's presets and stay for every turn. */}
                    {/* the intro's last stage: Atlas thinks, speaks, and then
                        its offers arrive, staggered */}
                    {/* they step aside while the thread itself ends in a live
                        set of suggestions: one set of next moves at a time */}
                    {(boot >= 2 || thread.length > 0) && (
                      <div className={"agent-offers-slot" + (suggesting ? " is-away" : "")} inert={suggesting}>
                        <div className="agent-offers-slot__in">
                          <OfferStrip
                            opts={offers}
                            reveal={thread.length === 0}
                            busy={promptBusy}
                            onPick={(o) => void dispatchCta(o.key, o.label)}
                          />
                        </div>
                      </div>
                    )}
                    {aside && (
                      <div className="ct-aside">
                        <span>Went back. {aside.n} request{aside.n === 1 ? "" : "s"} set aside.</span>
                        <button type="button" onClick={bringBack}>Bring back</button>
                      </div>
                    )}
                    <form
                      className="graph-ci"
                      onSubmit={(e) => { e.preventDefault(); if (promptBusy) stopPrompt(); else void sendPrompt(); }}
                      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
                      onDrop={(e) => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); void attachFile(f); } }}
                    >
                      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void attachFile(f); }} />
                      {attached && <div className="ct-chips"><ImageChip file={attached} onRemove={() => setAttached(null)} /></div>}
                      <button type="button" className="graph-ci__icon" onClick={() => fileRef.current?.click()} title="Add an image" aria-label="Add an image">
                        <IconPlus width={14} height={14} />
                      </button>
                      <textarea
                        ref={composerRef}
                        className="graph-ci__text"
                        rows={1}
                        placeholder={readOnly ? "Ask me to find something, or add an image" : "Describe what you are searching for, or add an image"}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!promptBusy) void sendPrompt(); }
                          if (e.key === "Escape" && promptBusy) stopPrompt();
                        }}
                        onPaste={(e) => { const f = e.clipboardData.files[0]; if (f) { e.preventDefault(); void attachFile(f); } }}
                      />
                        <button className="graph-ci__send" type="submit" disabled={!promptBusy && !draft.trim() && !attached} aria-label={promptBusy ? "Stop" : "Send"} title={promptBusy ? "Stop" : undefined}>
                          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            {promptBusy ? <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" stroke="none" /> : <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />}
                          </svg>
                        </button>
                    </form>
                    </div>
                  </div>
                </div>
                {lightTable && (
                  <aside className={"lighttable" + (ltOpen ? " is-in" : "")} aria-label="Outside finds, temporary">
                    <div className="lt__head">
                      <span className="lt__t">from outside · {lightTable.narrowed || "temporary"}</span>
                      <span className="lt__sub">nothing is written</span>
                    </div>
                    <div className="lt__grid" key={lightTable.at ?? 0}>
                      {lightTable.items.map((c) => (
                        <a
                          key={c.source + c.remoteId}
                          className="lt__cell"
                          href={c.pageUrl ?? undefined}
                          target="_blank"
                          rel="noreferrer noopener"
                          title={c.title + (c.creator ? " — " + c.creator : "") + (c.licence ? " · " + c.licence : "")}
                        >
                          <span className={"lt__tile" + (c.thumbUrl ? "" : " is-dead")}>
                            {/* the chain: the source DIRECT (the viewer's own
                                network is usually welcome where a server's is
                                flagged) -> the Atlas proxy (header-bearing,
                                CDN-cached) -> the title card. One hop each. */}
                            <img
                              src={c.thumbUrl ?? undefined}
                              alt={c.title}
                              loading="lazy"
                              decoding="async"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (!img.dataset.orig) img.dataset.orig = c.thumbUrl!;
                                if (!img.dataset.viaProxy && !img.dataset.orig.startsWith("/api/")) {
                                  img.dataset.viaProxy = "1";
                                  img.src = "/api/sources/thumb?url=" + encodeURIComponent(img.dataset.orig);
                                  return;
                                }
                                img.closest(".lt__tile")?.classList.add("is-dead");
                              }}
                            />
                            <span className="lt__fallback" aria-hidden="true">{c.title}</span>
                            <span className="lt__src">{c.source}{c.keepable ? " · CC0" : ""}</span>
                          </span>
                          <span className="lt__cap">{c.title}</span>
                          {c.channel && <span className="lt__cap lt__in">in {c.channel}</span>}
                        </a>
                      ))}
                    </div>
                    <div className="lt__foot">
                      <span className="lt__note">
                        {lightTable.items.length} candidate{lightTable.items.length === 1 ? "" : "s"} ·{" "}
                        {lightTable.items.filter((c) => c.keepable).length} keepable
                        {(() => {
                          /* the population behind the preview: the sources'
                             own count of what these probes matched */
                          const pop = Object.values(lightTable.totals ?? {}).reduce((a, b) => a + b, 0);
                          return pop > lightTable.items.length
                            ? " · the sources hold ~" + pop.toLocaleString("en-GB") + " matches"
                            : "";
                        })()}
                        {" "}— a candidate opens at its source.
                      </span>
                      {lightTable.more && lightTable.items.length < STRIP_MAX && <button className="lt__more" disabled={ltBusy} onClick={() => void moreFinds()}>{ltBusy ? "Looking" : "Show more"}</button>}
                      <button className="lt__go" onClick={() => setLtOpen(false)}>let go</button>
                    </div>
                  </aside>
                )}
                </div>
              )}
            </div>

            {tip && (
              <div className="graph-tip" style={{ left: tip.x, top: tip.y }}>
                <img src={"/api/img/" + tip.id} alt="" />
                <div className="t">{tip.label}</div>
              </div>
            )}
            {edgeTip && (
              <div className="graph-edgetip" style={{ left: edgeTip.x, top: edgeTip.y }}>
                <div className="t">{edgeTip.title}</div>
                {edgeTip.desc && <div className="d">{edgeTip.desc}</div>}
                <div className="acts">
                  <span><b>click</b> diptych</span>
                  <span><b>right-click</b> disconnect</span>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
      {treeOpen && <SkillTree readOnly={readOnly} overlay onTry={startAsk} onClose={() => setTreeOpen(false)} />}
    </>
  );
}
