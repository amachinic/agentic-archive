/*
  Every write an ability can offer, on a throwaway copy of the archive: what is
  written, what the ledger says, and what must be refused. It brings in one
  real museum image, so it needs the internet.
    npx tsx scripts/abilities-save-test.ts
*/
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-save-test-"));
process.env.ATLAS_DATA_DIR = dir; delete process.env.ATLAS_ARCHIVE_MODE; delete process.env.VERCEL; delete process.env.ATLAS_DEMO;
fs.copyFileSync("data/atlas-public.db", path.join(dir, "atlas.db"));
let bad = 0; const ok = (n: string, pass: boolean, d?: unknown) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
(async () => {
  const { db, DB_PATH, LIBRARY_DIR } = await import("../lib/db"), { save } = await import("../lib/abilities/save"), { runAbility } = await import("../lib/abilities/run");
  if (!DB_PATH.startsWith(dir)) throw new Error("not the throwaway copy: " + DB_PATH);
  const c = db(), one = (q: string, ...a: (string | number)[]) => c.prepare(q).get(...a) as Record<string, unknown> | undefined, n = (q: string, ...a: (string | number)[]) => Number(one(q, ...a)?.n);
  const events = () => n("SELECT COUNT(*) n FROM events"), refuses = async (what: string, op: string, data: Record<string, unknown>) => { const e = events(); let said = ""; try { await save(op, data); } catch (x) { said = (x as Error).message; } ok(what, !!said && events() === e, said); };
  const go = (id: string, args = {}, field: number[] = [], table: unknown[] = []) => runAbility(id, { field, narrowed: field.length > 0, open: null, table: table as never[], sources: ["met", "artic", "cleveland"] as never[], args, readOnly: false, steps: [] });
  const wrote = async (what: string, op: string, data: Record<string, unknown>, check: () => boolean) => { const e = events(), r = await save(op, data); ok(what + " · “" + r.say + "”", check() && events() > e, r); return r; };

  await wrote("alt text", "alt", { rows: [{ id: 2, alt: "A bronze man holds his head.", long: "Both hands cover his skull." }] }, () => one("SELECT alt_text a FROM images WHERE id = 2")?.a === "A bronze man holds his head.");
  await wrote("a new keyterm", "term", { name: "Dance", kind: "subject", ids: [2, 40, 999999] }, () => n("SELECT COUNT(*) n FROM image_tags t JOIN tags g ON g.id = t.tag_id WHERE g.name = 'dance' AND g.kind = 'subject'") === 2);
  await refuses("a keyterm in no category is refused", "term", { name: "x", kind: "nonsense", ids: [2] });
  await wrote("artist records", "authority", { rows: [{ name: "auguste rodin", qid: "Q30755", label: "Auguste Rodin", ulan: "500016619" }, { name: "x", qid: "'; DROP TABLE images" }] }, () => n("SELECT COUNT(*) n FROM authorities") === 1);
  const two = n("SELECT COUNT(*) n FROM image_tags t JOIN tags g ON g.id = t.tag_id WHERE g.name IN ('guenther kieser','günther kieser') AND g.kind = 'artist'"), both = n("SELECT COUNT(*) n FROM (SELECT image_id FROM image_tags t JOIN tags g ON g.id = t.tag_id WHERE g.name IN ('guenther kieser','günther kieser') GROUP BY image_id HAVING COUNT(*) > 1)");
  await wrote("one spelling", "merge", { from: "guenther kieser", to: "günther kieser" }, () => !one("SELECT 1 FROM tags WHERE name = 'guenther kieser'") && n("SELECT COUNT(*) n FROM image_tags t JOIN tags g ON g.id = t.tag_id WHERE g.name = 'günther kieser'") === two - both);
  await refuses("a merge with a name that isn’t here is refused", "merge", { from: "nobody at all", to: "günther kieser" });
  await wrote("a maker settled", "artist", { id: 40, name: "joseph kosuth" }, () => one("SELECT g.name x FROM image_tags t JOIN tags g ON g.id = t.tag_id WHERE t.image_id = 40 AND g.kind = 'artist'")?.x === "joseph kosuth");
  const rel = await go("relate"), act = rel.piece!.acts.find((a) => a.do === "save"); if (act?.do === "save") await wrote("related works linked", act.op, act.data, () => n("SELECT COUNT(*) n FROM links WHERE note IS NOT NULL") > 10); else ok("relate offers to save", false);
  await wrote("filed in a folder", "file", { name: "Sculpture", ids: [2, 44] }, () => n("SELECT COUNT(*) n FROM image_collections ic JOIN collections k ON k.id = ic.collection_id WHERE k.name = 'Sculpture'") === 2);
  await wrote("a permission with an end", "rights", { status: "allowed", until: "2027-06-30", where: "", ids: [2, 40] }, () => one("SELECT until u FROM rights WHERE image_id = 2")?.u === "2027-06-30");
  await wrote("not to be shown", "rights", { status: "no", ids: [44] }, () => one("SELECT status s FROM rights WHERE image_id = 44")?.s === "no");
  await refuses("a date that isn’t one is refused", "rights", { status: "allowed", until: "next week", ids: [2] });
  const pg = await go("publish", {}, [2, 40, 44]); ok("a page leaves out what may not be shown", !pg.ids!.includes(44) && pg.ids!.length === 2, pg.ids);
  await wrote("a no is kept", "reject", { name: "A folder", ids: [5, 16] }, () => true);
  const eye = await go("taste", { keep: [2, 46, 49, 58], pass: [51] }); ok("and Atlas learns from it", /passed on/.test(eye.piece!.lead) && /3 you passed on/.test(eye.piece!.lead), eye.piece!.lead);
  const pl = await go("place", {}, [46]); ok("where does it go? · “" + pl.reply.split("\n")[0] + "”", pl.steps.length > 0 && !/public copy/.test(pl.reply), pl);

  const { enable } = await import("../lib/connections"); for (const id of ["met", "artic", "cleveland"] as const) enable(id, null, "test");
  /* one real find, and addresses it must never fetch */
  const find = await go("fillgap", { topic: "woodcut" }), keep = find.finds?.items.filter((i) => i.keepable && i.fullUrl) ?? []; ok("a museum has something free to keep", keep.length > 0, find.reply);
  if (keep.length) {
    const had = n("SELECT COUNT(*) n FROM images"), r = await wrote("brought in", "acquire", { finds: [keep[0]] }, () => n("SELECT COUNT(*) n FROM images") === had + 1), id = r.ids![0], row = one("SELECT ai_title t, credit_url u, rel_path p FROM images WHERE id = ?", id)!;
    ok("with its title, its source and its licence", row.t === keep[0].title.slice(0, 200) && row.u === keep[0].pageUrl && one("SELECT licence l FROM rights WHERE image_id = ?", id)?.l === keep[0].licence, [row, keep[0]]); ok("the file is in the library", fs.statSync(path.join(LIBRARY_DIR, String(row.p))).size > 5000);
    const again = await save("acquire", { finds: [keep[0]] }); ok("the same one twice is noticed · “" + again.say + "”", n("SELECT COUNT(*) n FROM images") === had + 1);
    c.exec("PRAGMA foreign_keys = OFF"); c.prepare("DELETE FROM images WHERE id NOT IN (?, 2)").run(id);
    const fx = await go("fixity"); ok("fixity reads real files · “" + fx.reply.split("\n")[0] + "”", /1 missing/.test(fx.reply) && /1 file is exactly/.test(fx.reply), fx.reply);
    fs.appendFileSync(path.join(LIBRARY_DIR, String(row.p)), "x"); const hurt = await go("fixity"); ok("and notices one that changed", /1 missing and 1 changed/.test(hurt.reply), hurt.reply);
    for (const url of ["http://images.metmuseum.org/a.jpg", "https://127.0.0.1/a.jpg", "https://localhost/a.jpg", "https://169.254.169.254/latest/meta-data", "https://[::1]/a.jpg", "https://user:pw@example.com/a.jpg", "https://example.com:8443/a.jpg", "file:///etc/passwd"]) { const x = await save("acquire", { finds: [{ ...keep[0], remoteId: "z", fullUrl: url }] }); ok("won’t fetch " + url, !x.ids?.length && /Not added/.test(x.say), x.say); }
    const no = await save("acquire", { finds: [{ ...keep[0], keepable: false }] }); ok("or one whose licence says no", !no.ids?.length);
  }
  await refuses("an unknown write is refused", "drop", {});
  c.close(); fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
