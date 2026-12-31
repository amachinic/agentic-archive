/*
  The public references Atlas checks against: Wikidata for people, Wikipedia
  for movements and what was written about someone, Iconclass for symbols,
  the museums' own records for owners and shows, and the Internet Archive for
  film and sound. All open, none needs a key.
*/
import known from "../../data/authority.json";
import ties from "../../data/influence.json";
import { fold } from "../tasks";
import type { Media } from "./types";

const HEAD = { "User-Agent": "ImageArchiveClient/1.0 (research tool)", "AIC-User-Agent": "ImageArchiveClient/1.0", Accept: "application/json" };
const got = new Map<string, unknown>();
const PATIENT = !!process.env.AUTHORITY_PATIENT;
const nap = (ms: number) => new Promise((x) => setTimeout(x, ms));
/** a source that would not answer is not the same as one that holds nothing */
export class Silent extends Error { constructor(where: string) { super(where + " is not answering just now"); } }
export async function must<T>(url: string, wait = 12_000, tries = 3, sparql?: string): Promise<T | null> {
  const key = url + (sparql ?? "");
  if (got.has(key)) return got.get(key) as T;
  const where = new URL(url).hostname.replace(/^(?:www|query|en|api)\./, "");
  for (let go = 0; go < tries; go++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(wait), ...(sparql ? { method: "POST", headers: { ...HEAD, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" }, body: "query=" + encodeURIComponent(sparql) } : { headers: HEAD }) });
      if (r.status === 404) return null;
      if (r.ok) {
        const j = (await r.json()) as T;
        if (got.size > 900) got.clear();
        got.set(key, j);
        return j;
      }
      /* someone is waiting for this answer; only the script that fills the book can be patient */
      const wait2 = Number(r.headers.get("retry-after")) * 1000 || 700 * (go + 1);
      if (!PATIENT && (wait2 > 3000 || go)) break;
      await nap(Math.min(20_000, wait2));
    } catch { await nap(400); }
  }
  throw new Silent(where);
}
/** the same, for what an answer can do without */
export const ask = <T,>(url: string, wait?: number): Promise<T | null> => must<T>(url, wait, 2).catch(() => null);
const q = encodeURIComponent;
type Rows = { results?: { bindings: Record<string, { value: string }>[] } };
const sparql = async (text: string, wait = 40_000) => (await must<Rows>("https://query.wikidata.org/sparql", wait, 2, text))?.results?.bindings ?? [];

/* ---- people ---- */
export type Person = {
  name: string; qid: string; label: string; about: string;
  born: number | null; died: number | null; from: string[]; does: string[]; movement: { qid: string; label: string }[];
  gender: string | null; ulan: string | null; viaf: string | null; wiki: string | null; aliases: string[];
  /** a group, a studio or a label rather than one person */
  group?: boolean;
  /** sure: the name matches and the record is an artist's. likely: one of those is missing */
  sure: "sure" | "likely";
};
const BOOK = (process.env.AUTHORITY_AGAIN ? {} : known) as unknown as Record<string, Person | null>;
const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
type Claim = { mainsnak: { datavalue?: { value: unknown } }; rank: string };
type Entity = { id: string; labels?: Record<string, { value: string }>; descriptions?: Record<string, { value: string }>; aliases?: Record<string, { value: string }[]>; claims?: Record<string, Claim[]>; sitelinks?: Record<string, { title: string }> };
const vals = (e: Entity, p: string) => (e.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated").sort((a, b) => Number(b.rank === "preferred") - Number(a.rank === "preferred")).map((c) => c.mainsnak.datavalue?.value).filter((v) => v !== undefined);
const ids = (e: Entity, p: string) => vals(e, p).map((v) => (v as { id?: string }).id).filter((x): x is string => !!x);
const year = (e: Entity, p: string) => { const t = (vals(e, p)[0] as { time?: string } | undefined)?.time; const m = t?.match(/^([+-])(\d{4})/); return m ? Number(m[2]) * (m[1] === "-" ? -1 : 1) : null; };
export async function entities(list: string[], props = "labels|descriptions|aliases|claims|sitelinks"): Promise<Entity[]> {
  const out: Entity[] = [];
  for (let i = 0; i < list.length; i += 45) {
    const j = await must<{ entities?: Record<string, Entity> }>(WD + "action=wbgetentities&languages=en|mul&sitefilter=enwiki&props=" + q(props) + "&ids=" + list.slice(i, i + 45).join("|"), 20_000);
    out.push(...Object.values(j?.entities ?? {}));
  }
  return out;
}
const labelOf = (e: Entity) => e.labels?.en?.value ?? e.labels?.mul?.value ?? "";
export async function labels(list: string[]): Promise<Map<string, string>> {
  const want = [...new Set(list)], out = new Map<string, string>();
  for (let i = 0; i < want.length; i += 400)
    for (const r of await sparql("SELECT ?p ?l WHERE { VALUES ?p { " + want.slice(i, i + 400).map((x) => "wd:" + x).join(" ") + ' } ?p rdfs:label ?l . FILTER(LANG(?l) IN ("en", "mul")) }')) out.set(r.p.value.split("/").pop()!, r.l.value);
  return out;
}
/* what makes a record an artist's, rather than a footballer's of the same name */
const MAKES = /artist|paint|photograph|design|architect|sculpt|illustrat|writer|poet|philosoph|film|director|composer|music|engrav|etch|typograph|draw|cartoon|print|author|essay|novel|theor|critic|curator|fashion|band|studio|label|group|collective|scientist|physicist|physician|psycho|mystic|playwright|dramat|occult|graphic|actor|actress|manga|brand|theolog|zoolog|biolog|anatom|mathematic|engineer|statistic/i;
/* and of those, the ones likeliest to be behind a picture */
const DRAWS = /artist|paint|photograph|design|architect|sculpt|illustrat|engrav|etch|typograph|cartoon|print|fashion|graphic|manga|filmmaker|film director/i;
const same = (a: string, b: string) => {
  const x = fold(a).replace(/[^\p{L}\p{N}]+/gu, " ").trim(), y = fold(b).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return x === y || x.split(" ").sort().join(" ") === y.split(" ").sort().join(" ");
};
/** how alike two spellings are, 0 to 1 */
export function alike(a: string, b: string): number {
  const x = fold(a), y = fold(b), g = (s: string) => new Set(Array.from({ length: Math.max(1, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const A = g(x), B = g(y); return (2 * [...A].filter((t) => B.has(t)).length) / (A.size + B.size);
}
/** names in the archive that stand for two people, or for no one in particular */
const pairUp = (name: string) => / (?:and|und|&) /i.test(name);
async function hitsFor(name: string): Promise<string[]> {
  const look = async (t: string, n: number) => ((await must<{ search?: { id: string }[] }>(WD + "action=wbsearchentities&language=en&uselang=en&type=item&limit=" + n + "&search=" + q(t), 12_000, 5))?.search ?? []).map((x) => x.id);
  let h = await look(name, 7);
  if (!h.length && name.includes(" ")) h = await look(name.split(" ").reverse().join(" "), 4);
  if (h.length) return h;
  /* a misspelling: Wikipedia's own search forgives one, and the spelling it finds must be close */
  const w = await must<{ query?: { search?: { title: string }[] } }>("https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=3&srsearch=" + q(name), 12_000, 5);
  const t = w?.query?.search?.map((x) => x.title).find((x) => alike(x, name) > 0.72);
  return t ? look(t, 4) : [];
}
/** every record whose name is spelt exactly so, many names in one request */
async function spelt(names: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const forms = new Map<string, string>();
  for (const n of names) {
    const cap = n.replace(/(^|[\s\-.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()), low = cap.replace(/ (Von|Van|Der|De|Den|Da|Di|Du|Of|And|The|Le|La) /g, (w) => w.toLowerCase()).replace(/ (Von|Van|De|Da|Der) /g, (w) => w.toLowerCase());
    const back = cap.split(" ").reverse().join(" "), abbr = cap.replace(/^((?:\p{L}\.)+)(\p{L})/u, "$1 $2").replace(/\.(\p{L})\./u, ". $1.");
    for (const v of [cap, low, back, abbr, cap.toUpperCase(), cap.replace(/^(\p{L})(\p{L}) /u, (w) => w.toUpperCase())]) if (!forms.has(v)) forms.set(v, n);
  }
  const list = [...forms.keys()];
  for (let i = 0; i < list.length; i += 260) {
    const v = list.slice(i, i + 260).map((x) => JSON.stringify(x) + "@en " + JSON.stringify(x) + "@mul").join(" ");
    const rows = await sparql(`SELECT DISTINCT ?n ?p ?s WHERE { VALUES ?n { ${v} } { ?p rdfs:label ?n } UNION { ?p skos:altLabel ?n } ?p wikibase:sitelinks ?s . FILTER EXISTS { ?p wdt:P31 ?k . FILTER(?k IN (wd:Q5, wd:Q215380, wd:Q4830453, wd:Q1400264, wd:Q783794, wd:Q18127, wd:Q431289, wd:Q105756498, wd:Q5741069, wd:Q1616075, wd:Q4502119, wd:Q6881511, wd:Q3661311, wd:Q2088357, wd:Q207628, wd:Q15632617)) } } LIMIT 6000`);
    /* the best-known first: six of a name are enough to choose from */
    for (const r of rows.sort((a, b) => Number(b.s.value) - Number(a.s.value))) { const n = forms.get(r.n.value), id = r.p.value.split("/").pop()!, had = n ? out.get(n) ?? [] : []; if (n && had.length < 6 && !had.includes(id)) out.set(n, [...had, id]); }
  }
  return out;
}
/** the public records for many names at once; null where none can be told
    apart, and a name that could not be asked about is left out */
export async function people(names: string[], pace = 3, most = 60): Promise<Map<string, Person | null>> {
  const out = new Map<string, Person | null>(), ask = [...new Set(names)].filter((n) => { const k = fold(n); if (k in BOOK) { out.set(n, BOOK[k]); return false; } return true; });
  if (!ask.length) return out;
  const hits = await spelt(ask).catch(() => new Map<string, string[]>()), rest = ask.filter((n) => !hits.has(n)); let next = 0;
  await Promise.all(Array.from({ length: Math.min(pace, rest.length) }, async () => { while (next < rest.length && next < most) { const n = rest[next++]; try { hits.set(n, await hitsFor(n)); } catch { /* left out */ } } }));
  const byId = new Map((await entities([...new Set([...hits.values()].flat())])).map((e) => [e.id, e]));
  const best = new Map<string, { e: Entity; human: boolean; sure: boolean }>();
  for (const [name, h] of hits) {
    const scored = h.map((i) => byId.get(i)).filter((e): e is Entity => !!e).map((e) => {
      const human = ids(e, "P31").includes("Q5"), about = e.descriptions?.en?.value ?? "", spelt = [labelOf(e), ...(e.aliases?.en ?? []).map((a) => a.value)];
      const exact = same(labelOf(e), name), also = spelt.some((n) => same(n, name)), near = Math.max(0, ...spelt.map((n) => alike(n, name)));
      const makes = MAKES.test(about), ulan = vals(e, "P245").length > 0, size = Object.keys(e.claims ?? {}).length;
      const s = (exact ? 3 : also ? 2.6 : near > 0.72 ? 1.2 : -4) + (makes ? 1.4 : 0) + (DRAWS.test(about) ? 1.8 : 0) + (ulan ? 1.5 : 0) + (e.sitelinks?.enwiki ? 1 : 0) + Math.min(2.5, size / 40) + (human ? 0.6 : makes ? 0 : -3);
      return { e, s, human, exact: exact || also, sure: (exact || also) && (makes || ulan) && !pairUp(name) };
    }).sort((a, b) => b.s - a.s);
    const [first, second] = scored;
    if (!first || first.s < 2.4) { out.set(name, null); continue; }
    /* two known people of one name, or one plain word for a name: not certain */
    const twin = second && second.exact && second.s > first.s - 1.3, word = !name.trim().includes(" ") && !vals(first.e, "P245").length;
    best.set(name, { ...first, sure: first.sure && !twin && !word });
  }
  const P = ["P27", "P495", "P106", "P135", "P21"], lab = await labels([...best.values()].flatMap(({ e }) => P.flatMap((p) => ids(e, p))));
  const said = (e: Entity, p: string, n: number) => ids(e, p).map((i) => lab.get(i)!).filter(Boolean).slice(0, n);
  for (const [name, { e, human, sure }] of best) out.set(name, {
    name, qid: e.id, label: labelOf(e) || name, about: e.descriptions?.en?.value ?? "", born: year(e, "P569") ?? year(e, "P571"), died: year(e, "P570") ?? year(e, "P576"),
    from: [...said(e, "P27", 3), ...said(e, "P495", 1)].slice(0, 3), does: said(e, "P106", 5), movement: ids(e, "P135").map((i) => ({ qid: i, label: lab.get(i) ?? "" })).filter((m) => m.label).slice(0, 5),
    gender: human ? said(e, "P21", 1)[0] ?? null : null, ulan: (vals(e, "P245")[0] as string) ?? null, viaf: (vals(e, "P214")[0] as string) ?? null,
    wiki: e.sitelinks?.enwiki?.title ?? null, aliases: (e.aliases?.en ?? []).map((a) => a.value).slice(0, 8), ...(human ? {} : { group: true }), sure: sure ? "sure" : "likely",
  });
  return out;
}
/** one name's public record; throws when the source would not answer */
export async function person(name: string): Promise<Person | null> {
  const got = await people([name]);
  if (!got.has(name)) throw new Silent("wikidata.org");
  return got.get(name)!;
}
export const wikidata = (qid: string) => "https://www.wikidata.org/wiki/" + qid;
export const wikipedia = (title: string) => "https://en.wikipedia.org/wiki/" + q(title.replace(/ /g, "_"));
/* a band or a studio is not born */
export const years = (p: Pick<Person, "born" | "died"> & { about?: string }) => (p.born ? (p.died ? p.born + " to " + p.died : (/\b(?:group|band|duo|trio|collective|studio|brand|company|label|agency)\b/i.test(p.about ?? "") ? "since " : "born ") + p.born) : p.died ? "died " + p.died : "");

/* ---- who shaped whom ---- */
export type Link = { from: string; fromName: string; to: string; toName: string; how: "looked to" | "studied with" };
/** every recorded influence and teacher with one of these people at either end */
export async function influences(qids: string[]): Promise<Link[]> {
  const held = new Set(ties.of as string[]);
  if (!process.env.AUTHORITY_AGAIN && qids.every((x) => held.has(x))) { const want = new Set(qids); return (ties.links as string[][]).filter((l) => want.has(l[0]) || want.has(l[2])).map(([from, fromName, to, toName, how]) => ({ from, fromName, to, toName, how: how as Link["how"] })); }
  const out = new Map<string, Link>(), v = qids.map((x) => "wd:" + x).join(" "), raw: { from: string; to: string; how: Link["how"] }[] = [];
  /* influenced by, student of, and student, each asked from both ends */
  const asks: [string, Link["how"], boolean][] = [["P737", "looked to", false], ["P1066", "studied with", false], ["P802", "studied with", true]];
  const got = await Promise.allSettled(asks.flatMap(([p, how, flip]) => [0, 1].map(async (end) => {
    for (const r of await sparql(`SELECT ?a ?b WHERE { VALUES ${end ? "?b" : "?a"} { ${v} } ?a wdt:${p} ?b } LIMIT 600`, 15_000)) { const a = r.a.value.split("/").pop()!, b = r.b.value.split("/").pop()!; raw.push(flip ? { from: b, to: a, how } : { from: a, to: b, how }); }
  })));
  if (got.every((g) => g.status === "rejected")) throw new Silent("wikidata.org");
  const name = await labels(raw.flatMap((r) => [r.from, r.to]));
  for (const r of raw) { const fromName = name.get(r.from), toName = name.get(r.to); if (r.from !== r.to && fromName && toName && !/^Q\d+$/.test(fromName + toName) && !out.has(r.from + r.to)) out.set(r.from + r.to, { ...r, fromName, toName }); }
  return [...out.values()];
}

/* ---- Wikipedia ---- */
export async function article(title: string, whole = false): Promise<{ title: string; text: string; url: string } | null> {
  const j = await ask<{ query?: { pages?: Record<string, { title: string; extract?: string; missing?: string }> } }>("https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts&explaintext=1&redirects=1" + (whole ? "" : "&exintro=1") + "&titles=" + q(title));
  const p = Object.values(j?.query?.pages ?? {})[0];
  return p?.extract && !/may (?:also )?refer to:/.test(p.extract.slice(0, 200)) ? { title: p.title, text: p.extract, url: wikipedia(p.title) } : null;
}
export async function lookUp(phrase: string): Promise<{ title: string; text: string; url: string } | null> {
  const w = await ask<{ query?: { search?: { title: string }[] } }>("https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=1&srsearch=" + q(phrase));
  const t = w?.query?.search?.[0]?.title;
  return t ? article(t) : null;
}

/* ---- Iconclass: what things in pictures stand for ---- */
export type Icon = { code: string; text: string; path: string[]; url: string };
export async function iconclass(word: string, most = 3): Promise<Icon[]> {
  const s = await ask<{ result?: string[] }>("https://iconclass.org/api/search?lang=en&size=24&q=" + q(word));
  const w = fold(word), found: Icon[] = [];
  const list = await Promise.all((s?.result ?? []).filter((n) => !n.includes("(+")).slice(0, 14).map((n) => ask<{ n?: string; txt?: { en?: string }; p?: string[] }>("https://iconclass.org/" + q(n) + ".json")));
  for (const x of list) if (x?.n && x.txt?.en && fold(x.txt.en).includes(w)) found.push({ code: x.n, text: x.txt.en.replace(/\s+-\s+[A-Z]{1,4}\s+-\s+/g, ", "), path: x.p ?? [], url: "https://iconclass.org/" + q(x.n) });
  /* a meaning first ("symbol of", an attribute, an allegory), then the plainest */
  const v = (i: Icon) => (/symbol|allegor|attribute|emblem|personif|vanitas/i.test(i.text) ? 0 : /^(?:5|11|9)/.test(i.code) ? 1 : 2) + i.text.length / 400;
  return found.sort((a, b) => v(a) - v(b)).slice(0, most);
}

/* ---- owners and shows, from two museums that publish them ---- */
export type Trail = { museum: string; title: string; maker: string; date: string; url: string; image: string | null; provenance: string[]; shows: string[]; credit: string | null };
export async function trails(name: string): Promise<Trail[]> {
  type C = { title: string; creation_date?: string; url: string; creditline?: string; creators?: { description: string }[]; provenance?: { description?: string; date?: string }[]; exhibitions?: { current?: { title?: string; opening_date?: string; description?: string }[] }; images?: { web?: { url: string } } };
  type A = { id: number; title: string; date_display?: string; artist_display?: string; provenance_text?: string; exhibition_history?: string; credit_line?: string; image_id?: string };
  const [c, a] = await Promise.all([
    ask<{ data?: C[] }>("https://openaccess-api.clevelandart.org/api/artworks/?limit=12&q=" + q(name)),
    ask<{ data?: A[] }>("https://api.artic.edu/api/v1/artworks/search?limit=12&fields=id,title,date_display,artist_display,provenance_text,exhibition_history,credit_line,image_id&q=" + q(name)),
  ]);
  const bare = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return [
    ...(c?.data ?? []).map((x): Trail => ({ museum: "Cleveland Museum of Art", title: x.title, maker: x.creators?.map((m) => m.description).join("; ") ?? "", date: x.creation_date ?? "", url: x.url, image: x.images?.web?.url ?? null,
      provenance: (x.provenance ?? []).map((p) => [bare(p.description ?? ""), p.date].filter(Boolean).join(", ")).filter(Boolean),
      shows: (x.exhibitions?.current ?? []).map((e) => bare(e.description || [e.title, e.opening_date?.slice(0, 4)].filter(Boolean).join(", "))).filter(Boolean), credit: x.creditline ?? null })),
    ...(a?.data ?? []).map((x): Trail => ({ museum: "Art Institute of Chicago", title: x.title, maker: (x.artist_display ?? "").split("\n")[0], date: x.date_display ?? "", url: "https://www.artic.edu/artworks/" + x.id,
      image: x.image_id ? "https://www.artic.edu/iiif/2/" + x.image_id + "/full/400,/0/default.jpg" : null,
      provenance: bare(x.provenance_text ?? "").split(/;\s+/).filter((s) => s.length > 3), shows: (x.exhibition_history ?? "").split(/\n+/).map(bare).filter((s) => s.length > 6), credit: x.credit_line ?? null })),
  ];
}

/* ---- film, sound and text ---- */
/* Anyone can upload to the Internet Archive and call it free, so only
   collections that somebody looks after are searched: industrial and home films
   (Prelinger), silent film, volunteers reading aloud (LibriVox), labels that
   give their music away, and Project Gutenberg. */
const KEPT = { video: "collection:(prelinger OR silent_films)", sound: "collection:(librivoxaudio OR netlabels OR musopen)", text: "collection:gutenberg" };
export async function media(words: string, kind: Media["kind"], most = 6): Promise<(Media & { about: string })[]> {
  const type = { video: "movies", sound: "audio", text: "texts" }[kind], w = "(" + words.trim().split(/\s+/).slice(0, 3).join(" AND ") + ")";
  const u = "https://archive.org/advancedsearch.php?output=json&rows=" + most * 2 + "&sort[]=" + q("downloads desc") + ["identifier", "title", "creator", "year", "licenseurl", "description"].map((f) => "&fl[]=" + f).join("")
    + "&q=" + q("(title:" + w + " OR subject:" + w + " OR description:" + w + ") AND mediatype:" + type + " AND " + KEPT[kind] + (kind === "text" ? "" : " AND licenseurl:*"));
  type D = { identifier: string; title?: string; creator?: string | string[]; year?: string; licenseurl?: string; description?: string | string[] };
  const j = await ask<{ response?: { docs?: D[] } }>(u, 15_000), seen = new Set<string>();
  return (j?.response?.docs ?? []).filter((d) => d.title && (kind === "text" || /^https?:\/\/creativecommons\.org/.test(d.licenseurl ?? "")) && !seen.has(fold(d.title)) && !!seen.add(fold(d.title))).slice(0, most).map((d) => ({
    kind, title: String(d.title), by: (Array.isArray(d.creator) ? d.creator[0] : d.creator)?.replace(/^(?:n\/a|unknown)$/i, "") || undefined, year: d.year ? String(d.year) : undefined, url: "https://archive.org/details/" + d.identifier, embed: "https://archive.org/embed/" + d.identifier,
    licence: kind === "text" ? "public domain in the US" : /publicdomain/.test(d.licenseurl!) ? "public domain" : "CC " + (d.licenseurl!.match(/licenses\/([\w-]+)/)?.[1] ?? "").toUpperCase(),
    about: String(Array.isArray(d.description) ? d.description[0] : d.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220),
  }));
}
