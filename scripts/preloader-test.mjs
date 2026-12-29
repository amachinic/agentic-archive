/*
  The opening logo: it arrives blurred, comes into focus, ends crisp.
    node scripts/preloader-test.mjs [base] [folder for screenshots]
*/
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4401", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
async function run(name, o = {}) {
  const c = await b.newContext({ viewport: o.phone ? { width: 390, height: 844 } : { width: 1500, height: 940 }, deviceScaleFactor: o.phone ? 2 : 1, reducedMotion: o.reduced ? "reduce" : "no-preference" });
  const p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  if (o.noGl) await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; });
  /* the sharpest edge on the canvas, read in the frame it was drawn */
  await p.addInitScript(() => {
    window.__e = []; const raf = requestAnimationFrame.bind(window), copy = document.createElement("canvas"); copy.width = copy.height = 336;
    const x = copy.getContext("2d", { willReadFrequently: true });
    window.requestAnimationFrame = (f) => raf((t) => { f(t); const s = document.querySelector("[data-atlas-preloader-canvas]");
      if (f.name !== "frame" || !s) return;
      x.clearRect(0, 0, 336, 336); x.drawImage(s, 0, 0, 336, 336); const d = x.getImageData(0, 0, 336, 336).data; let m = 0, rim = 0, lum = 0; for (let i = 0; i < d.length; i += 4) lum += d[i + 3];
      for (let i = 7; i < d.length; i += 4) m = Math.max(m, Math.abs(d[i] - d[i - 4]));
      for (let i = 0; i < 336; i++) rim = Math.max(rim, d[i * 4 + 3], d[i * 336 * 4 + 3]);
      window.__e.push({ t, m, rim, lum: lum / d.length / 255 * 4 }); });
  });
  await p.goto(BASE, { waitUntil: "commit" });
  if (OUT && o.film) for (let i = 0; i < 9; i++) { await p.screenshot({ path: OUT + "/logo-" + name + "-" + i + ".png", clip: { x: 550, y: 250, width: 400, height: 420 } }).catch(() => {}); await p.waitForTimeout(300); }
  await p.waitForFunction(() => document.documentElement?.dataset.atlasBoot === "ready", null, { timeout: 25000 });
  const lens = await p.evaluate(() => document.documentElement.dataset.atlasLens), e = await p.evaluate(() => window.__e);
  ok(name + ": it gives way to the page, without errors", !errs.length && await p.evaluate(() => !document.querySelector(".app").inert), errs);
  if (o.reduced || o.noGl) { ok(name + ": shown flat", lens === "flat", lens); await c.close(); return; }
  const n = e.length, early = Math.max(...e.slice(0, Math.max(2, Math.floor(n * 0.2))).map((x) => x.m)), last = e.filter((x) => x.m > 0).at(-1).m;
  ok(name + ": drawn through WebGL", lens === "webgl", lens);
  ok(name + ": soft at first, crisp at the end", early < 90 && last > 180, { early, last, frames: n });
  const lit = e.filter((x) => x.lum > 0), jump = Math.max(...lit.slice(1).map((x, i) => Math.abs(x.lum - lit[i].lum) / Math.max(1, (x.t - lit[i].t) / 16.7)));
  ok(name + ": its brightness never jumps", jump < 0.035, jump);
  ok(name + ": the blur never meets the canvas edge", Math.max(...e.map((x) => x.rim)) <= 6, Math.max(...e.map((x) => x.rim)));
  await c.close();
}
await Promise.all([run("desktop", { film: true }), run("phone", { phone: true }), run("reduced", { reduced: true }), run("no-webgl", { noGl: true })].map((x) => x.catch((e) => ok("ran", false, String(e).slice(0, 200)))));
await b.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
