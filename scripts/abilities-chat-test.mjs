/*
  The abilities, asked for in the chat of a real browser: the card each makes,
  its buttons, the page behind its link. Only abilities that need no model, so
  it runs against any copy of the site.
    node scripts/abilities-chat-test.mjs [base] [folder for screenshots] [dark|light|phone] [pages|cards]
*/
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4400", OUT = process.argv[3], ONLY = process.argv[4], PART = process.argv[5];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const browser = await chromium.launch();
for (const [name, w, h, scheme] of [["dark", 1500, 940, "dark"], ["light", 1500, 940, "light"], ["phone", 390, 844, "dark"]].filter((v) => !ONLY || v[0] === ONLY)) {
  console.log("--- " + name);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, acceptDownloads: true });
  await ctx.addInitScript((s) => { try { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", s); } catch {} }, scheme);
  ctx.setDefaultTimeout(15000);
  const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(BASE, { waitUntil: "load" }); await p.waitForTimeout(3000);
  if (name === "phone") { await p.locator("button", { hasText: /^Prompt$/i }).first().click(); await p.waitForTimeout(700); }
  const hosted = await p.evaluate(() => document.body.dataset.hostedDemo === "true");
  const card = () => p.locator(".pc").last();
  const shot = (n) => OUT ? p.screenshot({ path: OUT + "/ab-" + name + "-" + n + ".png" }) : null;
  const ask = async (t) => { const n = await p.locator(".pc").count(); await p.fill(".graph-ci__text", t); await p.press(".graph-ci__text", "Enter"); await p.waitForFunction((k) => document.querySelectorAll(".pc").length > k, n, { timeout: 40000 }).catch(() => {}); await p.waitForTimeout(2600); return p.locator(".pc").count().then((c) => c > n); };
  const fits = () => card().evaluate((e) => { const r = e.getBoundingClientRect(); return e.scrollWidth <= e.clientWidth + 1 && [...e.querySelectorAll(".pc-b, .pc-pill, h3, p, li")].every((x) => { const q = x.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1; }); });

  if (PART !== "cards") {
  ok("“What is missing?” makes a card", await ask("What is missing?"));
  ok("the step goes by the ability’s name", /See what is missing/.test(await p.locator(".ct-work").last().innerText()), await p.locator(".ct-work").last().innerText());
  ok("the reply comes first, then the card", await p.evaluate(() => { const a = [...document.querySelectorAll(".ct-say")].at(-1), c = [...document.querySelectorAll(".pc")].at(-1); return a.getBoundingClientRect().bottom <= c.getBoundingClientRect().top; }));
  ok("it fits", await fits()); await shot("1-gaps");

  ok("a page about water", await ask("make a page about water")); ok("it fits", await fits());
  ok("its pictures load", await card().evaluate(async (c) => { const im = [...c.querySelectorAll("img")]; await Promise.all(im.map((i) => { i.loading = "eager"; return i.decode().catch(() => {}); })); return im.length > 3 && im.every((i) => i.naturalWidth > 0); }));
  ok("the canvas shows the same images", parseInt(await p.locator(".pill--static").first().innerText()) === parseInt((await p.locator(".ct-say").last().innerText()).match(/\d+/)?.[0]), await p.locator(".pill--static").first().innerText());
  ok("the answer is in view above the card", await p.evaluate(() => { const s = document.querySelector(".chatscroll").getBoundingClientRect(), a = [...document.querySelectorAll(".ct-say")].at(-1).getBoundingClientRect(); return a.top >= s.top - 1 && a.bottom <= s.bottom; }));
  await shot("2-page");
  const pop = ctx.waitForEvent("page"); await card().getByRole("button", { name: "Open the page" }).click(); const page = await pop; const perr = []; page.on("pageerror", (e) => perr.push(e.message));
  await page.waitForURL(/\/show#/, { timeout: 15000 }).catch(() => {}); await page.locator(".pc.is-wide").waitFor({ timeout: 20000 }).catch(() => {});
  ok("the page opens from its link alone", await page.locator(".pc.is-wide .pc-works li").count() > 20, [page.url().slice(0, 60), await page.locator("body").innerText().then((t) => t.slice(0, 200))]);
  await page.waitForTimeout(2500); ok("the page doesn’t run off the side", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (OUT) await page.screenshot({ path: OUT + "/ab-" + name + "-3-show.png" });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.getByRole("button", { name: "Download the page" }).click()]);
  const fs = await import("node:fs"), file = fs.readFileSync(await dl.path(), "utf8"); ok("it downloads as one file with its pictures inside", (file.match(/data:image/g) ?? []).length > 20 && !/src="\/api/.test(file), [dl.suggestedFilename(), file.length]);
  if (OUT && name === "dark") fs.writeFileSync(OUT + "/saved.html", file);
  const cut = await ctx.newPage(); await cut.goto(BASE + "/show#nonsense"); await cut.locator(".show__empty").waitFor({ timeout: 15000 }).catch(() => {}); ok("a broken link says so", /no page in it/.test(await cut.locator("body").innerText())); await cut.close();
  ok("no errors on the page", !perr.length, perr); await page.close();

  }
  if (PART !== "pages") {
  ok("a wall, to scale", await ask("lay out a wall about architecture")); ok("it fits", await fits());
  ok("works hang inside the wall and don’t touch", await card().evaluate((c) => [...c.querySelectorAll(".pc-wall svg")].every((s) => { const v = s.viewBox.baseVal, b = [...s.querySelectorAll("image")].map((i) => [i.x, i.y, i.width, i.height].map((q) => q.baseVal.value)); return b.length && b.every(([x, y, a, e], i) => x >= 0 && y >= 0 && x + a <= v.width && y + e <= v.height && b.every(([X, Y, A, E], j) => i === j || x + a <= X || X + A <= x || y + e <= Y || Y + E <= y)); })));
  await shot("4-wall");
  ok("a map of influence", await ask("who influenced whom")); ok("it fits", await fits());
  const node = card().locator(".pc-who").first(); await node.click({ force: true, timeout: 5000 }); await p.waitForTimeout(500);
  ok("a name lights its links and says them", await card().locator("path.is-on").count() > 0 && /: /.test(await card().locator(".pc-ties .pc-cap").innerText()), await card().locator(".pc-ties .pc-cap").innerText());
  ok("no names overlap", await card().evaluate((c) => { const t = [...c.querySelectorAll(".pc-who circle")].map((x) => x.getBoundingClientRect()); return t.every((a, i) => t.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) > 5)); }));
  await card().locator(".pc-ties").scrollIntoViewIfNeeded(); await shot("5-map");

  ok("“learn my taste” asks first", await ask("learn my taste")); const go = card().getByRole("button", { name: "Say what you learned" });
  ok("it waits until there is something to learn from", await go.isDisabled());
  const pick = card(); for (const [i, b] of [[0, "Keep"], [1, "Keep"], [2, "Pass"], [3, "Keep"], [4, "Pass"], [5, "Keep"]]) await pick.locator(".pc-choose li").nth(i).getByRole("button", { name: b }).click();
  await pick.locator(".pc-choose").scrollIntoViewIfNeeded(); await shot("6-choose");
  const n = await p.locator(".pc").count(); await go.click({ timeout: 5000 }); await p.waitForFunction((k) => document.querySelectorAll(".pc").length > k, n, { timeout: 40000 }).catch(() => {}); await p.waitForTimeout(2600);
  ok("then says what it learned", /4 you kept and 2 you passed on/.test(await card().innerText()), (await card().innerText()).slice(0, 200)); await shot("7-taste");
  ok("the choices are remembered", await p.evaluate(() => JSON.parse(localStorage.getItem("atlas-eye")).keep.length === 4));

  ok("put these in sequence", await ask("make a contact sheet about water") && await card().getByRole("button", { name: "Open the PDF" }).count() === 1);
  await ask("check the artists' names"); await shot("8-names"); ok("it fits", await fits());
  ok(hosted ? "the public copy offers no saving, and says so" : "the full build offers to save", hosted ? await card().getByRole("button", { name: /^(Link|Merge)/ }).count() === 0 && /can’t save/.test(await card().innerText()) : await card().getByRole("button", { name: /^Link the matched/ }).count() === 1);
  await p.fill(".graph-ci__text", "/make"); await p.press(".graph-ci__text", "Enter"); await p.waitForTimeout(1800); ok("“/make” offers what can be made", await p.locator(".agent-ctas .agent-cta", { hasText: "Visual essay" }).count() === 1); await shot("9-make");
  }
  const before = await p.locator(".pc").count(); await p.waitForTimeout(900); await p.reload({ waitUntil: "load" }); await p.waitForTimeout(3500); if (name === "phone") { await p.locator("button", { hasText: /^Prompt$/i }).first().click().catch(() => {}); await p.waitForTimeout(700); }
  const back = await p.locator(".pc").count(); ok("no errors", !errs.length, errs); console.log("  cards after a reload:", back, "of", before);
  await ctx.close();
}
await browser.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
