/*
  A piece, small enough to be a link. /show reads it from the address, so a
  page needs no storage: whoever has the link has the page. Only words, image
  numbers and measurements go in, never markup.
*/
import type { Block, Piece } from "./types";

type Bytes = Uint8Array<ArrayBuffer>;
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const un64 = (s: string): Bytes => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/")), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const LIMIT = 400_000;
async function through(data: Bytes, t: GenericTransformStream): Promise<Bytes> {
  const r = new Blob([data]).stream().pipeThrough(t as ReadableWritablePair<Bytes, Bytes>).getReader(), out: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > LIMIT) throw new Error("too large"); out.push(value); }
  const all = new Uint8Array(n); let at = 0; for (const p of out) { all.set(p, at); at += p.length; } return all;
}
export async function pack(p: Piece, titleOf?: (id: number) => string): Promise<string> {
  const { ability, title, lead, ids, ordered, note } = p;
  /* the page can’t look a title up, so it carries them */
  const blocks = p.blocks.map((b): Block => (b.is === "works" && titleOf ? { ...b, items: b.items.map((i) => ({ ...i, label: i.label ?? titleOf(i.id) })) } : b));
  return b64(await through(new TextEncoder().encode(JSON.stringify({ ability, title, lead, blocks: blocks.filter((b) => b.is !== "choose"), ids, ordered, note })) as Bytes, new CompressionStream("deflate-raw")));
}
const s = (v: unknown, n = 4000) => (typeof v === "string" ? v.slice(0, n) : typeof v === "number" ? String(v) : "");
const id = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const num = (v: unknown, hi = 5000) => Math.max(0, Math.min(hi, Number(v) || 0));
const link = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s"'<>]+$/.test(v) ? v.slice(0, 600) : undefined);
const arr = (v: unknown, n = 200) => (Array.isArray(v) ? v.slice(0, n) : []) as Record<string, unknown>[];
const film = (v: unknown) => { const u = link(v); return u && u.startsWith("https://archive.org/embed/") ? u : undefined; };
/* the address is written by whoever made the link, so everything in it is checked again */
function block(b: Record<string, unknown>): Block | null {
  const head = s(b.head, 160) || undefined;
  switch (b.is) {
    case "text": return { is: "text", head, text: s(b.text, 12_000) };
    case "points": return { is: "points", head, items: arr(b.items).map((i) => ({ text: s(i.text, 700), sub: s(i.sub, 900) || undefined, ids: (Array.isArray(i.ids) ? i.ids : []).map(id).filter(Boolean).slice(0, 12), url: link(i.url) })) };
    case "works": return { is: "works", head, items: arr(b.items).map((i) => ({ id: id(i.id), label: s(i.label, 300) || undefined, text: s(i.text, 1200) || undefined, big: i.big === true })).filter((i) => i.id) };
    case "table": return { is: "table", head, cols: (Array.isArray(b.cols) ? b.cols : []).slice(0, 8).map((c) => s(c, 80)), rows: (Array.isArray(b.rows) ? b.rows : []).slice(0, 300).map((r) => (Array.isArray(r) ? r : []).slice(0, 8).map((c: unknown) => s(c, 300))) };
    case "refs": return { is: "refs", head, items: arr(b.items, 400).map((i) => ({ text: s(i.text, 700), url: link(i.url) })) };
    case "wall": return { is: "wall", head, walls: arr(b.walls, 12).map((w) => ({ width: num(w.width) || 720, height: num(w.height) || 320, items: arr(w.items, 60).map((i) => ({ id: id(i.id), x: num(i.x), y: num(i.y), w: num(i.w), h: num(i.h) })).filter((i) => i.id) })) };
    case "ties": return { is: "ties", head, people: arr(b.people, 120).map((p) => ({ name: s(p.name, 120), here: num(p.here) })), ties: arr(b.ties, 160).map((t) => ({ from: s(t.from, 120), to: s(t.to, 120), how: s(t.how, 40) })) };
    case "media": return { is: "media", head, items: arr(b.items, 12).flatMap((m) => { const url = link(m.url); return url ? [{ kind: m.kind === "sound" ? "sound" as const : m.kind === "text" ? "text" as const : "video" as const, title: s(m.title, 300), by: s(m.by, 160) || undefined, year: s(m.year, 12) || undefined, url, embed: film(m.embed), licence: s(m.licence, 60), why: s(m.why, 200) || undefined }] : []; }) };
    default: return null; // finds and choices belong to the chat
  }
}
export async function unpack(code: string): Promise<Piece | null> {
  try {
    if (code.length > 60_000) return null;
    const j = JSON.parse(new TextDecoder().decode(await through(un64(code), new DecompressionStream("deflate-raw")))) as Record<string, unknown>;
    return { ability: s(j.ability, 30), title: s(j.title, 200) || "Untitled", lead: s(j.lead, 900), blocks: arr(j.blocks, 60).map(block).filter((b): b is Block => !!b), acts: [], ids: (Array.isArray(j.ids) ? j.ids : []).map(id).filter(Boolean).slice(0, 200), ordered: j.ordered === true, note: s(j.note, 900) || undefined };
  } catch { return null; }
}
