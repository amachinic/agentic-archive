/*
  The abilities only the full build has, on a throwaway archive: describe, read
  the words, assign keyterms, read one image, compare two, find duplicates,
  make a folder and copy it to disk. Needs a model key in .env.local, or
  scripts/model-bridge.mjs running (it is used when the key is blank), and the
  internet for its pictures. Your own archive is never opened.
    npx tsx scripts/full-build-test.ts [code|model]     both halves when left out
*/
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import sharp from "sharp"; import { spawnSync } from "node:child_process";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-full-test-")); process.env.ATLAS_DATA_DIR = dir; process.env.USERPROFILE = dir; process.env.HOME = dir; delete process.env.ATLAS_ARCHIVE_MODE; delete process.env.VERCEL; delete process.env.ATLAS_DEMO;
for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
if (!process.env.GROQ_API_KEY && !process.env.OPENAI_API_KEY) {
  process.env.ATLAS_AGENT_PROVIDER = "openai"; process.env.ATLAS_VISION_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "bridge"; console.log("no key: the stand-in model answers");
  const real = globalThis.fetch; globalThis.fetch = ((u: RequestInfo | URL, o?: RequestInit) => real(String(u).startsWith("https://api.openai.com/") ? "http://localhost:4712/v1/chat/completions" : u, o)) as typeof fetch;
}
const part = process.argv[2] ?? "all", t0 = Date.now(), at = () => " " + ((Date.now() - t0) / 1000).toFixed(0) + "s";
let bad = 0; const ok = (n: string, pass: boolean, d?: unknown) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d).slice(0, 400))); };
const post = (body: unknown) => new Request("http://x/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
(async () => {
  const { db, DB_PATH } = await import("../lib/db"); if (!DB_PATH.startsWith(dir)) throw new Error("not the throwaway copy");
  const { ingestOne, rebuildSimilarity } = await import("../lib/ingest"), c = db(), src = path.join(dir, "in"); fs.mkdirSync(src);
  const get = async (id: number) => Buffer.from(await (await fetch("https://archivist-agent.vercel.app/api/img/" + id)).arrayBuffer());
  for (const id of [2, 7, 49, 214]) fs.writeFileSync(path.join(src, id + ".jpg"), await sharp(await get(id)).jpeg({ quality: 92 }).toBuffer());
  fs.writeFileSync(path.join(src, "7-again.jpg"), await sharp(path.join(src, "7.jpg")).jpeg({ quality: 60 }).toBuffer());
  /* known miss: this resize moves the shape print by 4 and the limit is 2, which is strict because the next step deletes */
  fs.writeFileSync(path.join(src, "2-small.jpg"), await sharp(path.join(src, "2.jpg")).resize({ width: 500 }).jpeg({ quality: 80 }).toBuffer());
  for (const f of ["2.jpg", "7.jpg", "49.jpg", "7-again.jpg", "2-small.jpg"]) await ingestOne(path.join(src, f), null); rebuildSimilarity();
  const rows = c.prepare("SELECT id, filename FROM images ORDER BY id").all() as { id: number; filename: string }[], id = (f: string) => rows.find((r) => r.filename === f)!.id; ok("five pictures are in", rows.length === 5, rows);
  const A = await import("../app/api/analyze/route"), D = await import("../app/api/dedupe/route"), X = await import("../app/api/export/route"), P = await import("../app/api/agent/apply/route");
  if (part !== "code") {
    const ask = async (b: unknown) => { const j = await (await A.POST(post(b))).json(); console.log("  answered at" + at() + "  " + JSON.stringify(j).slice(0, 1100)); return j; };
    const [, , pair] = await Promise.all([ask({ imageId: id("2.jpg"), retitle: true }), ask({ imageId: id("49.jpg"), retitle: true }), ask({ compare: [id("2.jpg"), id("7.jpg")] })]);
    const rec = (f: string) => c.prepare("SELECT ai_title, ai_description, ocr_text FROM images WHERE id = ?").get(id(f)) as { ai_title: string | null; ai_description: string | null; ocr_text: string | null };
    const terms = c.prepare("SELECT t.name FROM image_tags it JOIN tags t ON t.id = it.tag_id WHERE it.image_id = ?").all(id("2.jpg")) as { name: string }[];
    ok("title and description", !!rec("2.jpg").ai_title && (rec("2.jpg").ai_description ?? "").length > 20, rec("2.jpg")); ok("keyterms are filed", terms.length >= 5, terms); console.log("  " + terms.map((x) => x.name).join(", "));
    ok("compares two", !pair.error && JSON.stringify(pair).length > 200, pair);
  }
  if (part !== "model") {
    /* the words in a picture are read when it is filed, by Windows itself: no model */
    const shots = path.join(dir, "shots"); fs.mkdirSync(shots); await sharp(path.join(src, "214.jpg")).resize({ width: 1200 }).png().toFile(path.join(shots, "214.png"));
    const read = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(process.cwd(), "scripts", "ocr.ps1"), "-Dir", shots], { encoding: "utf8" }).stdout ?? ""; ok("reads the words in a picture", /stadt aachen/i.test(read), read); console.log("  " + read.trim().slice(0, 160));
    const dup = await (await D.GET()).json(), said = JSON.stringify(dup); ok("finds the same picture saved twice", said.includes("7-again"), dup); console.log("  a smaller copy of the other one: " + (said.includes("2-small") ? "found" : "missed (known)"));
    await D.POST(); const left = (c.prepare("SELECT filename FROM images").all() as { filename: string }[]).map((x) => x.filename); ok("removes the worse copy and keeps the better", left.includes("7.jpg") && !left.includes("7-again.jpg") && left.includes("2.jpg") && left.includes("49.jpg"), left);
    const fo = await (await P.POST(post({ name: "Hands", ids: [id("2.jpg"), id("7.jpg")], proposal: { name: "Hands", ids: [id("2.jpg"), id("7.jpg")] } }))).json(); const n = (c.prepare("SELECT COUNT(*) n FROM image_collections").get() as { n: number }).n; ok("makes a folder when accepted", n === 2, fo);
    const e = await (await X.POST(post({ ids: [id("2.jpg"), id("7.jpg")], name: "Hands" }))).json(), files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /Exports/.test(f) && /\.jpg$/.test(f)); ok("copies it to disk as real files", files.length === 2, [e, files]);
  }
  c.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
