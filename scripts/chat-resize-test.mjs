/*
  The chat panel's width, dragged in a real browser: the default, both limits,
  nothing cut off at either, remembered, reset, keyboard, phones left alone.
    node scripts/chat-resize-test.mjs [base] [folder for screenshots]
*/
import { chromium } from "playwright";
const BASE = process.argv[2] ?? "http://localhost:4401", OUT = process.argv[3];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };
const b = await chromium.launch();
async function run(name, w, h, scheme) {
  const T = (s) => name + ": " + s;
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }), p = await c.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", s); }, scheme);
  await p.goto(BASE, { waitUntil: "load" }); await p.waitForTimeout(3600);
  const box = () => p.locator(".graph-below--chat").boundingBox(), wide = async () => Math.round((await box()).width);
  const shot = (n) => OUT ? p.screenshot({ path: OUT + "/resize-" + name + "-" + n + ".png" }) : null;
  if (w < 721) { ok(T("a phone's sheet has no handle"), !await p.locator(".chat-edge").isVisible()); await c.close(); return; }
  const stage = await p.evaluate(() => document.querySelector(".graph-top").clientWidth);
  const drag = async (to, rel = true) => { const x = await box(); await p.mouse.move(x.x + 3, x.y + 300); await p.mouse.down(); await p.mouse.move((x.x + 3 + to) / 2 + x.x / 2, x.y + 310, { steps: 4 }); await p.mouse.move(x.x + 3 + to, x.y + 320, { steps: 8 }); if (rel) { await p.mouse.up(); await p.waitForTimeout(250); } };
  const whole = () => p.evaluate(() => { const r = document.querySelector(".graph-below--chat").getBoundingClientRect(); const out = [...document.querySelectorAll(".chathead button, .graph-ci, .chatscroll .ct-turn > *, .kp, .agent-home")].filter((e) => { const k = e.getBoundingClientRect(); return k.width && (k.left < r.left - 0.5 || k.right > r.right + 0.5); }).map((e) => e.className); const s = document.querySelector(".chatscroll"); if (s.scrollWidth > s.clientWidth) out.push("scrolls sideways"); return out; });
  ok(T("440px to begin with"), await wide() === 440, await wide());
  await p.locator(".agent-offers-slot button", { hasText: "Browse the artists" }).first().click(); await p.waitForTimeout(1200);
  await shot("default");
  await drag(-120, false);
  ok(T("follows the pointer while it is dragged"), Math.abs(await wide() - 560) <= 1, await wide());
  ok(T("rows follow at once, no glide"), await p.evaluate(() => [...document.querySelectorAll(".chatscroll > *")].every((e) => !e.getAnimations().some((a) => a.id === "slot-glide"))));
  await p.mouse.up(); await p.waitForTimeout(250);
  ok(T("and stays there"), Math.abs(await wide() - 560) <= 1 && !await p.evaluate(() => document.body.classList.contains("chat-resizing")), await wide());
  const kept = await wide();
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(3600);
  ok(T("remembered after a reload"), await wide() === kept, await wide());
  await p.locator(".agent-offers-slot button", { hasText: "Browse the artists" }).first().click(); await p.waitForTimeout(1200);
  await drag(1200);
  ok(T("no narrower than 340"), await wide() === 340, await wide()); ok(T("everything fits at its narrowest"), !(await whole()).length, await whole()); await shot("narrow");
  ok(T("the box's hint stays on one line"), await p.evaluate(() => { const t = document.querySelector(".graph-ci__text"); return t.scrollHeight <= t.clientHeight + 1 && t.clientHeight < 40; }), await p.evaluate(() => { const t = document.querySelector(".graph-ci__text"); return [t.scrollHeight, t.clientHeight]; }));
  await drag(-3000);
  ok(T("as wide as the stage allows, the field still showing"), await wide() === stage - 160, [await wide(), stage]); ok(T("everything fits at its widest"), !(await whole()).length, await whole()); await shot("wide");
  /* outside finds open beside the widest chat: the chat gives way */
  const split = await p.evaluate(() => { const t = document.createElement("div"); t.className = "lighttable is-in"; document.querySelector(".chatdock").append(t); const r = [t.offsetWidth, document.querySelector(".graph-below--chat").offsetWidth, document.querySelector(".chatdock").offsetWidth]; t.remove(); return r; });
  ok(T("outside finds keep their width beside it"), split[0] >= Math.min(400, split[2] / 2) - 1 && split[1] >= 300, split);
  const x = await box(); await p.mouse.dblclick(x.x + 3, x.y + 300); await p.waitForTimeout(250);
  ok(T("double-click resets it"), await wide() === 440, await wide());
  await p.locator(".chat-edge").focus(); await p.keyboard.press("ArrowLeft"); await p.waitForTimeout(100);
  ok(T("arrow keys size it"), await wide() === 464, await wide());
  await p.locator(".chathead__toggle").click(); await p.waitForTimeout(400);
  ok(T("no handle on a closed panel"), !await p.locator(".chat-edge").isVisible());
  ok(T("no errors"), !errs.length, errs);
  await c.close();
}
await Promise.all([run("dark", 1500, 900, "dark"), run("light", 1920, 1080, "light"), run("small", 1000, 760, "dark"), run("phone", 390, 844, "dark")].map((x) => x.catch((e) => ok("ran", false, String(e).slice(0, 400)))));
await b.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
