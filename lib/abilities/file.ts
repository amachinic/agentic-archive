/*
  File: put things where they belong, and keep them safe.

  Originals are never touched, and nothing is written until it is accepted.
*/
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, LIBRARY_DIR } from "../db";
import { recordEvent } from "../events";
import { hammingHex, histDistance } from "../imaging";
import type { Ability, Act, Block, Work } from "./types";
import { nameCase, groupFor, kin, library, listed, looksOf, many, marksOf, fit, needGroup, recs, rec, step, theImage, upper, type Rec } from "./records";
import { termsFor } from "./think";
import { MUSEUM } from "./research";
import { people, type Person } from "./web";

const FULL = "This is the public copy, so it can look but not write. ";

/* ------------------------------------------------ suggest where it goes */
export const place: Ability = async (ctx) => {
  if (ctx.readOnly) return { steps: ctx.steps, reply: FULL + "The full build has folders to file into." };
  const c = db(), folders = (c.prepare("SELECT id, name FROM collections").all() as { id: number; name: string }[]).map((f) => ({ ...f, ids: (c.prepare("SELECT image_id i FROM image_collections WHERE collection_id = ?").all(f.id) as { i: number }[]).map((r) => r.i) })).filter((f) => f.ids.length >= 2);
  if (!folders.length) return { steps: ctx.steps, reply: "There is no folder with images in it yet, so there is nothing to match against. File a group first." };
  const filed = new Set(folders.flatMap((f) => f.ids)), one = theImage(ctx), wanted = one ? [one] : (ctx.narrowed ? recs(ctx.field) : [...library().all.values()]).filter((r) => !filed.has(r.id)), todo = wanted.slice(0, 80);
  if (!todo.length) return { steps: ctx.steps, reply: "Everything here is already in a folder." };
  const L = await looksOf([...new Set([...todo.map((r) => r.id), ...folders.flatMap((f) => f.ids.slice(0, 24))])]), hist = new Map((c.prepare("SELECT id, histogram h FROM images WHERE histogram IS NOT NULL").all() as { id: number; h: string }[]).map((r) => [r.id, JSON.parse(r.h) as number[]]));
  const match = (r: Rec, f: (typeof folders)[number]) => {
    const own = recs(f.ids.filter((i) => i !== r.id)), marks = marksOf(own, 0.4), best = own.map((o) => {
      const a = L.get(r.id), b = L.get(o.id), h = hist.get(r.id), k = hist.get(o.id), eye = a && b ? 0.5 * Math.max(0, 1 - hammingHex(a.hash, b.hash) / 32) + 0.5 * (h && k ? 1 - histDistance(h, k) : Math.max(0, 1 - Math.abs(a.light - b.light) * 2 - Math.abs(a.colour - b.colour) * 2)) : 0;
      return r.tags.length ? 0.7 * Math.min(1, kin(r, o) * 2) + 0.3 * eye : eye * 0.8;
    }).sort((x, y) => y - x).slice(0, 5);
    return { s: (best.reduce((s, x) => s + x, 0) / Math.max(1, best.length)) * 0.75 + (r.tags.length ? 0.25 * fit(r, marks) : 0), marks: marks.filter((m) => r.has.has(m.term)).slice(0, 3).map((m) => m.term) };
  };
  const rows = todo.map((r) => { const m = folders.map((f) => ({ f, ...match(r, f) })).sort((a, b) => b.s - a.s); return { r, best: m[0], next: m[1] }; });
  const good = rows.filter((x) => x.best.s >= 0.4 && (!x.next || x.best.s - x.next.s > 0.03)), by = new Map<number, typeof good>(); for (const g of good) by.set(g.best.f.id, [...(by.get(g.best.f.id) ?? []), g]);
  step(ctx, "place", many(todo.length, "image") + " against " + many(folders.length, "folder"), good.length ? many(good.length, "match", "matches") : "none close enough", !good.length);
  if (!good.length) return { steps: ctx.steps, reply: (todo.length === 1 ? "This image isn’t" : "None of these " + todo.length + " images is") + " close enough to a folder you have. I’d rather say so than guess." };
  const name = (i: number) => folders.find((f) => f.id === i)!.name;
  return { steps: ctx.steps, ids: good.map((g) => g.r.id), reply: many(good.length, "image") + " of " + todo.length + " " + (good.length === 1 ? "has" : "have") + " a clear home: " + listed([...by].map(([i, g]) => name(i) + " (" + g.length + ")")) + ".",
    piece: { ability: "place", title: "Where they go", lead: "Nothing moves until you accept.", ids: good.map((g) => g.r.id), blocks: [...by].map(([i, g]): Block => ({ is: "works", head: name(i), items: g.map((x): Work => ({ id: x.r.id, label: x.r.title, text: x.best.marks.length ? "Shares " + x.best.marks.join(", ") + "." : "Close to it by eye." })) })),
      acts: [...by].slice(0, 5).map(([i, g]): Act => ({ do: "save", label: "File " + g.length + " in " + name(i), op: "file", data: { name: name(i), ids: g.map((x) => x.r.id) }, done: "Filed in " + name(i) + "." })),
      note: todo.length - good.length ? many(todo.length - good.length, "image") + " had no clear match and " + (todo.length - good.length === 1 ? "is" : "are") + " not listed." : undefined } };
};

/* ------------------------------------------------------ bring in a find */
export const acquire: Ability = async (ctx) => {
  const all = ctx.table.filter((c) => c && c.title), free = all.filter((c) => c.keepable && c.fullUrl), held = all.length - free.length;
  if (!all.length) return { steps: ctx.steps, reply: "There are no outside finds to add yet. Search the museums first, then ask me to add what you like.", need: [{ key: "museums", label: "Search the museums" }] };
  step(ctx, "licence", many(all.length, "find"), free.length + " free to keep", !free.length);
  if (!free.length) return { steps: ctx.steps, reply: "None of these " + all.length + " can be added.\nTheir licences don’t allow a copy, or the source won’t hand over the file. You can still open each one at its source." };
  const show = free.slice(0, 24);
  return { steps: ctx.steps, reply: (ctx.readOnly ? many(free.length, "find") + " of " + all.length + " could be added.\n" + FULL + "Adding them works in the full build." : many(free.length, "find") + " of " + all.length + " can be added, with " + (free.length === 1 ? "its" : "their") + " licence and source.\nPress the ones you want."),
    piece: { ability: "acquire", title: "Free to keep", lead: held ? many(held, "other") + (held === 1 ? " is" : " are") + " left out: no licence to copy." : "Every find here may be copied.", blocks: [{ is: "finds", items: show.map((c) => ({ ...c, why: [c.licence, MUSEUM[c.source]].filter(Boolean).join(", ") })) }],
      acts: ctx.readOnly ? [] : [{ do: "save", label: show.length === 1 ? "Add it" : "Add all " + show.length, op: "acquire", data: { finds: show }, done: "Added." }], note: "Each one keeps its title, its maker, its licence and a link back to the museum’s own page." } };
};

/* ------------------------------------------------- make a contact sheet */
export const sheet: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 120, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "sheet", "Which images go on it? Narrow the canvas first, or start with one of these.");
  /* a sheet shows what is there in the order it is in, not a choice from it */
  const ids = (ctx.args.ids ?? (ctx.args.topic ? g.recs.map((r) => r.id) : ctx.field)).filter((i) => library().all.has(i)).slice(0, 120), title = ctx.args.title ?? (ctx.args.topic ? upper(ctx.args.topic) : "Contact sheet"), pages = Math.ceil(ids.length / 20);
  step(ctx, "sheet", many(ids.length, "image"), many(pages, "page"));
  return { steps: ctx.steps, reply: "A PDF of " + many(ids.length, "image") + " on " + many(pages, "page") + ", numbered in this order.", piece: { ability: "sheet", title, lead: many(ids.length, "image") + ", " + many(pages, "A4 page") + ".", ids, blocks: [{ is: "works", items: ids.slice(0, 12).map((id) => ({ id, label: rec(id)!.title })) }],
    acts: [{ do: "sheet", label: "Open the PDF" }, { do: "page", label: "Open as a page" }], note: ids.length === 120 && g.total > 120 ? "A sheet holds 120 images at most; the first 120 are on it." : undefined } };
};

/* -------------------------------------------------------- publish a page */
export const publish: Ability = async (ctx) => {
  const g = await groupFor(ctx, { most: 60, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "publish", "Which images go on the page? Narrow the canvas first, or start with one of these.");
  const title = ctx.args.title ?? (ctx.args.topic ? upper(ctx.args.topic) : "Selected images"), rs = g.recs, r = await clearance(rs), stop = r.filter((x) => x.state === "no").length, ask = r.filter((x) => x.state === "ask").length;
  step(ctx, "rights", many(rs.length, "image"), stop + ask ? stop + " may not be shown, " + ask + " to ask about" : "nothing stands in the way", !!stop); step(ctx, "publish", title, "ready");
  const ok = rs.filter((x) => r.find((y) => y.id === x.id)?.state !== "no");
  return { steps: ctx.steps, ids: ok.map((x) => x.id), reply: "A page of " + many(ok.length, "image") + ".\n" + (ctx.readOnly ? "Anyone with the link can open it." : "The link opens on this computer. Download the page to send it or put it online."),
    piece: { ability: "publish", title, lead: ctx.args.text ?? "", ids: ok.map((x) => x.id), blocks: [{ is: "works", items: ok.map((x) => ({ id: x.id, label: x.title, text: [x.artist.map(nameCase).join(", "), x.period !== "undated" ? x.period : ""].filter(Boolean).join(", ") })) }],
      acts: [{ do: "page", label: "Open the page" }, { do: "sheet", label: "Contact sheet" }], note: (stop ? many(stop, "image") + " left off: marked not to be shown. " : "") + (ask ? many(ask, "image") + (ask === 1 ? " is" : " are") + " probably still in copyright; ask before you put the page somewhere public." : "") || undefined } };
};

/* ------------------------------------------------ check files are intact */
export const fixity: Ability = async (ctx) => {
  if (ctx.readOnly) return { steps: ctx.steps, reply: FULL + "It holds small copies, not the original files, so there is nothing here to check. The full build checks every file." };
  const rows = db().prepare("SELECT id, rel_path, sha256, created_at FROM images ORDER BY id").all() as { id: number; rel_path: string; sha256: string | null; created_at: number }[], t0 = Date.now(), bad: { id: number; why: string }[] = []; let ok = 0, size = 0, seen = 0;
  for (const r of rows) {
    if (Date.now() - t0 > 90_000) break;
    seen++;
    const at = path.join(LIBRARY_DIR, r.rel_path);
    if (!fs.existsSync(at)) { bad.push({ id: r.id, why: "The file is missing" }); recordEvent("registrar", "fixity-missing", { rel_path: r.rel_path }, r.id); continue; }
    const h = crypto.createHash("sha256"); await new Promise<void>((done, fail) => fs.createReadStream(at).on("data", (d) => { h.update(d); size += d.length; }).on("end", () => done()).on("error", fail)).catch(() => {});
    const now = h.digest("hex");
    if (r.sha256 && now !== r.sha256) { bad.push({ id: r.id, why: "The file has changed since it was added on " + new Date(r.created_at).toLocaleDateString("en-GB") }); recordEvent("registrar", "fixity-drift", { rel_path: r.rel_path, expected: r.sha256, actual: now }, r.id); } else if (r.sha256) ok++;
  }
  recordEvent("registrar", "fixity-verify", { checked: seen, ok, drift: bad.filter((b) => /changed/.test(b.why)).length, missing: bad.filter((b) => /missing/.test(b.why)).length, seconds: Math.round((Date.now() - t0) / 1000) });
  step(ctx, "fixity", many(seen, "file") + ", " + Math.round(size / 1e6).toLocaleString("en-GB") + " MB", bad.length ? many(bad.length, "problem") : "all intact", !!bad.length);
  return { steps: ctx.steps, ...(bad.length ? { ids: bad.map((b) => b.id) } : {}), reply: bad.length ? listed([[bad.filter((b) => /missing/.test(b.why)).length, " missing"], [bad.filter((b) => /changed/.test(b.why)).length, " changed since they were added"]].filter(([n]) => n).map(([n, w]) => Number(n).toLocaleString("en-GB") + (n === 1 ? String(w).replace("they were", "it was") : w))).replace(/^/, "Of " + many(seen, "file") + ", ") + ".\n" + (ok ? many(ok, "file") + (ok === 1 ? " is" : " are") + " exactly as added." : "") : "All " + many(ok, "file") + " are exactly as they were when they were added." + (seen < rows.length ? "\nI stopped after a minute and a half, with " + (rows.length - seen) + " left." : ""),
    piece: { ability: "fixity", title: bad.length ? "Files to look at" : "Every file is intact", lead: many(seen, "file") + " read in " + Math.max(1, Math.round((Date.now() - t0) / 1000)) + " seconds.", blocks: bad.length ? [{ is: "works", items: bad.slice(0, 40).map((b) => ({ id: b.id, label: rec(b.id)?.title, text: b.why + "." })) }] : [], acts: [], note: "Each file is read whole and compared with the number taken when it was added. The check is in the ledger. Nothing is repaired by itself." } };
};

/* ---------------------------------------------------- track permissions */
export type Clear = { id: number; state: "open" | "allowed" | "ask" | "no" | "unknown"; why: string };
type Right = { image_id: number; status: Clear["state"]; licence: string | null; holder: string | null; place: string | null; until: string | null };
/** what the records say may be shown; where they are silent, what the maker's dates suggest */
export async function clearance(rs: Rec[], where?: string): Promise<Clear[]> {
  let kept = new Map<number, Right>(); try { kept = new Map((db().prepare("SELECT image_id, status, licence, holder, place, until FROM rights").all() as Right[]).map((r) => [r.image_id, r])); } catch { /* the public copy keeps none */ }
  const book = await people([...new Set(rs.flatMap((r) => r.artist))], 1, 0).catch(() => new Map<string, Person | null>()), now = new Date(), today = now.toISOString().slice(0, 10), Y = now.getFullYear();
  return rs.map((r): Clear => {
    const k = kept.get(r.id);
    if (k) {
      if (k.until && k.until < today) return { id: r.id, state: "no", why: "Permission ended on " + k.until };
      if (k.place && where && !where.toLowerCase().includes(k.place.toLowerCase())) return { id: r.id, state: "no", why: "Allowed only for " + k.place };
      return { id: r.id, state: k.status, why: [k.licence, k.holder && "held by " + k.holder, k.place && "for " + k.place, k.until && "until " + k.until].filter(Boolean).join(", ") || (k.status === "no" ? "Marked not to be shown" : "Recorded as cleared") };
    }
    const ps = r.artist.map((a) => book.get(a)).filter((p): p is Person => p?.sure === "sure" && !p.group);
    if (!r.artist.length) return { id: r.id, state: "unknown", why: "No maker named" };
    if (ps.length < r.artist.length) return { id: r.id, state: "unknown", why: "The maker’s dates aren’t known" };
    const late = ps.find((p) => !p.died || Y - p.died <= 70);
    if (late) return { id: r.id, state: "ask", why: late.died ? late.label + " died in " + late.died + ", under 70 years ago" : late.label + " has no recorded date of death" };
    return { id: r.id, state: "open", why: listed(ps.map((p) => p.label + " died in " + p.died)) + ", over 70 years ago" };
  });
}
const WHEN = /(\d{4})(?:-(\d\d)(?:-(\d\d))?)?/;
export const rights: Ability = async (ctx) => {
  const one = !ctx.args.topic && !ctx.args.ids ? (ctx.open ? rec(ctx.open) : null) : null, g = one ? { recs: [one], from: "the open image", total: 1 } : await groupFor(ctx, { most: 1200, least: 1, whole: true, terms: termsFor });
  if (!g) return needGroup(ctx, "rights", "Which images?");
  const all = await clearance(g.recs, ctx.args.where), of = (s: Clear["state"]) => all.filter((c) => c.state === s), d = ctx.args.until?.match(WHEN), until = d ? d[1] + "-" + (d[2] ?? "12") + "-" + (d[3] ?? "31") : null;
  const HEAD: [Clear["state"], string][] = [["no", "May not be shown"], ["allowed", "Cleared"], ["open", "Probably free to show"], ["ask", "Ask first"], ["unknown", "Can’t tell"]], ids = g.recs.map((r) => r.id);
  step(ctx, "rights", many(all.length, "image"), HEAD.filter(([s]) => of(s).length).map(([s, h]) => of(s).length + " " + h.toLowerCase()).join(", "));
  const mark = (status: string, label: string, done: string): Act => ({ do: "save", label, op: "rights", data: { ids, status, until, place: ctx.args.where ?? null }, done });
  return { steps: ctx.steps, reply: HEAD.filter(([s]) => of(s).length).map(([s, h]) => h + ": " + of(s).length).join(". ") + "." + (until ? "\nTo record “until " + until + "”, press Cleared to show." : ""),
    piece: { ability: "rights", title: "What may be shown", lead: "For " + many(all.length, "image") + (ctx.args.where ? ", " + ctx.args.where : "") + ".", ids, blocks: HEAD.filter(([s]) => of(s).length).map(([s, h]): Block => ({ is: "works", head: h + " (" + of(s).length + ")", items: of(s).slice(0, 12).map((c) => ({ id: c.id, label: rec(c.id)!.title, text: c.why + "." })) })),
      acts: all.length <= 300 ? [mark("allowed", "Cleared to show" + (until ? " until " + until : ""), "Recorded for " + many(ids.length, "image") + "."), mark("no", "Not to be shown", "Marked. They will be left off any page."), ...(of("open").length ? [{ do: "show" as const, label: "Show the free ones", ids: of("open").map((c) => c.id) }] : [])] : [],
      note: "Where nothing is recorded, this goes by how long ago the maker died: 70 years is the rule in much of the world, not all of it. A photograph of a work can have its own rights. This is a guide, not legal advice." } };
};
