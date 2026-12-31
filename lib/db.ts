import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { IS_HOSTED_DEMO, IS_PUBLIC_ARCHIVE } from "./runtime";

export const ROOT = IS_PUBLIC_ARCHIVE
  ? process.cwd()
  : process.env.ATLAS_DATA_DIR
    ? path.resolve(process.env.ATLAS_DATA_DIR)
    : IS_HOSTED_DEMO
      ? path.join(os.tmpdir(), "image-archivist")
      : process.cwd();
export const LIBRARY_DIR = path.join(ROOT, "library");
export const THUMB_DIR = path.join(ROOT, ".cache", "thumbs");
export const DB_PATH = IS_PUBLIC_ARCHIVE
  ? path.join(process.cwd(), "data", "atlas-public.db")
  : path.join(ROOT, "atlas.db");

let _db: DatabaseSync | null = null;

/**
 * One connection per process. Next dev reloads modules, so the instance is
 * parked on globalThis: a second DatabaseSync against the same file would
 * otherwise fight the first for the write lock on every hot reload.
 */
export function db(): DatabaseSync {
  if (IS_HOSTED_DEMO) {
    throw new Error("SQLite is disabled in the hosted read-only demo");
  }
  const g = globalThis as unknown as { __atlasDb?: DatabaseSync };
  if (g.__atlasDb) return g.__atlasDb;
  if (_db) return _db;

  if (IS_PUBLIC_ARCHIVE) {
    if (!fs.existsSync(DB_PATH)) {
      throw new Error("The bundled public archive database is missing");
    }
    const conn = new DatabaseSync(DB_PATH, { readOnly: true });
    conn.exec("PRAGMA query_only = ON");
    _db = conn;
    g.__atlasDb = conn;
    return conn;
  }

  for (const d of [ROOT, LIBRARY_DIR, THUMB_DIR]) fs.mkdirSync(d, { recursive: true });
  const conn = new DatabaseSync(DB_PATH);
  conn.exec("PRAGMA journal_mode = WAL");
  conn.exec("PRAGMA foreign_keys = ON");
  migrate(conn);
  _db = conn;
  g.__atlasDb = conn;
  return conn;
}

function migrate(conn: DatabaseSync) {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS collections (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      parent_id    INTEGER REFERENCES collections(id) ON DELETE CASCADE,
      slug         TEXT NOT NULL,
      note         TEXT,
      created_at   INTEGER NOT NULL,
      UNIQUE(parent_id, slug)
    );

    CREATE TABLE IF NOT EXISTS images (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      -- path inside the managed library, relative to LIBRARY_DIR
      rel_path      TEXT NOT NULL UNIQUE,
      filename      TEXT NOT NULL,
      -- where it was copied FROM, kept so re-ingest can skip and so the
      -- original is always traceable. Originals are never modified.
      source_path   TEXT,
      sha256        TEXT NOT NULL,
      bytes         INTEGER NOT NULL,
      width         INTEGER,
      height        INTEGER,
      format        TEXT,
      -- 64-bit DCT perceptual hash as a 16-char hex string
      phash         TEXT,
      -- 27-bin (3x3x3) RGB histogram, JSON array of floats, L1-normalised
      histogram     TEXT,
      palette       TEXT,   -- JSON: [{hex,r,g,b,pct}]
      dominant_hex  TEXT,
      -- mean luminance 0..1 and colorfulness, for sorting/filtering
      luma          REAL,
      chroma        REAL,
      -- ComfyUI / EXIF sidecar data lifted out of the PNG text chunks
      gen_meta      TEXT,
      prompt_text   TEXT,
      ai_title      TEXT,
      ai_description TEXT,
      ai_analysis   TEXT,   -- JSON: full structured vision response
      ai_model      TEXT,
      ai_at         INTEGER,
      rating        INTEGER NOT NULL DEFAULT 0,   -- 0..5, your cull signal
      flagged       INTEGER NOT NULL DEFAULT 0,   -- 1 = keep/hero, -1 = reject
      note          TEXT,
      created_at    INTEGER NOT NULL,
      mtime         INTEGER
    );

    CREATE TABLE IF NOT EXISTS tags (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      name   TEXT NOT NULL UNIQUE,
      kind   TEXT NOT NULL DEFAULT 'tag',  -- tag | subject | style | color | medium | mood
      color  TEXT
    );

    CREATE TABLE IF NOT EXISTS image_tags (
      image_id INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      tag_id   INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      source   TEXT NOT NULL DEFAULT 'manual',  -- manual | ai
      weight   REAL NOT NULL DEFAULT 1,
      PRIMARY KEY (image_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS image_collections (
      image_id      INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      added_at      INTEGER NOT NULL,
      PRIMARY KEY (image_id, collection_id)
    );

    -- Obsidian-style explicit links: directed, annotated, and surfaced as
    -- backlinks on the far end.
    CREATE TABLE IF NOT EXISTS links (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id    INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      to_id      INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL DEFAULT 'relates',  -- relates | iteration | derives | contrast
      note       TEXT,
      created_at INTEGER NOT NULL,
      UNIQUE(from_id, to_id, kind)
    );

    -- Cached pairwise visual similarity so the graph does not recompute
    -- an O(n^2) sweep on every request.
    CREATE TABLE IF NOT EXISTS similarity (
      a_id     INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      b_id     INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      phash_d  INTEGER NOT NULL,   -- hamming distance 0..64
      color_d  REAL NOT NULL,      -- histogram distance 0..1
      score    REAL NOT NULL,      -- combined 0..1, higher = more alike
      PRIMARY KEY (a_id, b_id)
    );

    -- pairs the user has explicitly disconnected: derived wires
    -- (similarity / shared-keyterm) between them are never shown again
    CREATE TABLE IF NOT EXISTS edge_hides (
      a_id INTEGER NOT NULL,
      b_id INTEGER NOT NULL,
      PRIMARY KEY (a_id, b_id)
    );

    CREATE TABLE IF NOT EXISTS comparisons (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      a_id       INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      b_id       INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
      verdict    TEXT,
      body       TEXT,
      model      TEXT,
      created_at INTEGER NOT NULL
    );

    /* Outside sources this archive may look at, and the credentials for the
       ones that need them.

       Tokens live here rather than in the browser for the obvious reason: a
       page that stashed a bearer token in localStorage would be the one
       genuinely dangerous surface in the app. atlas.db is local, gitignored
       and never published -- the sanitising publisher does not carry this
       table -- so a token in it is exactly as exposed as the library itself.

       status: 'enabled' for a source that needs nothing, 'connected' once an
       account has authorised. Absent row means off. */
    CREATE TABLE IF NOT EXISTS connections (
      source        TEXT PRIMARY KEY,
      status        TEXT NOT NULL,
      account       TEXT,
      access_token  TEXT,
      refresh_token TEXT,
      expires_at    INTEGER,
      scopes        TEXT,
      connected_at  INTEGER NOT NULL,
      last_error    TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_img_phash    ON images(phash);

    /* The provenance ledger, PREMIS-shaped: every action that touches the
       archive is an event -- what happened, which agent did it, to which
       image, when, with what detail. The session ledger in the UI was
       always this list; it just evaporated with the tab. This one does not,
       which is what lets the archive prove its own history -- and it
       doubles as the corrections stream a future fine-tune trains on. */
    CREATE TABLE IF NOT EXISTS events (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      at       INTEGER NOT NULL,
      agent    TEXT NOT NULL,           -- 'archivist' | 'curator' | 'media manager' | 'registrar' | 'you' | 'system'
      action   TEXT NOT NULL,           -- 'ingest' | 'analyze' | 'tag' | 'file' | 'unfile' | 'delete' | 'export' | 'fixity-verify' | 'fixity-drift' | 'accept' | 'reject' | ...
      image_id INTEGER REFERENCES images(id) ON DELETE SET NULL,
      detail   TEXT                     -- small JSON: counts, names, evidence
    );
    /* what may be shown, where, and until when (File > Track permissions) */
    CREATE TABLE IF NOT EXISTS rights (
      image_id  INTEGER PRIMARY KEY REFERENCES images(id) ON DELETE CASCADE,
      status    TEXT NOT NULL,          -- 'open' | 'allowed' | 'ask' | 'no'
      licence   TEXT,
      holder    TEXT,
      place     TEXT,                   -- where it may be shown; null is anywhere
      until     TEXT,                   -- YYYY-MM-DD; null is no end date
      source    TEXT,
      at        INTEGER NOT NULL
    );
    /* each artist's public name record (Catalogue > Use shared artist records) */
    CREATE TABLE IF NOT EXISTS authorities (
      name TEXT PRIMARY KEY, qid TEXT NOT NULL, label TEXT NOT NULL, ulan TEXT, viaf TEXT, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_at    ON events(at);
    CREATE INDEX IF NOT EXISTS idx_events_image ON events(image_id);
  `);

  // additive columns (ALTER throws if the column exists; that is fine)
  for (const ddl of [
    "ALTER TABLE images ADD COLUMN ocr_text TEXT",   // local OCR pass
    "ALTER TABLE images ADD COLUMN local_at INTEGER", // local tagging marker
    "ALTER TABLE images ADD COLUMN ocr_refined INTEGER", // text-classification marker
    "ALTER TABLE images ADD COLUMN artist TEXT",          // identified creator
    "ALTER TABLE images ADD COLUMN artist_at INTEGER",    // identification marker
    // what the source said about itself on the probe that connected it
    "ALTER TABLE connections ADD COLUMN detail TEXT",
    "ALTER TABLE images ADD COLUMN alt_text TEXT",        // for someone who can't see it
    "ALTER TABLE images ADD COLUMN alt_long TEXT",
    "ALTER TABLE images ADD COLUMN credit_url TEXT",      // where a museum find came from
  ]) {
    try { conn.exec(ddl); } catch { /* already there */ }
  }

  conn.exec(`
    CREATE INDEX IF NOT EXISTS idx_img_sha      ON images(sha256);
    CREATE INDEX IF NOT EXISTS idx_img_rating   ON images(rating);
    CREATE INDEX IF NOT EXISTS idx_sim_a        ON similarity(a_id, score DESC);
    CREATE INDEX IF NOT EXISTS idx_sim_b        ON similarity(b_id, score DESC);
    CREATE INDEX IF NOT EXISTS idx_it_tag       ON image_tags(tag_id);
    CREATE INDEX IF NOT EXISTS idx_ic_coll      ON image_collections(collection_id);
    CREATE INDEX IF NOT EXISTS idx_links_from   ON links(from_id);
    CREATE INDEX IF NOT EXISTS idx_links_to     ON links(to_id);
  `);
}

export function now() {
  return Date.now();
}
