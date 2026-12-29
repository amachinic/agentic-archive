/*
  The bars (design-system/components/bars.css), measured in a browser: one
  Filters menu at every width, solid surfaces, every control on its bar's
  middle, and every label's ink on its control's middle.
    node scripts/bars-test.mjs [base] [folder for screenshots]
*/
import { chromium } from "playwright";
import sharp from "sharp";
const BASE = process.argv[2] ?? "http://localhost:4401", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const b = await chromium.launch();
async function run(name, w, h, scheme, folded, dpr = 1) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, colorScheme: scheme })).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(([s, f]) => { try { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", s); if (f) localStorage.setItem("atlas-sbc", "1"); } catch {} }, [scheme, folded]);
  await p.goto(BASE, { waitUntil: "load" }); await p.waitForTimeout(3600);
  const phone = w < 721, T = (s) => name + ": " + s;
  const triggers = await p.locator(".graph-rail [id^=graph-filter-trigger-]:visible").evaluateAll((e) => e.map((x) => x.id.replace("graph-filter-trigger-", "")));
  if (!phone) {
    if (folded) ok(T("the sidebar is folded"), await p.locator(".sidebar.is-collapsed").count() === 1);
    ok(T("one Filters menu, no row of categories"), triggers.join() === "all,tune,help", triggers);
    const mids = await p.evaluate(() => [[".topbar", ".topbar__title, .topbar .pill, .gh-link, .theme-switch"], [".sidebar__brand", ".sidebar__mark, .sidebar__demo"], [".graph-rail", ".graph-rail__cat, .viewswitch, .viewswitch button"], [".chathead", ".graph-topic, .closebtn, .chathead__toggle"]].map(([bar, kids]) => { const r = document.querySelector(bar).getBoundingClientRect(), m = r.top + (r.height - 1) / 2; return [bar, r.height, ...[...document.querySelectorAll(kids)].filter((e) => e.offsetWidth && e.closest(bar)).map((e) => { const k = e.getBoundingClientRect(); return +(k.top + k.height / 2 - m).toFixed(2); })]; }));
    ok(T("every control on its bar's middle"), mids.every((m) => m.slice(2).every((x) => Math.abs(x) <= 0.51)), mids);
    ok(T("bars are 52 and 48"), mids.map((m) => m[1]).join() === "52,52,48,48", mids.map((m) => m[1]));
    const ends = await p.evaluate(() => [".topbar .theme-switch", ".graph-rail .viewswitch", ".chathead__toggle"].map((s) => Math.round(innerWidth - document.querySelector(s).getBoundingClientRect().right)));
    ok(T("their right ends line up"), new Set(ends).size === 1, ends);
    await p.locator("#graph-filter-trigger-all").click(); await p.waitForTimeout(500);
    ok(T("it lists the categories"), await p.locator(".drill__cat").count() >= 8);
    if (OUT) await p.screenshot({ path: OUT + "/bars-" + name + "-filters.png" });
    const drop = await p.evaluate(() => { const c = getComputedStyle(document.querySelector(".graph-drop")); return c.backgroundColor + " " + c.backdropFilter; });
    ok(T("the menu is solid"), /^rgb\(/.test(drop) && drop.endsWith("none"), drop);
    await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  } else await p.locator("button", { hasText: /^Prompt$/i }).first().click().then(() => p.waitForTimeout(700));
  const solid = await p.evaluate(() => [".graph-rail", ".graph-below--chat"].map((s) => { const c = getComputedStyle(document.querySelector(s)); return c.backgroundColor + " " + c.backdropFilter; }));
  ok(T("the rail and the chat are solid"), solid.every((s) => /^rgb\(/.test(s) && s.endsWith("none")), solid);
  if (dpr > 1 && !phone) {
    /* ink against box: rows that differ from the control's own ground */
    const off = {};
    for (const [k, s] of [["title", ".topbar__title"], ["wordmark", ".sidebar__mark"], ["pill", ".topbar .pill"], ["filters", "#graph-filter-trigger-all"], ["settings", "#graph-filter-trigger-tune"], ["prompt", ".viewswitch button.is-active"], ["search", ".viewswitch button:not(.is-active)"], ["history", ".histpill"], ["agent", ".graph-topic"]]) {
      const el = p.locator(s).first(), i = 4; let box = await el.boundingBox();
      if (k === "title" || k === "wordmark") box = k === "title" ? { x: box.x - 10, y: 0, width: 26, height: 51 } : { x: box.x + 17, y: 0, width: 25, height: 51 }; /* the first capital, against the bar */
      if (k === "history") box = { ...box, x: box.x + 20, width: box.width - 20 }; /* past its clock */
      if (k === "agent") { const c = await p.locator(".chathead").boundingBox(); box = { ...box, y: c.y, height: 47 }; }
      const { data, info } = await sharp(await p.screenshot({ clip: { x: box.x + i + 6, y: box.y + i, width: box.width - 2 * i - (/filters|settings/.test(k) ? 24 : 12), height: box.height - 2 * i } })).greyscale().raw().toBuffer({ resolveWithObject: true });
      let top = -1, end = -1; for (let y = 0; y < info.height; y++) { let hit = 0; for (let x = 0; x < info.width; x++) if (Math.abs(data[y * info.width + x] - data[0]) > 60) hit++; if (hit > 1) { if (top < 0) top = y; end = y + 1; } }
      off[k] = +(((top + end) / 2 - info.height / 2) / dpr).toFixed(2);
    }
    ok(T("every label's ink on its control's middle"), Object.values(off).every((x) => Math.abs(x) <= 0.5), off); console.log("   ink, px from the middle:", JSON.stringify(off));
  }
  ok(T("nothing runs off the side, no errors"), !errs.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), errs);
  if (OUT) await p.screenshot({ path: OUT + "/bars-" + name + ".png" });
  await p.context().close();
}
await Promise.all([run("open", 1500, 940, "dark", false), run("folded", 1930, 1080, "dark", true), run("wide", 2560, 1200, "light", true), run("ink", 1500, 940, "dark", false, 4), run("small", 1000, 760, "light", false), run("phone", 390, 844, "dark", false)].map((x) => x.catch((e) => ok("ran", false, String(e).slice(0, 300)))));
await b.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
