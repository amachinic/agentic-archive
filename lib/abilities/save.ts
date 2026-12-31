/*
  The writes. Each one is a press in the full build: an ability only ever
  proposes. Everything written here is in the ledger, by whom and why.
*/
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import dns from "node:dns/promises";
import net from "node:net";
import { db, now } from "../db";
import { ensureCollection, ingestFile } from "../ingest";
import { recordEvent } from "../events";
import { TAXONOMY } from "../taxonomy";
import type { Candidate } from "../sources";
import { forget } from "./records";

const str = (v: unknown, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const ids = (v: unknown) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 1200);
const rows = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 1200) as Record<string, unknown>[];
const im = (n: number) => n + " image" + (n === 1 ? "" : "s");

function tag(name: string, kind: string): number {
  const c = db(), n = name.toLowerCase();
  c.prepare("INSERT OR IGNORE INTO tags (name, kind) VALUES (?, ?)").run(n, kind);
  return (c.prepare("SELECT id FROM tags WHERE name = ?").get(n) as { id: number }).id;
}

/* a find's file comes from an address the page sent, so it may only ever be a
   public web address: never this computer or the network it is on */
async function fetchFind(raw: string): Promise<{ body: Buffer; ext: string }> {
  let url = raw.startsWith("/api/sources/thumb?url=") ? decodeURIComponent(raw.split("url=")[1]) : raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || u.username) throw new Error("the source’s address isn’t a public one");
    for (const { address: a } of await dns.lookup(u.hostname, { all: true }))
      if (net.isIPv4(a) ? /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(a) : /^(?:::1?$|f[cd]|fe[89ab]|::ffff:)/i.test(a)) throw new Error("the source’s address isn’t a public one");
    const r = await fetch(u, { redirect: "manual", headers: { "User-Agent": "ImageArchiveClient/1.0 (research tool)", "AIC-User-Agent": "ImageArchiveClient/1.0", Accept: "image/*" }, signal: AbortSignal.timeout(45_000) });
    const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (to) { url = new URL(to, u).href; continue; }
    if (!r.ok) throw new Error("the source answered " + r.status);
    const type = r.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) throw new Error("the source sent something that isn’t an image");
    if (Number(r.headers.get("content-length") ?? 0) > 80e6) throw new Error("the file is over 80 MB");
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > 80e6) throw new Error("the file is over 80 MB");
    return { body, ext: "." + (type.match(/image\/(jpeg|png|webp|gif|tiff|avif)/)?.[1] ?? "jpeg").replace("jpeg", "jpg") };
  }
  throw new Error("the source kept redirecting");
}
async function acquire(finds: Record<string, unknown>[]) {
  const c = db(), added: number[] = [], failed: string[] = [], dir = await fsp.mkdtemp(path.join(os.tmpdir(), "atlas-find-")), folder = ensureCollection("From museums");
  let already = 0;
  try {
    for (const raw of finds.slice(0, 40)) {
      const f = raw as unknown as Candidate, title = str(f.title, 200) || "Untitled";
      if (!f.keepable || !f.fullUrl) { failed.push(title + ": its licence doesn’t allow a copy"); continue; }
      try {
        const { body, ext } = await fetchFind(String(f.fullUrl)), at = path.join(dir, (str(f.source, 20) + "-" + str(f.remoteId, 60) + " " + title).replace(/[^\p{L}\p{N} ._-]+/gu, "").slice(0, 90).trim() + ext);
        await fsp.writeFile(at, body);
        const r = await ingestFile(at, folder);
        if (r.status !== "added") { already++; continue; }
        const page = /^https:\/\//.test(f.pageUrl ?? "") ? f.pageUrl : null, maker = str(f.creator, 160);
        c.prepare("UPDATE images SET ai_title = ?, artist = ?, credit_url = ?, source_path = ?, note = ? WHERE id = ?").run(title, maker || null, page, page ?? String(f.fullUrl), [maker, f.licence, page].filter(Boolean).join(" · "), r.id);
        c.prepare("INSERT OR REPLACE INTO rights (image_id, status, licence, holder, place, until, source, at) VALUES (?, 'open', ?, NULL, NULL, NULL, ?, ?)").run(r.id, str(f.licence, 80) || null, page, now());
        const name = maker.replace(/\s*\([^)]*\)\s*/g, " ").split(/[;\n]/)[0].trim();
        if (name && name.length < 60 && !/unknown|anonym/i.test(name)) c.prepare("INSERT OR IGNORE INTO image_tags (image_id, tag_id, source) VALUES (?, ?, 'museum')").run(r.id, tag(name, "artist"));
        recordEvent("media manager", "acquire", { filename: title, source: f.source, licence: f.licence, url: page }, r.id);
        added.push(r.id);
      } catch (e) { failed.push(title + ": " + (e instanceof Error ? e.message : "it failed")); }
    }
  } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  return { ids: added, say: ((added.length ? "Added " + im(added.length) + " to “From museums”, with licence and source." : already ? "" : "Nothing was added.") + (already ? " " + im(already) + (already === 1 ? " was" : " were") + " already here." : "") + (failed.length ? " Not added: " + failed.slice(0, 3).join("; ") + (failed.length > 3 ? "; and " + (failed.length - 3) + " more" : "") + "." : "")).trim() };
}

export async function save(op: string, data: Record<string, unknown>): Promise<{ say: string; ids?: number[]; undo?: string }> {
  const c = db(), at = now();
  const done = (x: { say: string; ids?: number[] }) => { forget(); return x; };
  switch (op) {
    case "alt": {
      const set = c.prepare("UPDATE images SET alt_text = ?, alt_long = ? WHERE id = ?"); let n = 0;
      for (const r of rows(data.rows)) if (str(r.alt)) n += Number(set.run(str(r.alt, 200), str(r.long, 900) || null, Number(r.id)).changes);
      recordEvent("archivist", "alt-text", { count: n }); return done({ say: "Saved alt text for " + im(n) + "." });
    }
    case "term": {
      const name = str(data.name, 40).toLowerCase(), kind = str(data.kind, 20);
      if (!name || !TAXONOMY[kind]) throw new Error("that is not a keyterm");
      const t = tag(name, kind), add = c.prepare("INSERT OR IGNORE INTO image_tags (image_id, tag_id, source) VALUES (?, ?, 'manual')"); let n = 0;
      for (const i of ids(data.ids)) if (c.prepare("SELECT 1 FROM images WHERE id = ?").get(i)) n += Number(add.run(i, t).changes);
      recordEvent("you", "term-add", { name, kind, count: n }); return done({ say: "“" + name + "” is a keyterm now, on " + im(n) + "." });
    }
    case "authority": {
      const put = c.prepare("INSERT INTO authorities (name, qid, label, ulan, viaf, at) VALUES (?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET qid = excluded.qid, label = excluded.label, ulan = excluded.ulan, viaf = excluded.viaf, at = excluded.at"); let n = 0;
      for (const r of rows(data.rows)) if (str(r.name) && /^Q\d+$/.test(str(r.qid))) { put.run(str(r.name), str(r.qid), str(r.label), str(r.ulan) || null, str(r.viaf) || null, at); n++; }
      recordEvent("archivist", "authority-link", { count: n }); return done({ say: "Linked " + n + " name" + (n === 1 ? "" : "s") + " to a public record." });
    }
    case "merge": {
      const from = c.prepare("SELECT id FROM tags WHERE name = ? AND kind = 'artist'").get(str(data.from)) as { id: number } | undefined, to = str(data.to);
      if (!from || !to || to === data.from) throw new Error("those names can’t be merged");
      const t = tag(to, "artist"), n = (c.prepare("SELECT COUNT(*) n FROM image_tags WHERE tag_id = ?").get(from.id) as { n: number }).n;
      c.prepare("UPDATE OR IGNORE image_tags SET tag_id = ? WHERE tag_id = ?").run(t, from.id);
      c.prepare("DELETE FROM image_tags WHERE tag_id = ?").run(from.id); c.prepare("DELETE FROM tags WHERE id = ?").run(from.id);
      c.prepare("UPDATE images SET artist = ? WHERE artist = ? COLLATE NOCASE").run(to, str(data.from));
      recordEvent("you", "merge-artist", { name: str(data.from) + " → " + to, count: n }); return done({ say: im(n) + (n === 1 ? " is" : " are") + " filed under one spelling now." });
    }
    case "artist": {
      const id = Number(data.id), name = str(data.name, 80); if (!name || !c.prepare("SELECT 1 FROM images WHERE id = ?").get(id)) throw new Error("that image isn’t here");
      c.prepare("DELETE FROM image_tags WHERE image_id = ? AND tag_id IN (SELECT id FROM tags WHERE kind = 'artist')").run(id);
      c.prepare("INSERT OR IGNORE INTO image_tags (image_id, tag_id, source) VALUES (?, ?, 'manual')").run(id, tag(name, "artist")); c.prepare("UPDATE images SET artist = ? WHERE id = ?").run(name, id);
      recordEvent("you", "attribute", { name }, id); return done({ say: "Filed under " + name + ".", ids: [id] });
    }
    case "links": {
      const put = c.prepare("INSERT OR IGNORE INTO links (from_id, to_id, kind, note, created_at) VALUES (?,?,?,?,?)"); let n = 0;
      for (const r of rows(data.rows)) { const [a, b] = ids([r.a, r.b]); if (a && b && a !== b && ["relates", "iteration", "derives"].includes(str(r.kind)) && !c.prepare("SELECT 1 FROM links WHERE from_id = ? AND to_id = ?").get(b, a)) n += Number(put.run(a, b, str(r.kind), str(r.note, 200), at).changes); }
      recordEvent("archivist", "link", { count: n }); return done({ say: n ? n + " link" + (n === 1 ? "" : "s") + " added." : "They were linked already." });
    }
    case "file": {
      const name = str(data.name, 60), folder = ensureCollection(name), put = c.prepare("INSERT OR IGNORE INTO image_collections (image_id, collection_id, added_at) VALUES (?,?,?)"); let n = 0;
      for (const i of ids(data.ids)) if (c.prepare("SELECT 1 FROM images WHERE id = ?").get(i)) n += Number(put.run(i, folder, at).changes);
      recordEvent("you", "accept", { proposal: name, filed: n }); recordEvent("media manager", "file", { collection: name, collectionId: folder, filed: n }); return done({ say: "Filed " + im(n) + " in " + name + "." });
    }
    case "rights": {
      const status = str(data.status), until = str(data.until), list = ids(data.ids); if (!["open", "allowed", "ask", "no"].includes(status) || (until && !/^\d{4}-\d\d-\d\d$/.test(until))) throw new Error("that permission can’t be read");
      const put = c.prepare("INSERT INTO rights (image_id, status, licence, holder, place, until, source, at) VALUES (?,?,NULL,NULL,?,?,'you',?) ON CONFLICT(image_id) DO UPDATE SET status = excluded.status, place = excluded.place, until = excluded.until, source = 'you', at = excluded.at"); let n = 0;
      for (const i of list) if (c.prepare("SELECT 1 FROM images WHERE id = ?").get(i)) n += Number(put.run(i, status, str(data.place, 80) || null, until || null, at).changes);
      recordEvent("you", "rights", { name: status + (until ? " until " + until : ""), count: n }); return done({ say: "Recorded for " + im(n) + (until ? ", until " + until : "") + "." });
    }
    case "reject": { const list = ids(data.ids).slice(0, 200); recordEvent("you", "reject", { name: str(data.name, 60), ids: list }); return { say: "Noted." }; }
    case "acquire": return done(await acquire(rows(data.finds)));
  }
  throw new Error("Atlas doesn’t know how to save that");
}
