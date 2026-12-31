/*
  What the archive already knows about its images, and what can be measured
  on the pictures themselves. No model is used here.
*/
import fsp from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db, LIBRARY_DIR } from "../db";
import { IS_PUBLIC_ARCHIVE } from "../runtime";
import { canonical } from "../taxonomy";
import { pHash } from "../imaging";
import { fold } from "../tasks";
import type { Ctx, Result } from "./types";

export type Rec = {
  id: number; title: string; tags: { kind: string; name: string }[]; has: Set<string>;
  artist: string[]; work: string | null; period: string | null;
  w: number; h: number; hex: string; desc: string | null; text: string | null; phash: string | null;
};

let kept: { at: number; all: Map<number, Rec>; df: Map<string, number>; kind: Map<string, string> } | null = null;
/** every record, with how often each keyterm is used */
export function library() {
  if (kept && (IS_PUBLIC_ARCHIVE || Date.now() - kept.at < 1500)) return kept;
  const c = db(), all = new Map<number, Rec>(), df = new Map<string, number>(), kind = new Map<string, string>();
  for (const r of c.prepare("SELECT id, ai_title, filename, ai_description, ocr_text, width, height, dominant_hex, phash FROM images ORDER BY id").all() as
    { id: number; ai_title: string | null; filename: string; ai_description: string | null; ocr_text: string | null; width: number | null; height: number | null; dominant_hex: string | null; phash: string | null }[])
    all.set(r.id, { id: r.id, title: r.ai_title || r.filename.replace(/\.\w+$/, ""), tags: [], has: new Set(), artist: [], work: null, period: null,
      w: r.width ?? 1, h: r.height ?? 1, hex: r.dominant_hex ?? "#808080", desc: r.ai_description, text: r.ocr_text, phash: r.phash });
  for (const t of c.prepare("SELECT it.image_id i, t.kind k, t.name n FROM image_tags it JOIN tags t ON t.id = it.tag_id").all() as { i: number; k: string; n: string }[]) {
    const r = all.get(t.i); if (!r) continue;
    r.tags.push({ kind: t.k, name: t.n }); r.has.add(t.n);
    df.set(t.n, (df.get(t.n) ?? 0) + 1); kind.set(t.n, t.k);
    if (t.k === "artist") r.artist.push(t.n);
    if (t.k === "work") r.work = t.n;
    if (t.k === "period") r.period = t.n;
  }
  return (kept = { at: Date.now(), all, df, kind });
}
export const forget = () => { kept = null; };
export const recs = (ids: number[]) => { const { all } = library(); return ids.map((i) => all.get(i)).filter((r): r is Rec => !!r); };
export const rec = (id: number) => library().all.get(id) ?? null;

export const nameCase = (s: string) => s.replace(/(^|[\s\-.’'(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  .replace(/\b(Von|Van|Der|De|Des|Da|Di|Du|Of|And|The|Und|To|A|Is)\b/g, (w, _x, at) => (at ? w.toLowerCase() : w));
/** "3 images", "1 image" */
export const many = (n: number, one: string, more = one + "s") => n.toLocaleString("en-GB") + " " + (n === 1 ? one : more);
export const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs.at(-1));
export const upper = (s: string) => s.replace(/^./u, (c) => c.toUpperCase());

/* how much a shared keyterm says: a rare one a lot, a common one little */
export const idf = (t: string) => { const { all, df } = library(); return Math.log(all.size / (df.get(t) ?? 1)); };
const QUIET = new Set(["format", "carrier"]);
/** how much two records share, 0 to 1 */
export function kin(a: Rec, b: Rec): number {
  let both = 0, any = 0;
  for (const t of a.tags) if (!QUIET.has(t.kind)) { const v = idf(t.name); any += v; if (b.has.has(t.name)) both += v; }
  for (const t of b.tags) if (!QUIET.has(t.kind) && !a.has.has(t.name)) any += idf(t.name);
  return any ? both / any : 0;
}
export const shared = (a: Rec, b: Rec) => a.tags.filter((t) => !QUIET.has(t.kind) && b.has.has(t.name)).sort((x, y) => idf(y.name) - idf(x.name));

export type Mark = { term: string; kind: string; n: number; lift: number };
/** the keyterms a group holds far more of than the archive does */
export function marksOf(group: Rec[], least = 0.4): Mark[] {
  const { all, df, kind } = library(), n = new Map<string, number>();
  for (const r of group) for (const t of r.has) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= Math.max(2, group.length * least))
    .map(([term, c]) => ({ term, kind: kind.get(term)!, n: c, lift: (c / group.length) / (df.get(term)! / all.size) }))
    .filter((m) => m.lift > 1.3 && !QUIET.has(m.kind))
    .sort((a, b) => b.lift ** 0.5 * b.n - a.lift ** 0.5 * a.n);
}
/** how well one record fits a group, 0 to 1 */
export function fit(r: Rec, marks: Mark[]): number {
  const all = marks.reduce((s, m) => s + Math.log2(m.lift), 0);
  return all ? marks.reduce((s, m) => s + (r.has.has(m.term) ? Math.log2(m.lift) : 0), 0) / all : 1;
}

/* ---- finding images by a subject said in words ---- */
const DULL = new Set("a an and the of in on at to for with from by about into over under is are was be some any images image pictures picture works work show make write me my our this that these those it its as or".split(" "));
export const wordsOf = (s: string) => fold(s).split(/[^\p{L}\p{N}.'-]+/u).filter((w) => w.length > 1 && !DULL.has(w));
/** the keyterms a phrase names outright */
/* everyday words so broad that the rest of the phrase decides: "people" files
   under crowd, and "people alone" is the opposite of one */
const BROAD = new Set(["people", "men", "man", "person", "model"]);
export function termsIn(phrase: string): string[] {
  const { df } = library(), out = new Set<string>(), f = " " + fold(phrase).replace(/[^\p{L}\p{N}.'-]+/gu, " ") + " ";
  for (const t of df.keys()) if (t.length > 2 && f.includes(" " + fold(t) + " ")) out.add(t);
  const said = wordsOf(phrase);
  for (const w of [...said, fold(phrase)]) { if (said.length > 1 && BROAD.has(w)) continue; const c = canonical(w); if (c && df.has(c.name)) out.add(c.name); }
  if (out.size && said.length > 1 && said.some((w) => BROAD.has(w)) && df.has("figure")) out.add("figure");
  /* "still life" is said, so "life" alone is not */
  return [...out].filter((t) => ![...out].some((o) => o !== t && (" " + o + " ").includes(" " + t + " ")));
}
/** "architecture without people": what it is about, and what must not be in it */
const NOT: [RegExp, string[]][] = [[/people|figures?|person|humans?|anyone|faces?/, ["figure", "portrait", "crowd", "body", "face", "hand"]], [/colou?r/, ["colorful"]], [/words|text|type|letters/, ["text", "typography", "poster text", "handwriting"]]];
export function apartFrom(phrase: string): { about: string; not: string[] } {
  const m = phrase.match(/^(.*?)\b(?:without|with no|but no|but not|not|no|except)\b(.+)$/i);
  if (!m || !m[1].trim()) return { about: phrase, not: [] };
  const not = [...new Set([...termsIn(m[2]), ...NOT.filter(([r]) => r.test(m[2].toLowerCase())).flatMap(([, t]) => t)])];
  return not.length ? { about: m[1].trim(), not } : { about: phrase, not: [] };
}
/** records ranked by how much they answer the words and keyterms */
export function find(phrase: string, terms: string[], among?: Rec[]): Rec[] {
  const ws = wordsOf(phrase).filter((w) => w.length > 2), pool = among ?? [...library().all.values()];
  return pool.map((r) => {
    const t = fold(r.title + " " + (r.desc ?? "")), hit = terms.filter((x) => r.has.has(x));
    /* a mood that is one of two on an image says more about it than one of seven */
    const s = hit.reduce((a, x) => { const k = library().kind.get(x); return a + 1 + idf(x) / 3 + 1 / Math.max(1, r.tags.filter((y) => y.kind === k).length); }, 0) + ws.filter((w) => t.includes(w)).length * 1.6;
    return { r, s, all: terms.length > 1 && hit.length === terms.length };
  }).filter((x) => x.s > 0).sort((a, b) => Number(b.all) - Number(a.all) || b.s - a.s || ((a.r.id * 7919) % 997) - ((b.r.id * 7919) % 997)).map((x) => x.r);
}
/** a few that stand for many: they fit the group, and differ from each other */
export function choose(group: Rec[], n: number, weight: (r: Rec, i: number) => number = () => 1): Rec[] {
  if (group.length <= n) return group;
  const marks = marksOf(group, 0.25), left = group.map((r, i) => ({ r, w: fit(r, marks) + weight(r, i) })), out: Rec[] = [];
  while (out.length < n && left.length) {
    let bi = 0, best = -9;
    left.forEach((x, i) => { const near = out.reduce((m, o) => Math.max(m, kin(o, x.r)), 0), v = x.w - near * 1.4; if (v > best) { best = v; bi = i; } });
    out.push(left.splice(bi, 1)[0].r);
  }
  return out;
}

/* ---- the pictures ---- */
const BLOB = () => process.env.ATLAS_BLOB_BASE_URL?.trim().replace(/\/+$/, "");
/** the address of an image on the public copy */
export const address = (id: number) => (IS_PUBLIC_ARCHIVE && BLOB() ? BLOB() + "/archive/images/" + id + ".webp" : null);
export async function bytes(id: number): Promise<Buffer> {
  const url = address(id);
  if (url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!r.ok) throw new Error("image " + id + " could not be read");
    return Buffer.from(await r.arrayBuffer());
  }
  const row = db().prepare("SELECT rel_path FROM images WHERE id = ?").get(id) as { rel_path: string } | undefined;
  if (!row) throw new Error("image " + id + " is not in the archive");
  return fsp.readFile(path.join(LIBRARY_DIR, row.rel_path));
}
export async function pool<T, R>(items: T[], n: number, run: (x: T, i: number) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await run(items[i], i).catch(() => null); } }));
  return out;
}

export type Look = {
  /** 0 black to 1 white, and how far apart its darks and lights are */
  light: number; contrast: number;
  /** 0 grey to 1 vivid, and the colour there is most of */
  colour: number; hue: number;
  /** where the eye has most to look at, 0 to 1 across and down */
  x: number; y: number;
  /** how much of it is plain, and how alike its two halves are */
  empty: number; even: number;
  hash: string;
};
const S = 64;
export async function lookAt(buf: Buffer): Promise<Look> {
  const px = await sharp(buf, { limitInputPixels: 120_000_000, failOn: "none" }).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").resize(S, S, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const L = new Float32Array(S * S); let c = 0, hx = 0, hy = 0;
  for (let i = 0; i < S * S; i++) {
    const r = px[i * 3] / 255, g = px[i * 3 + 1] / 255, b = px[i * 3 + 2] / 255, max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    L[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b; c += d;
    if (d > 0.06) { let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= Math.PI / 3; hx += Math.cos(h) * d; hy += Math.sin(h) * d; }
  }
  const sorted = Float32Array.from(L).sort(), at = (q: number) => sorted[Math.floor(q * (S * S - 1))];
  let e = 0, ex = 0, ey = 0, mirror = 0;
  for (let y = 0; y < S - 1; y++) for (let x = 0; x < S - 1; x++) {
    const i = y * S + x, d = Math.abs(L[i] - L[i + 1]) + Math.abs(L[i] - L[i + S]);
    e += d; ex += d * x; ey += d * y; mirror += Math.abs(L[i] - L[y * S + S - 1 - x]);
  }
  let plain = 0;
  for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) {
    let lo = 1, hi = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = L[(by * 8 + y) * S + bx * 8 + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 0.09) plain++;
  }
  return { light: L.reduce((a, b) => a + b, 0) / (S * S), contrast: at(0.95) - at(0.05), colour: c / (S * S), hue: ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360,
    x: e ? ex / e / S : 0.5, y: e ? ey / e / S : 0.5, empty: plain / 64, even: 1 - mirror / (S * S), hash: await pHash(buf) };
}
const looks = new Map<number, Look>();
/** measured looks for these images; one that can't be read is left out */
export async function looksOf(ids: number[]): Promise<Map<number, Look>> {
  await pool(ids.filter((i) => !looks.has(i)), 12, async (id) => { looks.set(id, await lookAt(await bytes(id))); });
  return new Map(ids.filter((i) => looks.has(i)).map((i) => [i, looks.get(i)!]));
}
export const hueName = (l: Look) => (l.colour < 0.07 ? "grey" : l.hue < 16 || l.hue >= 345 ? "red" : l.hue < 45 ? "orange and brown" : l.hue < 70 ? "yellow" : l.hue < 160 ? "green" : l.hue < 195 ? "teal" : l.hue < 255 ? "blue" : l.hue < 290 ? "purple" : "pink");

/* ---- what an ability works on ---- */
export const step = (ctx: Ctx, ability: string, detail: string, result: string, miss = false) => { ctx.steps.push({ ability, detail, result, miss }); };

export type Group = { recs: Rec[]; from: string; total: number };
/**
  The images to work on: the ones named, then the subject asked for, then what
  the canvas has been narrowed to. Null when nothing narrows it, because "the
  whole archive" is no group: the caller asks for one instead.
*/
export async function groupFor(ctx: Ctx, o: { most: number; least?: number; whole?: boolean; terms?: (topic: string) => Promise<string[]> }): Promise<Group | null> {
  const a = ctx.args, least = o.least ?? 2;
  const pick = (all: Rec[], from: string): Group | null => (all.length < least ? null : { recs: choose(all, o.most, (_, i) => 0.4 * (1 - i / all.length)), from, total: all.length });
  if (a.ids?.length) return pick(recs(a.ids), "the images named");
  if (a.topic?.trim()) {
    const { about, not } = apartFrom(a.topic), rid = (rs: Rec[]) => rs.filter((r) => !not.some((t) => r.has.has(t)));
    let terms = termsIn(about);
    if (!terms.length && o.terms) terms = await o.terms(about);
    /* a subject named is looked for everywhere, whatever is showing */
    const got = rid(find(about, terms));
    const g = pick(got.slice(0, Math.max(o.most * 3, 40)), "“" + a.topic.trim() + "”");
    if (g) { step(ctx, "search", "“" + a.topic.trim() + "”", many(got.length, "image")); return g; }
  }
  if (ctx.narrowed || o.whole) return pick(recs(ctx.field.length ? ctx.field : [...library().all.keys()]), ctx.narrowed ? "what is showing" : "the whole archive");
  return null;
}
/** the answer when there is no group: a few real ones to start from */
export function needGroup(ctx: Ctx, ability: string, what: string): Result {
  const { all, df, kind } = library();
  const starts = [...df].filter(([t, n]) => n >= 8 && n <= all.size * 0.12 && ["mood", "subject", "style"].includes(kind.get(t)!)).sort((a, b) => b[1] - a[1]).slice(0, 40)
    .filter((_, i) => i % 9 === 0).slice(0, 4);
  const about = ctx.args.topic?.trim();
  return { steps: ctx.steps, reply: (about ? "I found too few images for “" + about + "”. " : "") + what,
    need: starts.map(([t, n]) => ({ key: "ability:" + ability + ":" + t, label: upper(t), sub: many(n, "image") })) };
}
/** the one image in hand, or null */
export function theImage(ctx: Ctx): Rec | null {
  const id = ctx.args.image ?? ctx.args.ids?.[0] ?? ctx.open ?? (ctx.narrowed && ctx.field.length === 1 ? ctx.field[0] : null);
  return id ? rec(id) : null;
}
export const needImage = (ctx: Ctx, what: string): Result => ({ steps: ctx.steps, reply: what, need: [] });

/** a record as one line for a model */
export const line = (r: Rec) => "#" + r.id + " \"" + r.title + "\" | " + r.tags.map((t) => t.kind + ":" + t.name).join(", ") + (r.desc ? " | " + r.desc.slice(0, 160) : "");
