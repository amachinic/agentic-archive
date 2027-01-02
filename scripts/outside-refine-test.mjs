/*
  Refining an outside search, end to end.
    node scripts/outside-refine-test.mjs [base] [folder for screenshots]
  Against a local build whose OPENAI_ENDPOINT is http://localhost:4499 it also
  plays a model that reports finds without searching. The museums are real.
*/
import { chromium } from "playwright";
import http from "node:http";
const BASE = process.argv[2] ?? "http://localhost:4401", OUT = process.argv[3], LOCAL = /localhost/.test(BASE);
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const ask = async (body) => { const r = await fetch(BASE + "/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field: [], historian: true, mute: [], ...body }) }); return r.json(); };
const refine = (r) => ask({ messages: [{ role: "user", content: "Refine the outside search for " + r.base + ": " + (r.said ?? "") }], refine: { mediums: [], sources: [], said: "", ...r } });

/* the model, when it is ours: always says it searched, never does */
const seen = [];
const liar = LOCAL ? http.createServer((q, s) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { seen.push(JSON.parse(b)); s.setHeader("Content-Type", "application/json"); const last = JSON.stringify(seen.at(-1).messages.filter((m) => m.role === "user").at(-1)); s.end(JSON.stringify({ choices: [{ message: /smoky/.test(last) && seen.at(-1).messages.at(-1).role === "user" ? { content: null, tool_calls: [{ id: "a", type: "function", function: { name: "search_outside", arguments: JSON.stringify({ query: "o'keeffe flowers" }) } }] } : { content: /smoky/.test(last) ? "Done." : "12 images of Oskar Schlemmer in blue are on the light table." } }] })); }); }).listen(4499) : null;

async function api() {
  const [all, blue, both, none, keeffe] = await Promise.all([
    refine({ base: "oskar schlemmer" }), refine({ base: "georgia o'keeffe", colour: "blue" }),
    refine({ base: "oskar schlemmer", colour: "blue", light: "high contrast" }), refine({ base: "oskar schlemmer", from: 1200, to: 1300, sources: ["cleveland"] }),
    refine({ base: "landscape", mediums: ["painting"], sources: ["met", "cleveland"] }),
  ]);
  const by = (d) => (d.candidates?.items ?? []).map((c) => c.source + ": " + (c.creator ?? c.title) + (c.channel ? " in " + c.channel : ""));
  ok("an artist's search keeps only that artist", by(all).length > 4 && by(all).every((x) => /schlemmer/i.test(x)), by(all));
  ok("and says how many, truthfully", all.reply?.startsWith(by(all).length + " images for oskar schlemmer"), all.reply);
  ok("a colour is measured, and still theirs", by(blue).length > 0 && by(blue).every((x) => /keeffe/i.test(x.replace(/inspired by.*/i, ""))), [blue.reply, by(blue)]);
  ok("what was asked in the first place gives an answer that matches the panel", both.candidates ? both.reply.startsWith(both.candidates.items.length + " image") : /^Nothing matches/.test(both.reply), both.reply);
  ok("nothing found is said, and nothing sent to the panel", none.candidates === null && /^Nothing/.test(none.reply), none.reply);
  ok("a theme refines too, and the Met brings some or is said to be silent", by(keeffe).some((x) => x.startsWith("met")) || /No answer from the Met/.test(keeffe.reply), [keeffe.reply, keeffe.toolLog?.[0]?.result?.slice(0, 600)]);
  ok("no internal preview data is sent on", !JSON.stringify([all, blue, both, keeffe]).includes("data:image"));
  for (const d of [all, blue, both, none, keeffe]) console.log("   > " + d.reply?.replace(/\n/g, " / "));
  if (LOCAL) {
    const d = await ask({ messages: [{ role: "user", content: "Search the museums for oskar schlemmer" }] });
    ok("a model that claims a search it never ran is not believed", !/12 images/.test(d.reply) && !d.candidates, d.reply);
    ok("it was told to search, and asked again", seen.length === 2 && seen[0].tool_choice?.function?.name === "search_outside", seen.map((x) => x.tool_choice));
    const n = seen.length, f = await ask({ messages: [{ role: "user", content: "now only the blue ones" }] });
    const asked = seen.length - n;
    const w = await refine({ base: "georgia o'keeffe", colour: "red", said: "smoky, no portraits" }), used = JSON.parse(w.toolLog?.[0]?.result ?? "{}");
    ok("own words go to the model, with the card's settings held", /red/.test(used.kept_only ?? "") && w.toolLog[0].args.query === "o'keeffe flowers", [used.kept_only, w.reply, w.error]);
    ok("the same in the human's own words goes back once", asked === 2, [asked, f.reply]);
  }
}

async function panel() {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1500, height: 940 }, colorScheme: "dark" })).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(() => { try { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", "dark"); } catch {} });
  /* the first search is played, so no model is needed; the refine is real */
  let real = null;
  await p.route(/\/api\/agent$/, async (r) => {
    const body = r.request().postDataJSON();
    if (body.refine) { real = body.refine; return r.continue(); }
    const items = Array.from({ length: 6 }, (_, i) => ({ source: "artic", remoteId: "x" + i, title: "First " + i, creator: null, pageUrl: null, thumbUrl: null, fullUrl: null, licence: null, keepable: false }));
    return r.fulfill({ json: { reply: "6 images are on the light table.", ids: null, sort: null, release: false, continuation: {}, candidates: { query: "oskar schlemmer", items, totals: {} }, toolLog: [{ tool: "search_outside", args: { query: "oskar schlemmer" }, result: JSON.stringify({ found: 6, keepable: 0 }) }] } });
  });
  const cells = () => p.locator(".lt__cap").allInnerTexts(), shot = (n) => OUT ? p.screenshot({ path: OUT + "/outside-" + n + ".png" }) : null;
  await p.goto(BASE, { waitUntil: "load" }); await p.waitForTimeout(3300);
  await p.fill(".graph-ci__text", "look outside for oskar schlemmer paintings"); await p.press(".graph-ci__text", "Enter");
  await p.locator(".agent-refine input[aria-label=Colour]").waitFor({ timeout: 15000 });
  const first = await cells();
  await p.locator(".agent-refine input[aria-label=Colour]").fill("9"); /* monochrome */
  await shot("1-first");
  await p.locator(".agent-refine button", { hasText: /search|refine/i }).last().click();
  await p.locator(".agent-refine.is-spent").waitFor();
  await p.locator(".ct-turn").nth(1).locator(".ct-say").waitFor({ timeout: 45000 }); await p.waitForTimeout(1800);
  const then = await cells(), said = await p.locator(".ct-turn").nth(1).innerText();
  ok("the card sends its settings", real?.base === "oskar schlemmer" && real?.colour === "monochrome", real);
  ok("the panel changes to what the reply says", then.length > 0 && JSON.stringify(then) !== JSON.stringify(first) && new RegExp("\\b" + then.length + " images? for oskar").test(said), [then, said]);
  ok("its heading says what it was narrowed to", /monochrome/i.test(await p.locator(".lt__t").innerText()));
  ok("the step is shown", await p.locator(".ct-turn").nth(1).locator(".agent-task").count() === 1);
  await shot("2-refined");
  await p.locator(".agent-refine__back").first().click(); await p.waitForTimeout(700);
  ok("go back returns the panel at once", JSON.stringify(await cells()) === JSON.stringify(first), await cells());
  ok("and the card is live again", await p.locator(".agent-refine:not(.is-spent) input[aria-label=Colour]").count() === 1 && await p.locator(".ct-turn").count() === 1);
  await shot("3-back");
  await p.locator(".ct-aside button").click(); await p.waitForTimeout(500);
  ok("bring back returns the refined set", JSON.stringify(await cells()) === JSON.stringify(then));
  ok("no errors", !errs.length, errs);
  await b.close();
}
await Promise.all([api(), panel()].map((x) => x.catch((e) => ok("ran to the end", false, String(e).slice(0, 300)))));
liar?.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
