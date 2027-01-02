/*
  Research: look beyond the archive, and check what is true.

  Every statement here has a source beside it. Where two sources are asked
  for, both are named; where the trail stops, that is said.
*/
import sharp from "sharp";
import { hammingHex } from "../imaging";
import { fold } from "../tasks";
import { AIC_UA, isBy, searchConnected, type Candidate } from "../sources";
import type { Ability, Block, Ctx, Result, Tie } from "./types";
import { groupFor, library, line, listed, lookAt, many, nameCase, needGroup, needImage, pool, rec, step, theImage, upper, bytes, type Look, type Rec } from "./records";
import { canThink, checked, hollow, strangers, STYLE, termsFor, think, without, words, type Pic } from "./think";
import { MOVES } from "./curate";
import { alike, article, iconclass, influences, person, people, Silent, trails, wikidata, wikipedia, years, type Icon, type Person } from "./web";

export const MUSEUM: Record<string, string> = { met: "The Met", artic: "Art Institute of Chicago", cleveland: "Cleveland Museum of Art", rijks: "Rijksmuseum", europeana: "Europeana", arena: "Are.na", pinterest: "Pinterest" };
export const decade = (p: string | null) => (p === "pre-1900" ? { from: -9999, to: 1899 } : p && /^\d{4}s$/.test(p) ? { from: Number(p.slice(0, 4)), to: Number(p.slice(0, 4)) + 9 } : null);
/** the person an answer is about: named, or the open image's artist, or the one artist showing */
export function whom(ctx: Ctx): string | null {
  const said = (ctx.args.name ?? ctx.args.topic)?.trim();
  if (said) { const all = [...library().kind].filter(([, k]) => k === "artist").map(([n]) => n), f = fold(said); return all.find((n) => fold(n) === f) ?? all.find((n) => f.length > 4 && fold(n).split(" ").at(-1) === f) ?? said; }
  const r = theImage(ctx); if (r?.artist[0]) return r.artist[0];
  if (!ctx.narrowed) return null;
  const n = new Map<string, number>(); for (const id of ctx.field) for (const a of rec(id)?.artist ?? []) n.set(a, (n.get(a) ?? 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1]); return top[0] && (top.length === 1 || top[0][1] >= ctx.field.length / 2) ? top[0][0] : null;
}
const askWhom = (ctx: Ctx, ability: string, reply: string): Result => {
  const n = [...library().df].filter(([t]) => library().kind.get(t) === "artist").sort((a, b) => b[1] - a[1]);
  return { steps: ctx.steps, reply, need: n.slice(0, 5).map(([t, c]) => ({ key: "ability:" + ability + ":" + t, label: nameCase(t), sub: many(c, "image") })) };
};
const silentSay = (e: unknown) => (e instanceof Silent ? upper(e.message) + ". Try again in a minute." : null);
const outside = (ctx: Ctx, q: string, o: { limit?: number; from?: number; to?: number } = {}) =>
  ctx.sources.length ? searchConnected(q, { limit: o.limit ?? 10, allow: ctx.sources, years: o.from || o.to ? { from: o.from, to: o.to } : null }).then((r) => r.results).catch((): Candidate[] => []) : Promise.resolve([] as Candidate[]);

/** a find’s picture, measured; null when its host won’t hand it over */
/* the Art Institute answers 403 to a picture request without its own header */
const ASKING = { Accept: "image/*", "User-Agent": "ImageArchiveClient/1.0 (research tool)", "AIC-User-Agent": AIC_UA };
async function lookFind(c: Candidate): Promise<Look | null> {
  const inline = c.preview?.match(/^data:image\/\w+;base64,(.+)$/)?.[1], url = c.thumbUrl?.startsWith("/api/sources/thumb?url=") ? decodeURIComponent(c.thumbUrl.split("url=")[1]) : c.thumbUrl;
  if (url?.startsWith("https://")) {
    const r = await fetch(url, { headers: ASKING, signal: AbortSignal.timeout(7000) }).catch(() => null);
    if (r?.ok) return lookAt(Buffer.from(await r.arrayBuffer())).catch(() => null);
  }
  return inline ? lookAt(Buffer.from(inline, "base64")).catch(() => null) : null;
}
/** a find's picture as a small copy a model can be shown; museums refuse a model's own fetch */
export async function showFind(c: Candidate): Promise<string | null> {
  const url = c.thumbUrl?.startsWith("/api/sources/thumb?url=") ? decodeURIComponent(c.thumbUrl.split("url=")[1]) : c.thumbUrl; if (!url?.startsWith("https://")) return c.preview ?? null;
  const r = await fetch(url, { headers: ASKING, signal: AbortSignal.timeout(6000) }).catch(() => null); if (!r?.ok) return null;
  return sharp(Buffer.from(await r.arrayBuffer()), { failOn: "none", limitInputPixels: 80_000_000 }).resize(300, 300, { fit: "inside" }).flatten({ background: "#fff" }).jpeg({ quality: 74 }).toBuffer().then((b) => "data:image/jpeg;base64," + b.toString("base64")).catch(() => null);
}
/** 0 the same picture, 1 nothing alike */
const differ = (a: Look, b: Look) => 0.62 * (hammingHex(a.hash, b.hash) / 40) + 0.16 * Math.abs(a.light - b.light) * 2 + 0.12 * Math.abs(a.colour - b.colour) * 3 + 0.1 * Math.abs(a.contrast - b.contrast);
export type Match = { c: Candidate; bits: number; far: number };
export async function matchOutside(ctx: Ctx, mine: Look, queries: string[], limit = 10): Promise<{ hits: Match[]; looked: number; found: Candidate[] }> {
  const seen = new Set<string>(), found: Candidate[] = [];
  for (const r of await Promise.all(queries.slice(0, 5).map((x) => outside(ctx, x, { limit })))) for (const c of r) { const k = c.source + c.remoteId; if (!seen.has(k) && c.thumbUrl) { seen.add(k); found.push(c); } }
  const L = await pool(found.slice(0, 80), 14, lookFind);
  const hits = found.slice(0, 80).flatMap((c, i) => (L[i] ? [{ c, bits: hammingHex(mine.hash, L[i]!.hash), far: differ(mine, L[i]!) }] : [])).sort((a, b) => a.far - b.far);
  return { hits, looked: hits.length, found };
}
/* measured on this archive: two different pictures are about 32 of 64 bits
   apart, and fewer than one pair in a thousand comes under 12 by chance */
const SAME = 10;
const strip = ({ preview: _p, ...c }: Candidate) => c as Candidate;

/* ------------------------------------------------- search from an image */
export const fromimage: Ability = async (ctx) => {
  const r = ctx.picture ? null : theImage(ctx);
  if (!r && !ctx.picture) return needImage(ctx, "Which picture? Open one from the canvas, or add one with the plus button and ask where it comes from.");
  if (!ctx.sources.length) return { steps: ctx.steps, reply: "No outside source is connected, so there is nowhere to look." };
  const pic: Pic = r ? { id: r.id, label: "The picture" } : { url: ctx.picture, label: "The picture" }, mine = await lookAt(r ? await bytes(r.id) : Buffer.from(ctx.picture!.split(",")[1], "base64"));
  type Seen = { what: string; words: string; searches: string[]; maker: string | null };
  const s = await think<Seen>("Someone wants to know where this picture comes from." + (r ? " Its record says: " + line(r) : "")
    + "\n\nLook closely. Read any words in it. Then write four searches for museum catalogues that would find this exact work: two to four plain words each, the most exact first. If you recognise the work, use its title and its maker’s surname. If you don’t, describe it as a cataloguer would (\"woman seated window\", \"ship storm woodcut\").\n\nAnswer {\"what\":\"what it is, at most 14 words\",\"words\":\"the words printed in it, or empty\",\"searches\":[\"\"],\"maker\":\"the maker only if you are certain, otherwise null\"}", { pics: [pic], max: 400, fine: true });
  const queries = [...new Set([...(s.searches ?? []).map((x) => String(x).slice(0, 60)), ...(r?.artist[0] ? [r.artist[0]] : [])])].filter(Boolean).slice(0, 5);
  step(ctx, "readone", r ? "“" + r.title + "”" : "your picture", s.what);
  const { hits, looked, found } = await matchOutside(ctx, mine, queries, 12);
  const same = hits.filter((h) => h.bits <= SAME), near = hits.filter((h) => h.bits > SAME).slice(0, 8), from = [...new Set(found.map((c) => MUSEUM[c.source]))];
  step(ctx, "museums", queries.slice(0, 3).join(", "), many(found.length, "find") + ", " + looked + " compared"); step(ctx, "fromimage", "by fingerprint", same.length ? many(same.length, "match", "matches") : "no match", !same.length);
  const say = (h: Match) => ({ ...strip(h.c), why: h.bits <= SAME ? "The same picture: " + (64 - h.bits) + " of 64 points agree" : (64 - h.bits) + " of 64 points agree" });
  if (!found.length) return { steps: ctx.steps, reply: "I looked for " + queries.slice(0, 3).map((x) => "“" + x + "”").join(", ") + " and the museums hold nothing like it." };
  return { steps: ctx.steps, finds: { query: queries[0], items: [...same, ...near].map((h) => strip(h.c)) },
    reply: same.length ? "Found it: “" + same[0].c.title + "”" + (same[0].c.creator ? " by " + same[0].c.creator : "") + ", " + MUSEUM[same[0].c.source] + "." : "I didn’t find this exact picture.\nI compared " + looked + " from " + listed(from) + ". The closest are beside the canvas.",
    piece: { ability: "fromimage", title: same.length ? same[0].c.title : "Not found yet", lead: same.length ? "The fingerprints match, so this is the same picture." : "None of the " + looked + " pictures I compared is this one.",
      blocks: [...(same.length ? [{ is: "finds" as const, head: "The same picture", items: same.slice(0, 4).map(say) }] : []), ...(near.length ? [{ is: "finds" as const, head: "Closest", items: near.slice(0, 6).map(say) }] : []),
        { is: "points", head: "What I looked for", items: [{ text: s.what, sub: s.words ? "Words in it: “" + s.words.slice(0, 120) + "”" : undefined }, { text: queries.map((x) => "“" + x + "”").join(", ") }] }],
      acts: r ? [{ do: "run", label: "Check who made it", ability: "maker", args: { image: r.id } }, { do: "run", label: "Read the symbols", ability: "symbols", args: { image: r.id } }] : [],
      note: "A match means the picture’s structure agrees, not just its subject. A crop or another print of the same work can be missed." } };
};

/* ---------------------------------------------------- check who made it */
export type MakerCheck = { p: Person | null; works: Candidate[]; fits: boolean | null; fit: string; sources: { text: string; url?: string }[]; same: Match | null; silent: string | null };
export async function checkMaker(ctx: Ctx, name: string, r: Rec | null): Promise<MakerCheck> {
  let silent: string | null = null;
  const [p, byName, byWork] = await Promise.all([person(name).catch((e) => { silent = silentSay(e) ?? "The name records didn’t answer."; return null; }), outside(ctx, name, { limit: 10 }), r ? outside(ctx, name.split(" ").at(-1) + " " + r.title.replace(/["“”:,.]/g, " ").split(/\s+/).filter((w) => w.length > 3).slice(0, 3).join(" "), { limit: 8 }) : Promise.resolve([])]);
  const label = p?.label ?? name, works = [...byName, ...byWork].filter((c, i, a) => (isBy(c, name) || isBy(c, label)) && a.findIndex((x) => x.source + x.remoteId === c.source + c.remoteId) === i);
  const d = r ? decade(r.period) : null; let fits: boolean | null = null, fit = "";
  if (d && p?.born) {
    if (d.to < p.born + 12) { fits = false; fit = "It is filed as " + r!.period + ", but " + p.label + " was born in " + p.born + "."; }
    else if (p.died && d.from > p.died) { fits = null; fit = "It is filed as " + r!.period + ", after " + p.label + " died in " + p.died + ". It may be a later print or a picture of the work."; }
    else { fits = true; fit = "The dates fit: " + p.label + ", " + years(p) + "; filed as " + r!.period + "."; }
  }
  let same: Match | null = null;
  if (r && works.length) { const mine = await lookAt(await bytes(r.id)).catch(() => null); if (mine) { const L = await pool(works.slice(0, 24), 12, lookFind); works.slice(0, 24).forEach((c, i) => { if (L[i]) { const bits = hammingHex(mine.hash, L[i]!.hash); if (bits <= SAME && (!same || bits < same.bits)) same = { c, bits, far: 0 }; } }); } }
  const sources: MakerCheck["sources"] = [];
  if (p) sources.push({ text: "Wikidata: " + p.label + (p.about ? ", " + p.about : ""), url: wikidata(p.qid) });
  if (p?.ulan) sources.push({ text: "Getty Union List of Artist Names, no. " + p.ulan, url: "https://www.getty.edu/vow/ULANFullDisplay?find=&role=&nation=&subjectid=" + p.ulan });
  for (const s of [...new Set(works.map((c) => c.source))].filter((x) => x !== "arena" && x !== "pinterest").slice(0, 3)) { const own = works.filter((c) => c.source === s); sources.push({ text: MUSEUM[s] + ": " + many(own.length, "work") + " under this name, such as “" + own[0].title + "”", url: own[0].pageUrl ?? undefined }); }
  if (p?.wiki) sources.push({ text: "Wikipedia, “" + p.wiki + "”", url: wikipedia(p.wiki) });
  return { p, works, fits, fit, sources, same, silent };
}
export const maker: Ability = async (ctx) => {
  const r = ctx.args.name ? null : theImage(ctx), name = r ? r.artist[0] ?? null : whom(ctx);
  if (r && !name) return { steps: ctx.steps, reply: "“" + r.title + "” names no maker, so there is nothing to check yet.\nI can try to settle who made it.", need: [{ key: "ability:attribution", label: "Settle who made it" }] };
  if (!name) return askWhom(ctx, "maker", "Whose name should I check? Open an image, or choose one.");
  const m = await checkMaker(ctx, name, r), who = m.p?.label ?? nameCase(name);
  /* two that don’t copy each other: Wikidata, and either the Getty’s list or a museum’s own catalogue */
  const book = !!m.p && m.p.sure === "sure", shelf = m.sources.some((s) => /works? under this name/.test(s.text)), two = book && (shelf || !!m.p!.ulan);
  step(ctx, "authority", nameCase(name), m.p ? m.p.label + (m.p.sure === "sure" ? "" : ", not certain") : m.silent ? "no answer" : "no public record", !m.p); step(ctx, "museums", nameCase(name), many(m.works.length, "work") + " under the name", !m.works.length); step(ctx, "maker", r ? "“" + r.title + "”" : nameCase(name), m.sources.length + " sources");
  const verdict = m.same ? "Confirmed. " + MUSEUM[m.same.c.source] + " holds this very picture, under " + who + "." : m.fits === false ? "This looks wrong. " + m.fit : two ? who + " is confirmed by two sources." : book || shelf ? "Only one kind of source knows " + who + "." : m.silent ?? "No public source confirms “" + nameCase(name) + "”.";
  const missing = r && !m.same ? "That confirms the person. Nothing here proves this picture is theirs." : "";
  return { steps: ctx.steps, reply: verdict + (missing && m.fits !== false && (two || book) ? "\n" + missing : ""),
    piece: { ability: "maker", title: who, lead: verdict, ids: r ? [r.id] : undefined,
      blocks: [...(m.p ? [{ is: "points" as const, items: [{ text: m.p.about ? upper(m.p.about) : m.p.label, sub: [years(m.p), m.p.from.join(", ")].filter(Boolean).join(" · ") }, ...(m.fit ? [{ text: m.fit }] : []), ...(missing ? [{ text: missing }] : [])] }] : []),
        { is: "refs", head: "Sources", items: m.sources.length ? m.sources : [{ text: "None found." }] }, ...(m.works.length ? [{ is: "finds" as const, head: "Held by museums", items: m.works.slice(0, 6).map(strip) }] : [])],
      acts: [{ do: "run", label: "Trace their influence", ability: "influence", args: { name } }, { do: "run", label: "Place it in its time", ability: "movement", args: r ? { image: r.id } : { name } }],
      note: m.p?.sure === "likely" ? "The name record is a possible match, not a certain one: the spelling or the work differs, or more than one person has this name." : "A name counts as confirmed when Wikidata holds it and so does the Getty’s list of artists or a museum’s own catalogue." } };
};

/* ------------------------------------------------- trace where it has been */
const yearsIn = (s: string) => (s.match(/\b1[4-9]\d\d\b|\b20[0-2]\d\b/g) ?? []).map(Number);
export const provenance: Ability = async (ctx) => {
  const r = ctx.args.name || ctx.args.topic ? null : theImage(ctx), said = (ctx.args.name ?? ctx.args.topic)?.trim();
  if (!r && !said) return { steps: ctx.steps, reply: "Which work? Open an image, or name one, such as “trace where Hokusai’s Great Wave has been”.", need: [] };
  const plain = r ? r.title.replace(/["“”:,.()]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 5).join(" ") : said!.replace(/[’']s\b/g, ""), by = r?.artist[0];
  const all = [...(await trails([by?.split(" ").at(-1), plain].filter(Boolean).join(" "))), ...(by ? await trails(by) : [])].filter((t, i, a) => a.findIndex((x) => x.url === t.url) === i);
  step(ctx, "museums", said ?? r!.title, many(all.length, "record") + " with owners or shows", !all.length);
  /* the picture itself settles it when there is one; a title has to be close */
  let hit: (typeof all)[number] | null = null, sure = false;
  if (r) { const mine = await lookAt(await bytes(r.id)); const L = await pool(all.filter((t) => t.image).slice(0, 24), 12, async (t) => { const x = await fetch(t.image!, { headers: { "User-Agent": "ImageArchiveClient/1.0 (research tool)", "AIC-User-Agent": "ImageArchiveClient/1.0" }, signal: AbortSignal.timeout(8000) }); return { t, bits: x.ok ? hammingHex(mine.hash, (await lookAt(Buffer.from(await x.arrayBuffer()))).hash) : 64 }; }); const b = L.filter((x) => !!x).sort((a, c) => a.bits - c.bits)[0]; if (b && b.bits <= SAME) { hit = b.t; sure = true; } }
  else { const w = new Set(fold(plain).split(/\s+/)), s = (t: (typeof all)[number]) => { const T = fold(t.title + " " + t.maker); return [...w].filter((x) => x.length > 2 && T.includes(x)).length / Math.max(1, [...w].filter((x) => x.length > 2).length); }; const b = all.map((t) => ({ t, v: s(t) + (t.provenance.length ? 0.2 : 0) + Math.min(0.15, t.provenance.length / 60) })).sort((a, c) => c.v - a.v)[0]; if (b && b.v >= 0.6) hit = b.t; }
  const others = all.filter((t) => t !== hit && t.provenance.length && (by ? fold(t.maker).includes(fold(by.split(" ").at(-1)!)) : true)).slice(0, 4);
  if (!hit) {
    step(ctx, "provenance", r?.title ?? said!, "not in either museum", true);
    return { steps: ctx.steps, reply: "The trail is empty for this one.\nNeither museum that publishes owners holds " + (r ? "this picture" : "“" + said + "”") + "." + (others.length ? "\nI found the trail of " + many(others.length, "other work") + (by ? " by " + nameCase(by) : "") + "." : ""),
      ...(others.length ? { piece: { ability: "provenance", title: "Other trails", lead: "Not this work, but near it.", blocks: [{ is: "refs" as const, items: others.map((t) => ({ text: t.title + ", " + t.maker + ". " + t.museum + ", " + many(t.provenance.length, "owner"), url: t.url })) }], acts: others.slice(0, 2).map((t) => ({ do: "run" as const, label: "Trace “" + t.title.slice(0, 24) + "”", ability: "provenance", args: { name: t.title + " " + t.maker.split(/[ ,(]/)[0] } })), note: "Only the Cleveland Museum of Art and the Art Institute of Chicago publish owners in a form I can read." } } : {}) };
  }
  /* a hole is a stretch longer than fifteen years that no owner covers */
  const rows: { text: string; sub?: string }[] = []; let last: number | null = null; const holes: string[] = [];
  for (const o of hit.provenance) { const y = yearsIn(o); if (last !== null && y.length && Math.min(...y) - last > 15) { holes.push(last + " to " + Math.min(...y)); rows.push({ text: "Nothing recorded", sub: last + " to " + Math.min(...y) }); } rows.push({ text: o }); if (y.length) last = Math.max(last ?? 0, ...y); }
  const made = yearsIn(hit.date)[0], first = hit.provenance.flatMap(yearsIn).sort((a, b) => a - b)[0]; if (made && first && first - made > 15) { holes.unshift(made + " to " + first); rows.unshift({ text: "Nothing recorded", sub: made + ", when it was made, to " + first }); }
  const war = first && hit.provenance.length && !hit.provenance.some((o) => yearsIn(o).some((y) => y >= 1933 && y <= 1945)) && (made ?? first) < 1945 && (last ?? 0) > 1945;
  step(ctx, "provenance", hit.title, many(hit.provenance.length, "owner") + ", " + many(hit.shows.length, "show") + (holes.length ? ", " + many(holes.length, "gap") : ""));
  return { steps: ctx.steps, reply: "“" + hit.title + "”, " + hit.museum + ": " + many(hit.provenance.length, "owner") + " and " + many(hit.shows.length, "show") + ".\n" + (holes.length ? "The trail is broken " + (holes.length === 1 ? "once" : holes.length + " times") + ": " + holes.slice(0, 2).join("; ") + "." : hit.provenance.length ? "No long gap." : "The museum publishes no owners for it."),
    piece: { ability: "provenance", title: hit.title, lead: [hit.maker, hit.date, hit.museum].filter(Boolean).join(". ") + ".", ids: r ? [r.id] : undefined,
      blocks: [{ is: "points", head: "Owners", items: rows.length ? rows.slice(0, 40) : [{ text: "None published." }] }, ...(hit.shows.length ? [{ is: "points" as const, head: "Shown", items: hit.shows.slice(0, 12).map((s) => ({ text: s.slice(0, 260) })) }] : []), { is: "refs", head: "Source", items: [{ text: hit.museum + (hit.credit ? ". " + hit.credit : ""), url: hit.url }] }],
      acts: [], note: (sure ? "Matched by the picture’s fingerprint." : "Matched by title and maker: open the source to be sure it is the work you mean.") + (war ? " No owner is named between 1933 and 1945, a period museums check with special care." : "") } };
};

/* ------------------------------------------------------ read the symbols */
export type Sign = { what: string; where: string; meaning: string; icon: Icon | null };
export async function signs(ctx: Ctx, r: Rec | null, picture?: string): Promise<{ list: Sign[]; seen: number }> {
  const s = await think<{ things?: { what: string; where: string }[] }>("List the figures, objects, animals, plants and gestures in this picture that could carry a meaning." + (r ? "\nRecord: " + line(r) : "") + "\n\nOnly what is plainly there. Three to six. Name each with ONE common noun a dictionary of symbols would list (skull, dove, candle, mirror, hand).\n\nAnswer {\"things\":[{\"what\":\"\",\"where\":\"where in the picture, at most 8 words\"}]}", { pics: [r ? { id: r.id, label: "The picture" } : { url: picture, label: "The picture" }], max: 400, fine: true });
  const things = (s.things ?? []).slice(0, 6).map((t) => ({ what: String(t.what).toLowerCase().trim(), where: String(t.where ?? "") })).filter((t) => t.what && t.what.length < 30);
  const icons = await Promise.all(things.map((t) => iconclass(t.what).catch(() => [])));
  const found = things.map((t, i) => ({ ...t, icons: icons[i] })).filter((t) => t.icons.length);
  if (!found.length) return { list: things.map((t) => ({ ...t, meaning: "", icon: null })), seen: things.length };
  const known = found.map((f) => f.icons.map((i) => i.text).join(" ")).join(" ") + " " + (r ? r.title + " " + r.tags.map((t) => t.name).join(" ") : "");
  const m = await checked<{ meanings?: { what: string; pick: string; meaning: string }[] }>("In a picture" + (r?.period ? " filed as " + r.period : "") + " there are: " + found.map((f) => f.what + " (" + f.where + ")").join("; ") + ".\n\nEntries from Iconclass, the museums’ index of what things in pictures mean:\n" + found.map((f) => f.what + ":\n" + f.icons.map((i) => "  " + i.code + " " + i.text).join("\n")).join("\n")
    + "\n\nFor each thing, pick the entry that fits this picture best. An entry about one particular story, saint or person fits only if the picture clearly shows that story; otherwise pick null and say \"No fixed meaning\". Then say in at most 24 words what it stood for, using ONLY that entry. If no entry gives a meaning, say \"No fixed meaning\" and stop. Don’t say what the artist intended.\n\nAnswer {\"meanings\":[{\"what\":\"\",\"pick\":\"the code, or null\",\"meaning\":\"\"}]}",
    (x) => [...found.filter((f) => !(x.meanings ?? []).some((y) => fold(y.what) === f.what)).map((f) => f.what + " has no entry."), ...(x.meanings ?? []).flatMap((y) => [...strangers(y.meaning ?? "", known).map((w) => "\"" + w + "\" is not in the entries."), ...(words(y.meaning) > 30 ? [y.what + " is over 24 words."] : [])])], { max: 700 }).catch(() => null);
  return { seen: things.length, list: things.map((t) => { const f = found.find((x) => x.what === t.what), y = m?.out.meanings?.find((x) => fold(x.what) === t.what); return { ...t, icon: f ? f.icons.find((i) => i.code === y?.pick) ?? f.icons[0] : null, meaning: f ? without(y?.meaning ?? "", strangers(y?.meaning ?? "", known)) : "" }; }) };
}
export const symbols: Ability = async (ctx) => {
  const r = ctx.picture ? null : theImage(ctx);
  if (!r && !ctx.picture) return needImage(ctx, "Which picture? Open one from the canvas, or add your own, and I’ll read what is in it.");
  const { list, seen } = await signs(ctx, r, ctx.picture), told = list.filter((x) => x.icon && x.meaning && !/^no fixed/i.test(x.meaning));
  step(ctx, "symbols", r ? "“" + r.title + "”" : "your picture", seen + " things, " + told.length + " with a recorded meaning", !told.length);
  return { steps: ctx.steps, reply: told.length ? upper(told[0].what) + ": " + told[0].meaning.replace(/\.$/, "") + "." + (told.length > 1 ? "\nAlso: " + listed(told.slice(1).map((x) => x.what)) + "." : "") : "I saw " + listed(list.map((x) => x.what)) + ", but the index gives none of them a fixed meaning.",
    piece: { ability: "symbols", title: r ? r.title : "Symbols", lead: told.length + " of " + seen + " things in it have a recorded meaning.", ids: r ? [r.id] : undefined,
      blocks: [...(r ? [{ is: "works" as const, items: [{ id: r.id, big: true }] }] : []), { is: "points", items: list.map((x) => ({ text: upper(x.what) + (x.where ? ", " + x.where.replace(/\.$/, "") : ""), sub: x.meaning || "Not in the index.", url: x.icon?.url })) }],
      acts: r ? [{ do: "run", label: "Place it in its time", ability: "movement", args: { image: r.id } }] : [], note: "Meanings come from Iconclass, the index museums use; press one to see its entry. It says what a thing usually stood for, not what this artist meant." } };
};

/* ---------------------------------------------------- place it in its time */
export async function inItsTime(r: Rec | null, p: Person | null): Promise<{ name: string; how: string; art: { title: string; text: string; url: string } } | null> {
  for (const m of p?.movement ?? []) { const a = await article(m.label).catch(() => null); if (a) return { name: a.title, how: "Wikidata records " + p!.label + " under " + m.label + ".", art: a }; }
  const style = r?.tags.filter((t) => t.kind === "style" && MOVES[t.name]).map((t) => t.name)[0];
  if (r && canThink()) {
    const s = await think<{ movement?: string | null; why?: string }>("Which art or design movement, or moment, does this picture belong to?\nRecord: " + line(r) + (p ? "\nMaker: " + p.label + ", " + p.about : "") + "\n\nName one that has its own Wikipedia article, by that article’s exact title. If you can’t tell, answer null. Don’t force it: a snapshot or a meme may belong to none.\n\nAnswer {\"movement\":\"\",\"why\":\"what in the picture shows it, at most 20 words\"}", { pics: [{ id: r.id, label: "The picture" }], max: 200 }).catch(() => null);
    if (s?.movement) { const a = await article(String(s.movement)).catch(() => null); if (a) return { name: a.title, how: upper(String(s.why ?? "")).replace(/\.?$/, "."), art: a }; }
  }
  if (style) { const a = await article(MOVES[style]).catch(() => null); if (a) return { name: a.title, how: "It is filed as " + style + ".", art: a }; }
  return null;
}
export const movement: Ability = async (ctx) => {
  const r = ctx.args.name || ctx.args.topic ? null : theImage(ctx), name = r ? r.artist[0] : whom(ctx);
  if (!r && !name) return askWhom(ctx, "movement", "Which work or maker? Open an image, or choose one.");
  const p = name ? await person(name).catch(() => null) : null, m = await inItsTime(r, p?.sure === "sure" ? p : null);
  if (!m) { step(ctx, "movement", r ? "“" + r.title + "”" : nameCase(name!), "none that holds up", true); return { steps: ctx.steps, reply: "I can’t place " + (r ? "“" + r.title + "”" : nameCase(name!)) + " in a movement and point to a source for it, so I won’t guess." }; }
  const known = m.art.text + " " + (r ? r.title + " " + r.tags.map((t) => t.name).join(" ") : "") + " " + (p ? p.label + " " + p.about : "");
  const w = canThink() ? await checked<{ was: string; answered: string; here: string }>("From this text only, write three short passages about " + m.name + (r ? " and the work “" + r.title + "” (" + r.tags.map((t) => t.name).join(", ") + ")" : "") + ".\n\nText:\n" + m.art.text.slice(0, 4500) + "\n\nIf the text doesn’t say something, leave that passage empty. " + STYLE + "\n\nAnswer {\"was\":\"what it was, where and when, at most 40 words\",\"answered\":\"what it answered or turned against, at most 35 words\",\"here\":\"" + (r ? "what to look for in this work, at most 30 words" : "what to look for, at most 30 words") + "\"}",
    (x) => [...strangers([x.was, x.answered, x.here].join(" "), known).map((s) => "\"" + s + "\" is not in the text."), ...hollow([x.was, x.answered, x.here].join(" ")).map((s) => "Replace \"" + s + "\"."), ...(words(x.was) > 50 ? ["The first passage is over 40 words."] : [])], { pics: r ? [{ id: r.id, label: "The work" }] : undefined, max: 500 }).then((x) => x.out).catch(() => null) : null;
  const say = (s?: string) => without(String(s ?? "").trim(), strangers(String(s ?? ""), known)), was = say(w?.was) || m.art.text.split(/(?<=\.)\s/).slice(0, 2).join(" ");
  const d = r ? decade(r.period) : null, near = [...library().all.values()].filter((x) => x.id !== r?.id && r && x.period === r.period && x.tags.some((t) => t.kind === "style" && r.has.has(t.name))).slice(0, 8);
  step(ctx, "movement", r ? "“" + r.title + "”" : nameCase(name!), m.name);
  return { steps: ctx.steps, reply: m.name + ".\n" + (say(w?.answered) || m.how), piece: { ability: "movement", title: m.name, lead: m.how, ids: r ? [r.id] : undefined,
    blocks: [{ is: "text", head: "What it was", text: was }, ...(say(w?.answered) ? [{ is: "text" as const, head: "What it answered", text: say(w?.answered) }] : []), ...(say(w?.here) ? [{ is: "text" as const, head: "What to look for", text: say(w?.here) }] : []), ...(near.length >= 3 && d ? [{ is: "works" as const, head: "From the same years here", items: near.map((x) => ({ id: x.id, label: x.title })) }] : []), { is: "refs", head: "Source", items: [{ text: "Wikipedia, “" + m.art.title + "”", url: m.art.url }, ...(p ? [{ text: "Wikidata, " + p.label, url: wikidata(p.qid) }] : [])] }],
    acts: [...(name ? [{ do: "run" as const, label: "Trace their influence", ability: "influence", args: { name } }] : [])], note: "Written from the source named, and nothing else." } };
};

/* -------------------------------------------------------- trace influence */
export const inArchive = async () => { const names = [...library().kind].filter(([, k]) => k === "artist").map(([n]) => n), book = await people(names, 1, 0).catch(() => new Map<string, Person | null>()); return new Map([...book].filter(([, p]) => p?.sure === "sure").map(([n, p]) => [p!.qid, n])); };
const TOOK = /influenc|inspir|admir|studied|taught|teacher|pupil|student|mentor|apprentic|under the|indebted|homage|cited|impact|followed/i;
export const influence: Ability = async (ctx) => {
  const name = whom(ctx); if (!name) return askWhom(ctx, "influence", "Whose influence should I trace? Open an image, or choose an artist.");
  let p: Person | null; try { p = await person(name); } catch (e) { return { steps: ctx.steps, reply: silentSay(e) ?? "The name records didn’t answer. Try again." }; }
  if (!p) { step(ctx, "influence", nameCase(name), "no public record", true); return { steps: ctx.steps, reply: "“" + nameCase(name) + "” has no public name record, so there is nothing to trace." }; }
  const [links, art, here] = await Promise.all([influences([p.qid]).catch(() => []), p.wiki ? article(p.wiki, true).catch(() => null) : null, inArchive()]);
  const said = (art?.text ?? "").split(/(?<=[.!?])\s+(?=\p{Lu})/u).map((s) => s.replace(/\s+/g, " ").replace(/^=+[^=]*=+\s*/, "").trim()).filter((s) => TOOK.test(s) && s.length > 50 && s.length < 380 && /\p{Ll} \p{Lu}\p{Ll}+/u.test(s));
  const quote = (who: string) => { const last = who.split(" ").at(-1)!; return said.find((s) => s.includes(who)) ?? (last.length > 3 ? said.find((s) => s.includes(last)) : undefined); };
  const side = (up: boolean) => links.filter((l) => (up ? l.from === p!.qid : l.to === p!.qid)).map((l) => ({ qid: up ? l.to : l.from, name: up ? l.toName : l.fromName, how: l.how }));
  const rank = (x: { qid: string; name: string }) => (here.has(x.qid) ? 0 : 1) + (quote(x.name) ? 0 : 0.5), up = side(true).sort((a, b) => rank(a) - rank(b)), down = side(false).sort((a, b) => rank(a) - rank(b));
  const row = (x: { qid: string; name: string; how: string }, up2: boolean) => ({ text: x.name, sub: (quote(x.name) ?? (x.how === "studied with" ? (up2 ? "A teacher." : "A student.") : up2 ? "Recorded as an influence." : "Recorded as influenced by " + p!.label + ".")) + (here.has(x.qid) ? " Also in this archive." : ""), url: wikidata(x.qid) });
  const loose = said.filter((s) => ![...up, ...down].some((x) => s.includes(x.name.split(" ").at(-1)!))).slice(0, 4), kinIds = [...library().all.values()].filter((r) => [...up, ...down].some((x) => here.get(x.qid) && r.has.has(here.get(x.qid)!)) || r.has.has(name)).map((r) => r.id);
  step(ctx, "influence", p.label, up.length + " before, " + down.length + " after" + (loose.length ? ", " + many(loose.length, "passage") : ""), !(up.length + down.length + loose.length));
  if (!up.length && !down.length && !loose.length) return { steps: ctx.steps, reply: "No public source records who " + p.label + " looked to, or who looked to them." };
  const ties: Tie[] = [...up.slice(0, 8).map((x) => ({ from: p!.label, to: x.name, how: x.how })), ...down.slice(0, 8).map((x) => ({ from: x.name, to: p!.label, how: x.how }))], count = (n: string) => { const own = [...here].find(([q]) => [...up, ...down].some((x) => x.name === n && x.qid === q))?.[1] ?? (n === p!.label ? name : null); return own ? library().df.get(own) ?? 0 : 0; };
  return { steps: ctx.steps, ...(kinIds.length > 1 ? { ids: kinIds } : {}), reply: (up.length ? p.label + " looked to " + listed(up.slice(0, 3).map((x) => x.name)) + "." : p.label + "’s own influences aren’t recorded as links.") + (down.length ? "\n" + listed(down.slice(0, 3).map((x) => x.name)) + " looked to them." : "") + (!up.length && !down.length ? "\nThe written sources say more; I’ve quoted them." : ""),
    piece: { ability: "influence", title: p.label, lead: [upper(p.about), years(p)].filter(Boolean).join(". ") + ".",
      blocks: [...(ties.length ? [{ is: "ties" as const, people: [...new Set(ties.flatMap((t) => [t.from, t.to]))].map((n) => ({ name: n, here: count(n) })), ties }] : []), ...(up.length ? [{ is: "points" as const, head: "Looked to", items: up.slice(0, 8).map((x) => row(x, true)) }] : []), ...(down.length ? [{ is: "points" as const, head: "Looked to by", items: down.slice(0, 8).map((x) => row(x, false)) }] : []), ...(loose.length ? [{ is: "points" as const, head: "What is written", items: loose.map((s) => ({ text: "“" + s + "”" })) }] : []), { is: "refs", head: "Sources", items: [{ text: "Wikidata, " + p.label, url: wikidata(p.qid) }, ...(art ? [{ text: "Wikipedia, “" + art.title + "”, quoted", url: art.url }] : [])] }],
      acts: [{ do: "run", label: "Map everyone here", ability: "influencemap" }], note: "Only recorded links are shown. No link means none is recorded, not that there was none." } };
};

/* --------------------------------------------------- write the citations */
type Ref = { r: Rec; by: string; inv: string; title: string; year: string; kind: string };
export async function refsFor(rs: Rec[], style: string): Promise<{ items: { text: string }[]; bib: string; missing: { maker: number; date: number }; style: string }> {
  const book = await people([...new Set(rs.flatMap((r) => r.artist))], 1, 0).catch(() => new Map<string, Person | null>());
  const s = /mla/i.test(style) ? "MLA" : /apa/i.test(style) ? "APA" : "Chicago";
  const all: Ref[] = rs.map((r) => {
    const names = r.artist.map((a) => { const p = book.get(a), sure = p?.sure === "sure", n = sure ? p!.label : nameCase(a), one = !(sure && p!.group) && /^\p{L}[\p{L}.’'-]*(?: \p{L}[\p{L}.’'-]*)+$/u.test(n) && !/\b(?:and|und|of|the|design|studio)\b/i.test(n), at = n.search(/ (?:van|von|de|da|der|di|le|la) /i), k = at > 0 ? at : n.lastIndexOf(" "); return { n, inv: one && k > 0 && at < 0 ? n.slice(k + 1) + ", " + n.slice(0, k) : n }; });
    return { r, by: listed(names.map((x) => x.n)), inv: names[0]?.inv ?? "", title: r.title, year: r.period && r.period !== "undated" ? r.period === "pre-1900" ? "before 1900" : r.period : "", kind: r.work ?? "image" };
  });
  const dot = (x: string) => x.replace(/\.?$/, "."), end = (x: Ref) => "Agentic Archive, no. " + x.r.id;
  const say = (x: Ref) => s === "MLA" ? [x.inv && dot(x.inv), "“" + dot(x.title) + "”", dot([x.year || "Date unknown", x.kind].join(", ")), dot(end(x))].filter(Boolean).join(" ")
    : s === "APA" ? (x.inv ? dot(x.inv.replace(/, (.+)$/, (_, g: string) => ", " + g.split(/[ -]/).map((w) => w[0] + ".").join(" "))) + " (" + (x.year || "n.d.") + "). " + x.title + " [" + upper(x.kind) + "]. " : x.title + " [" + upper(x.kind) + "]. (" + (x.year || "n.d.") + "). ") + dot(end(x))
    : [x.inv && dot(x.inv), dot(x.title), dot((x.year || "n.d.") + ", " + x.kind), dot(end(x))].filter(Boolean).join(" ");
  const items = all.map((x) => ({ k: fold(x.inv || x.title), text: say(x).replace(/\.\./g, ".") })).sort((a, b) => a.k.localeCompare(b.k)).map(({ text }) => ({ text })), esc = (t: string) => t.replace(/[{}\\]/g, "");
  const bib = all.map((x) => "@misc{archive" + x.r.id + ",\n" + (x.by ? "  author = {" + esc(x.inv || x.by) + "},\n" : "") + "  title = {" + esc(x.title) + "},\n" + (x.year ? "  year = {" + x.year + "},\n" : "") + "  howpublished = {" + upper(x.kind) + ", Agentic Archive, no. " + x.r.id + "}\n}").join("\n\n");
  return { items, bib, missing: { maker: all.filter((x) => !x.by).length, date: all.filter((x) => !x.year).length }, style: s };
}
export const citations: Ability = async (ctx) => {
  const one = ctx.args.topic || ctx.args.ids || ctx.narrowed ? null : theImage(ctx), g = one ? { recs: [one], from: "the open image", total: 1 } : await groupFor(ctx, { most: 80, least: 1, terms: termsFor });
  if (!g) return needGroup(ctx, "citations", "Which images should I cite? Narrow the canvas first, or start with one of these.");
  const c = await refsFor(g.recs, ctx.args.style ?? ""), gaps = [c.missing.maker ? many(c.missing.maker, "image") + (c.missing.maker === 1 ? " names" : " name") + " no maker" : "", c.missing.date ? many(c.missing.date, "image") + (c.missing.date === 1 ? " has" : " have") + " no date" : ""].filter(Boolean);
  step(ctx, "citations", many(g.recs.length, "image") + ", " + c.style, many(c.items.length, "reference"));
  return { steps: ctx.steps, ...(one ? {} : { ids: g.recs.map((r) => r.id) }), reply: many(c.items.length, "reference") + " in " + c.style + " style." + (gaps.length ? "\n" + upper(listed(gaps)) + "." : ""),
    piece: { ability: "citations", title: "References", lead: c.style + " style, A to Z.", ids: g.recs.map((r) => r.id), blocks: [{ is: "refs", items: c.items }],
      acts: [{ do: "copy", label: "Copy the list", text: c.items.map((i) => i.text).join("\n") }, { do: "download", label: "Download BibTeX", name: "references.bib", text: c.bib }, ...["Chicago", "MLA", "APA"].filter((s) => s !== c.style).map((s) => ({ do: "run" as const, label: s, ability: "citations", args: { style: s, ids: g.recs.map((r) => r.id) } }))],
      note: "The titles are this archive’s own, often a description, so check them before you publish." + (gaps.length ? " " + upper(listed(gaps)) + "; those say so." : "") } };
};
