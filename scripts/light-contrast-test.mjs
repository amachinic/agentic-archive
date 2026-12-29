/*
  Light mode is off-white and readable: no pure-white ground, and every piece
  of text at 4.5:1 or better on the ground behind it, on every page. Also the
  Diptych bar: Back is the same button as Swap, and its labels and the pill's
  sit on one line.
    node scripts/light-contrast-test.mjs [base] [folder for screenshots]
*/
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4401", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const b = await chromium.launch();
const low = () => {
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const px = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const L = (c) => { const f = c.slice(0, 3).map((v) => v / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const out = {};
  for (const e of document.querySelectorAll("body *")) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.offsetWidth || e.closest(":disabled") || e.matches(".graph-rail .viewswitch .is-active") /* its black is a sliding ::before, which this cannot see */ || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    let g = e, bg = null;
    while (g && !bg) { const c = px(getComputedStyle(g).backgroundColor); if (c[3] > 250) bg = c; g = g.parentElement; }
    if (!bg) continue;
    const x = L(px(getComputedStyle(e).color)), y = L(bg), k = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    if (k < 4.5) out[(e.className || e.tagName) + " on " + bg.slice(0, 3)] = +k.toFixed(2);
  }
  return out;
};
const ids = (await (await fetch(BASE + "/api/graph")).json()).nodes.slice(0, 2).map((n) => n.id);
async function page(name, url) {
  const c = await b.newContext({ viewport: { width: 1500, height: 900 }, colorScheme: "light" }), p = await c.newPage();
  await p.addInitScript(() => { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", "light"); });
  await p.goto(BASE + url, { waitUntil: "load" }); await p.waitForTimeout(3500);
  ok(name + ": the ground is off-white", await p.evaluate(() => ["--bg", "--surface", "--surface-raised"].every((t) => !/^#?(fff|ffffff|white)$/i.test(getComputedStyle(document.documentElement).getPropertyValue(t).trim()))));
  const l = await p.evaluate(low); ok(name + ": all text at 4.5:1", !Object.keys(l).length, l);
  if (name === "network") {
    await p.locator("#graph-filter-trigger-all").click(); await p.waitForTimeout(500);
    const m = await p.evaluate(low); ok("filters menu: all text at 4.5:1", !Object.keys(m).length, m);
  }
  if (name === "diptych") {
    const s = await p.locator(".topbar .btn").evaluateAll((e) => e.map((x) => { const k = getComputedStyle(x); return [k.height, k.backgroundColor, k.borderColor, k.color, k.fontSize, k.borderRadius].join(" "); }));
    ok("Back is the same button as Swap", s.length === 3 && s[0] === s[1], s);
    const f = await p.evaluate(() => ["pill", "btn"].map((k) => getComputedStyle(document.querySelector(".topbar ." + k)).fontSize));
    ok("the pill's label is the buttons' size, so both centre alike", f[0] === f[1], f);
  }
  if (OUT) await p.screenshot({ path: OUT + "/light-" + name + ".png" });
  await c.close();
}
await Promise.all([["network", "/"], ["gallery", "/gallery"], ["library", "/library"], ["analyze", "/analyze"], ["diptych", `/diptych?a=${ids[0]}&b=${ids[1]}`], ["agents", "/agents"], ["docs", "/agents/docs"], ["connections", "/agents/connections"]].map(([n, u]) => page(n, u).catch((e) => ok(n + " ran", false, String(e).slice(0, 300)))));
await b.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
