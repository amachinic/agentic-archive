/*
  Are.na, as it is built: nobody tags a picture there. People save it into
  channels, and one picture can sit in many. So a channel is the tag, and the
  way around is picture, channel, neighbouring channel.

  Measured 2 January 2027, with no account:
    /v2/search/channels            channels by name, 100 at a time (v2 is to be retired)
    /v3/channels/{slug}/contents   100 items in one request
    /v3/channels/{slug}/connections  the channels a channel was saved into
    /v3/blocks/{id}/connections    every channel that holds one picture
    /v3/search                     Premium accounts only
  A guest may make 30 reads a minute, and copying in bulk is against their
  terms. So this reads what was asked for, keeps it ten minutes, and never
  crawls.
*/
import type { Candidate } from "./sources";

const API = "https://api.are.na";
export class ArenaError extends Error {}
export type Channel = { slug: string; title: string; count: number; owner: string; about: string; url: string };
type Img = { src?: string; small?: { src?: string }; display?: { url?: string }; thumb?: { url?: string } };
type Raw = { id: number; type?: string; class?: string; slug?: string; title?: string | null; generated_title?: string | null; image?: Img | null; length?: number; counts?: { contents?: number };
  description?: { plain?: string } | string | null; metadata?: { description?: string } | null; owner?: { name?: string; slug?: string } | null; user?: { username?: string; name?: string; slug?: string } | null; "nsfw?"?: boolean; state?: string };

const kept = new Map<string, { at: number; got: Promise<unknown> }>(), KEEP = 10 * 60_000;
async function ask<T>(path: string): Promise<T> {
  const was = kept.get(path); if (was && Date.now() - was.at < KEEP) return was.got as Promise<T>;
  const token = process.env.ATLAS_ARENA_TOKEN?.trim();
  const got = (async () => {
    for (let go = 0; ; go++) {
      const r = await fetch(API + path, { headers: { Accept: "application/json", "User-Agent": "ImageArchiveClient/1.0 (research tool)", ...(token && path.startsWith("/v3") ? { Authorization: "Bearer " + token } : {}) }, signal: AbortSignal.timeout(9_000) }).catch(() => null);
      if (r?.ok) return (await r.json()) as T;
      if (r?.status === 429) throw new ArenaError("Are.na allows 30 looks a minute and they are used up; try again shortly");
      if (r?.status === 404) throw new ArenaError("no such channel, or it is private");
      if (go) throw new ArenaError(r ? "it answered " + r.status : "it did not answer in time");
    }
  })();
  kept.set(path, { at: Date.now(), got }); if (kept.size > 400) kept.delete(kept.keys().next().value!);
  got.catch(() => kept.delete(path)); return got;
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const channel = (c: Raw): Channel => ({ slug: c.slug!, title: flat(c.title || c.slug!), count: c.counts?.contents ?? c.length ?? 0, owner: c.owner?.name ?? c.user?.name ?? c.user?.username ?? "",
  about: flat((typeof c.description === "string" ? c.description : c.description?.plain) ?? c.metadata?.description ?? "").slice(0, 220), url: "https://www.are.na/" + (c.owner?.slug ?? c.user?.slug ?? "channel") + "/" + c.slug });
const item = (b: Raw, from: string): Candidate | null => {
  const thumb = b.image?.small?.src ?? b.image?.display?.url ?? b.image?.thumb?.url; if (!thumb) return null;
  return { source: "arena", remoteId: String(b.id), title: flat(b.title || b.generated_title || "Untitled"), creator: null,
    /* its page on Are.na, which names the original; the original's own address is often a bare file, or dead */
    pageUrl: "https://www.are.na/block/" + b.id, thumbUrl: thumb, fullUrl: null,
    /* Are.na records no rights, so nothing from it may be kept: it is a lead */
    licence: null, keepable: false, channel: from };
};

/** channels whose name holds these words, the fullest and nearest first; of is how many there are */
export async function findChannels(q: string): Promise<{ channels: Channel[]; of: number; held: number; exact: number }> {
  const get = (s: string) => ask<{ total_pages?: number; channels?: Raw[] }>("/v2/search/channels?per=100&q=" + encodeURIComponent(s)), d = await get(q), said = q.trim().split(/\s+/), words = said.map((w) => w.toLowerCase()).filter((w) => w.length > 2), found = [...(d.channels ?? [])];
  /* people name channels in a word or two, so a long request is tried shorter */
  if (found.length < 8 && said.length > 1) for (const r of await Promise.all([said.slice(0, -1), said.slice(1)].map((s) => get(s.join(" ")).catch(() => null)))) for (const c of r?.channels ?? []) if (!found.some((x) => x.slug === c.slug)) found.push(c);
  const all = found.filter((c) => c.slug && !c["nsfw?"] && (c.length ?? 0) >= 4).map(channel);
  const hits = (c: Channel) => { const t = plain(c.title); return words.filter((w) => t.includes(plain(w))).length / Math.max(1, words.length); };
  const near = (c: Channel, i: number) => { const t = " " + c.title.toLowerCase() + " "; return (hits(c) === 1 ? 10 : 0) + 2 * hits(c) + (t.trim() === q.toLowerCase() ? 0.3 : 0) + 1.4 * Math.min(1, Math.log10(c.count) / 3) - i / 150; };
  const channels = all.map((c, i) => ({ c, v: near(c, i) })).sort((a, b) => b.v - a.v).map((x) => x.c);
  return { channels, of: (d.total_pages ?? 1) > 1 ? (d.total_pages ?? 1) * 100 : channels.length, held: channels.reduce((n, c) => n + c.count, 0), exact: channels.filter((c) => hits(c) === 1).length };
}
/** one page of a channel, up to 100 items, its owner's order; only the pictures */
export async function inside(c: { slug: string; title?: string }, page = 1): Promise<{ items: Candidate[]; channels: Channel[]; more: boolean; total: number }> {
  const at = "/channels/" + encodeURIComponent(c.slug) + "/contents?per=100&page=" + page, name = c.title ?? c.slug;
  const d = await ask<{ data?: Raw[]; meta?: { has_more_pages?: boolean; total_count?: number } }>("/v3" + at).catch(async (e) => { if (/no such/.test(String(e))) throw e; const o = await ask<{ contents?: Raw[]; length?: number }>("/v2" + at); return { data: o.contents, meta: { has_more_pages: (o.contents ?? []).length === 100, total_count: o.length } }; });
  const rows = d.data ?? [];
  return { items: rows.map((b) => item(b, name)).filter((x) => !!x), channels: rows.filter((b) => (b.type ?? b.class) === "Channel" && b.slug).map(channel), more: !!d.meta?.has_more_pages, total: d.meta?.total_count ?? rows.length };
}
export const about = async (slug: string) => channel(await ask<Raw>("/v3/channels/" + encodeURIComponent(slug)));
/** the channels this channel, or this picture, was saved into */
const into = async (path: string) => { const d = await ask<{ data?: Raw[]; meta?: { total_count?: number } }>(path); return { channels: (d.data ?? []).filter((c) => c.slug).map(channel), of: d.meta?.total_count ?? 0 }; };
export const savedIn = (blockId: string) => into("/v3/blocks/" + encodeURIComponent(blockId) + "/connections?per=50");
/* neighbours: where its pictures were also saved says more than where the channel itself was */
export async function neighbours(slug: string, items: Candidate[]): Promise<{ channel: Channel; shared: number }[]> {
  const some = items.filter((_, i) => i % Math.max(1, Math.floor(items.length / 6)) === 0).slice(0, 6), got = await Promise.all([...some.map((b) => savedIn(b.remoteId).catch(() => null)), into("/v3/channels/" + encodeURIComponent(slug) + "/connections?per=24").catch(() => null)]), n = new Map<string, { channel: Channel; shared: number }>();
  got.forEach((g, i) => { for (const c of g?.channels ?? []) if (c.slug !== slug && c.count >= 8) { const was = n.get(c.slug) ?? { channel: c, shared: 0 }; was.shared += i < some.length ? 1 : 0; n.set(c.slug, was); } });
  return [...n.values()].sort((a, b) => b.shared - a.shared || Math.min(600, b.channel.count) - Math.min(600, a.channel.count));
}

const ROUND = 6, ROUNDS = 4;
/** pictures for some words: six channels at a time, one from each in turn, so no single person's taste fills the answer */
export async function pictures(q: string, limit: number, offset = 0): Promise<{ items: Candidate[]; total: number | null; exhausted: boolean }> {
  /* "channel/slug" is one channel, read on from where it stopped */
  const one = q.match(/^channel\/([\w-]+)$/)?.[1];
  if (one) { const c = await about(one), got: Candidate[] = []; let more = true, p = 1; for (; more && p <= 10 && got.length < offset + limit; p++) { const r = await inside(c, p); got.push(...r.items); more = r.more; } const items = got.slice(offset, offset + limit); return { items, total: c.count, exhausted: (!more || p > 10) && offset + items.length >= got.length }; }
  const { channels, held, exact } = await findChannels(q), out: Candidate[] = [], seen = new Set<string>(); let k = 0, failed: unknown = null, read = 0;
  /* channels that hold every word come first, and are never mixed with near misses */
  const turns = [channels.slice(0, exact), channels.slice(exact)].flatMap((g) => Array.from({ length: Math.ceil(g.length / ROUND) }, (_, i) => g.slice(i * ROUND, (i + 1) * ROUND))).slice(0, ROUNDS);
  for (; k < turns.length && out.length < offset + limit; k++) {
    const some = turns[k];
    const lanes = (await Promise.all(some.map((c) => inside(c).then((r) => { read++; return r.items; }).catch((e) => { failed = e; return [] as Candidate[]; }))));
    for (let i = 0; lanes.some((l) => i < l.length); i++) for (const l of lanes) if (l[i] && !seen.has(l[i].remoteId)) { seen.add(l[i].remoteId); out.push(l[i]); }
  }
  if (!read && failed) throw failed;
  const items = out.slice(offset, offset + limit), last = k >= turns.length;
  return { items, total: held || null, exhausted: last && offset + items.length >= out.length };
}
