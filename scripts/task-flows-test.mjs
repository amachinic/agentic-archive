/*
  The chat's tasks, driven in a real browser: the artist picker, what a pick
  does to the canvas, the next moves, undo, the collapsed sidebar and the
  image panel's X. Works against the public archive, local or live.
    node scripts/task-flows-test.mjs [base] [folder for screenshots] [dark|light|phone]
  Name a view to run only that one: the three are independent and can run
  side by side.
*/
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4400", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const browser = await chromium.launch();
async function open(w, h, scheme, path = "/") {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.addInitScript((s) => { try { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", s); } catch {} }, scheme);
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForTimeout(3500);
  return page;
}
const shot = (p, n) => OUT ? p.screenshot({ path: OUT + "/flow-" + n + ".png" }) : null;
const say = async (p, t) => { await p.fill(".graph-ci__text", t); await p.press(".graph-ci__text", "Enter"); };
const last = (p) => p.locator(".ct-say").last().innerText();

for (const [name, w, h, scheme] of [["dark", 1500, 940, "dark"], ["light", 1500, 940, "light"], ["phone", 390, 844, "dark"]].filter((v) => !process.argv[4] || v[0] === process.argv[4])) {
  console.log("--- " + name);
  const p = await open(w, h, scheme);
  if (name === "phone") { await p.locator("button", { hasText: /^Prompt$/i }).first().click(); await p.waitForTimeout(800); }
  await say(p, "search artist");
  await p.waitForSelector(".kp", { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(700);
  ok("“search artist” opens the picker, no model call", await p.locator(".kp").count() === 1);
  await shot(p, name + "-1-picker");
  const rows = await p.locator(".kp__row").count();
  ok("it lists every artist", rows > 200, rows);
  ok("no checkboxes", await p.locator(".kp [role=checkbox], .kp input[type=checkbox]").count() === 0);
  const az = await p.locator(".kp__az").boundingBox(), card = await p.locator(".kp").boundingBox();
  ok("A to Z sits at the right edge, on a grey strip of its own", az && Math.abs(az.x + az.width + 7 - (card.x + card.width)) < 3 && await p.evaluate(() => { const c = (q) => getComputedStyle(document.querySelector(q)).backgroundColor; return c(".kp__az") !== c(".kp") && c(".kp__az") !== "rgba(0, 0, 0, 0)"; }), [az, card]);
  ok("the picker fits the panel", card.x >= 0 && card.x + card.width <= w, card);
  const idx = 17; /* R */
  await p.mouse.click(az.x + az.width / 2, az.y + 6 + ((az.height - 12) * (idx + 0.5)) / 27);
  await p.waitForTimeout(250);
  ok("tapping R goes to R", await p.evaluate(() => { const l = document.querySelector(".kp__list"), s = l.querySelector('[data-sec="R"]'); return Math.abs(l.scrollTop - s.offsetTop) < 3 || l.scrollTop + l.clientHeight >= l.scrollHeight - 2; }));
  ok("and marks it", (await p.locator(".kp__az .is-here").innerText().catch(() => "")) === "R");
  await shot(p, name + "-2-letter");
  await p.fill(".kp__find input", "zzzz");
  ok("no match offers the full search", await p.locator(".kp__none button").count() === 1);
  await p.fill(".kp__find input", "rilke");
  await p.waitForTimeout(150);
  ok("typing narrows it", (await p.locator(".kp__row").allInnerTexts()).every((t) => /rilke/i.test(t)));
  const count = Number((await p.locator(".kp__row i").first().innerText()));
  if (name !== "phone") { await p.hover(".kp__row"); ok("a row tints on hover", (await p.locator(".kp__row").first().evaluate((e) => getComputedStyle(e).backgroundImage)) !== "none"); }
  await p.locator(".kp__row").first().click();
  await p.waitForTimeout(1200);
  ok("picking shows that artist's works, counted", new RegExp("^" + count + " images? by rainer maria rilke", "i").test(await last(p)), await last(p));
  ok("with the works in the chat", await p.locator(".works__pic").count() === Math.min(12, count), await p.locator(".works__pic").count());
  ok("the composer stays in reach", await p.locator(".graph-ci").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight));
  ok("the picker is gone", await p.locator(".kp").count() === 0);
  ok("the canvas is narrowed", (await p.locator(".chatfilters").innerText()).toLowerCase().includes("rilke"));
  const next = await p.locator(".agent-ctas").last().locator("button").allInnerTexts();
  ok("next moves fit the set", next.includes("Another artist") && next.includes("Show everything again") && !next.some((x) => /folder/i.test(x)), next);
  await shot(p, name + "-3-works");
  /* the two moves that ask the agent, with the agent answered here */
  if (name === "dark") {
    const asked = [];
    await p.route(/\/api\/agent$/, async (r) => {
      const b = r.request().postDataJSON(); asked.push(b);
      const hit = b.filters.length === 0;
      await r.fulfill({ json: { reply: hit ? "3 images." : "Nothing here.", toolLog: [{ tool: "search_library", args: { query: "x" }, result: JSON.stringify({ count: hit ? 3 : 0 }) }], ids: hit ? [1, 2, 3] : null, sort: null, release: false } });
    });
    const pill = (t) => p.locator(".agent-ctas").last().locator("button", { hasText: t });
    await say(p, "lonely figures at night"); await pill("Search the whole library").waitFor({ timeout: 15000 });
    ok("a miss inside a filter offers the whole library", true);
    await pill("Search the whole library").click(); await p.waitForTimeout(4500);
    ok("and that asks again without the filter", asked[1]?.filters.length === 0 && asked[1]?.field.length === 0 && asked[1]?.messages.at(-1).content === "lonely figures at night" && /^3 media/i.test(await p.locator(".pill--static").first().innerText()) && await p.locator(".chatfilters").count() === 0 && await p.locator(".works__pic").count() >= 3, asked[1]);
    const undo = p.locator('.msg-acts [aria-label="Undo this exchange"]');
    await undo.click(); await p.waitForTimeout(300); await undo.click(); await p.waitForTimeout(400);
    if (await pill("Look in the museums").count()) {
      await pill("Look in the museums").click(); await p.waitForTimeout(600);
      ok("“Look in the museums” asks for that artist", /museums for rainer maria rilke/i.test(asked[2]?.messages.at(-1).content ?? ""), asked[2]?.messages.at(-1));
      await p.waitForTimeout(3500); await undo.click(); await p.waitForTimeout(400);
    }
    await p.unroute(/\/api\/agent$/);
  }
  await p.locator('.msg-acts [aria-label="Undo this exchange"]').click();
  await p.waitForTimeout(500);
  ok("undo gives the canvas back too", await p.locator(".chatfilters").count() === 0);
  if (name === "phone") { ok("no errors", !p.errors.length, p.errors); await p.context().close(); continue; }

  /* narrow, then pick inside what is showing */
  await say(p, "poster"); await p.waitForTimeout(1000);
  const posters = Number((await last(p)).match(/^\d+/)?.[0]);
  await say(p, "filter by artist"); await p.waitForTimeout(700);
  ok("with something narrowed, the list opens on what is showing", (await p.locator(".kp__scope .on").innerText()).startsWith("In these " + posters), await p.locator(".kp__scope .on").innerText().catch(() => null));
  await shot(p, name + "-4-in-these");
  const row = p.locator(".kp__row").first(), n1 = Number(await row.locator("i").innerText());
  await row.click(); await p.waitForTimeout(900);
  ok("the count on the row is the count you get", (await last(p)).startsWith(n1 + " image"), [n1, await last(p)]);
  await p.locator(".works__pic").first().click(); await p.waitForSelector(".inspector__body", { timeout: 15000 }); await p.waitForTimeout(900);
  const xy = () => p.evaluate(() => { const x = document.querySelector(".inspector__x:not(.inspector__back)").getBoundingClientRect(), s = document.querySelector(".inspector-shell").getBoundingClientRect(); const top = document.elementFromPoint(x.x + x.width / 2, x.y + x.height / 2); return { dx: Math.round(s.right - x.right), dy: Math.round(x.top - s.top), hit: !!top?.closest(".inspector__x") }; });
  const before = await xy();
  const scrolled = await p.evaluate(() => { const i = document.querySelector(".inspector"); i.scrollTop = i.scrollHeight; return i.scrollTop; });
  await p.waitForTimeout(200);
  const after = await xy();
  ok("the X holds its corner when the panel scrolls", scrolled > 50 && after.dy === before.dy && after.dx === before.dx && after.hit && after.dy < 20, { scrolled, before, after });
  await shot(p, name + "-5-x-scrolled");
  await say(p, "show everything again"); await p.waitForTimeout(700);
  ok("“show everything again” clears the filters", await p.locator(".chatfilters").count() === 0);
  await say(p, "more like this"); await p.waitForTimeout(900);
  ok("“more like this” uses the open image", /^\d+ .*like “/.test(await last(p)) && await p.locator(".works__pic").count() > 0, await last(p));
  await p.locator(".inspector__x:not(.inspector__back)").click(); await p.waitForTimeout(300);
  ok("the X closes it", await p.locator(".inspector-shell").count() === 0);
  await say(p, "/find"); await p.waitForTimeout(500);
  ok("find offers lists to start from", (await p.locator(".agent-ctas").last().locator("button").count()) >= 4);
  await shot(p, name + "-6-find");
  ok("no errors", !p.errors.length, p.errors);

  /* the collapsed sidebar */
  await p.evaluate(() => localStorage.setItem("atlas-sbc", "1"));
  await p.goto(BASE + "/library?c=2", { waitUntil: "load" }); await p.waitForTimeout(2000);
  const sb = await p.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const s = document.querySelector(".sidebar"), r = s.getBoundingClientRect(), logo = document.querySelector(".sidebar__mark-logo").getBoundingClientRect();
    const icons = [...s.querySelectorAll(".nav-item svg")].filter(vis).map((e) => e.getBoundingClientRect());
    return { w: r.width, collapsed: s.classList.contains("is-collapsed"), logoOff: logo.x + logo.width / 2 - (r.x + r.width / 2), readOnly: [...s.querySelectorAll(".sidebar__demo")].some(vis),
      groups: [...s.querySelectorAll(".nav-group")].filter(vis).map((g) => [g.getAttribute("aria-label"), [...g.querySelectorAll("svg")].filter(vis).length, getComputedStyle(g).borderTopWidth]),
      off: Math.max(...icons.map((i) => Math.abs(i.x + i.width / 2 - (r.x + r.width / 2)))), over: s.scrollWidth > s.clientWidth + 1 };
  });
  ok("collapsed: only the logo, centred", sb.collapsed && !sb.readOnly && Math.abs(sb.logoOff) <= 1, sb);
  ok("collapsed: every group keeps its icons", sb.groups.every((g) => g[1] > 0), sb.groups);
  ok("collapsed: a line between groups", sb.groups.slice(1, -1).every((g) => parseFloat(g[2]) > 0), sb.groups);
  ok("collapsed: icons share one centre line", sb.off <= 1 && !sb.over, sb);
  await shot(p, name + "-7-sidebar");
  await p.context().close();
}
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
