/*
  The conversation on one line, driven in a real browser: the task card, the
  line and its squares, the words swept in, stopping, going back, images.
  The agent is answered here, so no model is needed.
    node scripts/chat-timeline-test.mjs [base] [folder for screenshots] [dark|light|phone]
*/
import { chromium } from "playwright";
import zlib from "node:zlib";
const BASE = process.argv[2] ?? "http://localhost:4400", OUT = process.argv[3], ONLY = process.argv[4];
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log((pass ? "PASS " : "FAIL ") + n + (pass || d === undefined ? "" : "   got " + JSON.stringify(d))); };

/* a plain red PNG, 90 x 60 */
const crc = (b) => { let c, r = ~0; for (const x of b) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
const chunk = (t, d) => { const h = Buffer.alloc(4), e = Buffer.alloc(4), b = Buffer.concat([Buffer.from(t), d]); h.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([h, b, e]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(90, 0); ihdr.writeUInt32BE(60, 4); ihdr[8] = 8; ihdr[9] = 2;
const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array.from({ length: 60 }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: 270 }, (_, i) => [200, 30, 30][i % 3]))]))))), chunk("IEND", Buffer.alloc(0))]);

const LONG = "I searched for \"solitary figure night\" and then filtered for images tagged with both \"solitary\" and \"figure\". The field now shows 3 images of solitary figures. Most are photographs from the 1960s and 1970s. The word night is not a keyterm here, so it was left out.";
const browser = await chromium.launch();
for (const [name, w, h, scheme] of [["dark", 1500, 940, "dark"], ["light", 1500, 940, "light"], ["phone", 390, 844, "dark"]].filter((v) => !ONLY || v[0] === ONLY)) {
  console.log("--- " + name);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((s) => { try { sessionStorage.setItem("atlas-booted", "1"); localStorage.setItem("atlas-theme", s); } catch {} }, scheme);
  await p.route(/\/api\/agent$/, async (r) => {
    const q = r.request().postDataJSON().messages.at(-1).content;
    await new Promise((x) => setTimeout(x, /slow/.test(q) ? 6000 : 500));
    await r.fulfill({ json: { reply: LONG, sort: null, release: false, ids: [1, 2, 3], toolLog: [
      { tool: "search_library", args: { query: "a very long line of words that would never fit on one line of the panel at any width at all" }, result: JSON.stringify({ count: 0 }) },
      { tool: "search_library", args: { query: "solitary figure" }, result: JSON.stringify({ count: 303 }) },
      { tool: "filter_by_terms", args: { terms: ["solitary", "figure", "night"], match: "all" }, result: JSON.stringify({ count: 3, unknown: ["night"] }) },
      { tool: "show_field", args: {}, result: JSON.stringify({ shown: 3 }) },
    ] } }).catch(() => {});
  });
  const sheet = async () => { if (name === "phone") { await p.locator("button", { hasText: /^Prompt$/i }).first().click(); await p.waitForTimeout(700); } };
  await p.goto(BASE, { waitUntil: "load" }); await p.waitForTimeout(3300); await sheet();
  const say = async (t) => { await p.fill(".graph-ci__text", t); await p.press(".graph-ci__text", "Enter"); };
  const shot = (n) => OUT ? p.screenshot({ path: OUT + "/chat-" + name + "-" + n + ".png" }) : null;
  const fits = () => p.evaluate(() => { const s = document.querySelector(".chatscroll"), r = s.getBoundingClientRect(); return s.scrollWidth <= s.clientWidth && [...s.querySelectorAll(".agent-task, .ct-say, .ct-more, .chat-msg, .agent-step__r")].every((e) => { const x = e.getBoundingClientRect(); return x.right <= r.right + 0.5 && x.left >= r.left; }) && [...s.querySelectorAll(".agent-task__head")].every((e) => e.getBoundingClientRect().height < 36); });
  const media = () => p.evaluate(() => document.querySelector(".pill--static").textContent.trim());
  const size = () => p.evaluate(() => { const b = document.querySelector(".graph-below").getBoundingClientRect(), c = [...document.querySelectorAll(".agent-task")].at(-1); return [b.width, b.height, c.offsetWidth].join("/"); });

  await p.locator(".agent-home .ct-who").first().waitFor({ timeout: 10000 }).catch(() => {});
  ok("the intro has its square", await p.locator(".agent-home .ct-who").count() === 1);
  await say("lonely figures at night");
  await p.waitForTimeout(250);
  ok("while it waits, Atlas says so", await p.locator(".ct-atlas.is-working .agent-think").count() === 1);
  await p.locator(".agent-task .agent-shim").waitFor({ timeout: 5000 });
  ok("the card says what it is doing now, on one line, inside the panel", /searching the library/.test(await p.locator(".agent-task").innerText()) && await fits(), await p.locator(".agent-task").innerText());
  await shot("1-working");
  await p.waitForFunction(() => document.querySelector(".ct-work .ct-more"), null, { timeout: 5000 });
  ok("what a step came to is said while the next one runs", await p.locator(".ct-atlas.is-working .ct-work .ct-more").count() >= 1 && await p.locator(".ct-say").count() === 0);
  await p.locator(".ct-say").waitFor({ timeout: 9000 });
  ok("the answer is swept in, not dropped in", await p.locator(".ct-msg .ct-w").count() > 5);
  ok("its buttons wait for it", await p.locator(".ct-msg .ct-late").evaluate((e) => parseFloat(e.style.getPropertyValue("--wait")) > 200 && getComputedStyle(e).opacity === "0"));
  const swept = Date.now(); await p.waitForFunction(() => !document.querySelector(".ct-w, .ct-late"), null, { timeout: 7000 }).catch(() => {});
  ok("and leaves plain text behind", await p.locator(".ct-w, .ct-late").count() === 0, (Date.now() - swept) + "ms");
  ok("a line for each step that found something", JSON.stringify(await p.locator(".ct-work .ct-more").allInnerTexts()) === JSON.stringify(["Found 303 images for “solitary figure”", "Narrowed to 3 images by solitary and figure"]), await p.locator(".ct-work .ct-more").allInnerTexts());
  ok("then the answer and its facts, without the line that only says the canvas shows them", await p.locator(".ct-msg .ct-say").count() === 1 && await p.locator(".ct-msg .ct-more").count() === 2);
  ok("with what it found", await p.locator(".works__pic").count() === 3);
  ok("one ATLAS to a turn, a square level with each", await p.evaluate(() => { const w = [...document.querySelectorAll(".ct-who")]; return w.length === 2 && w.every((e) => { const c = getComputedStyle(e, "::after"); return c.width === "7px" && c.borderRadius === "0px"; }); }));
  ok("green once the work is done", await p.evaluate(() => getComputedStyle(document.querySelector(".ct-atlas > .ct-who"), "::after").backgroundColor) === "rgb(126, 187, 28)");
  ok("the line joins them, at once", await p.evaluate(() => { const on = (s) => getComputedStyle(document.querySelector(s), "::before"); return on(".agent-home").display === "block" && on(".ct-you").display === "block" && on(".ct-atlas").display === "none" && parseFloat(on(".ct-you").animationDuration) <= 0.12; }));
  await shot("2-answer");
  const closed = await size();
  await p.locator(".agent-task__head").click(); await p.waitForTimeout(500);
  ok("the card opens onto every step", await p.locator(".agent-step").count() === 4);
  ok("its results are readable, not cut off", await p.evaluate(() => [...document.querySelectorAll(".agent-step__r")].filter((e) => e.textContent.length < 16).every((e) => e.scrollWidth <= e.clientWidth + 1)));
  ok("and nothing changes size", await size() === closed && await fits(), [closed, await size()]);
  await shot("3-steps");
  await p.locator(".agent-task__head").click(); await p.waitForTimeout(400);
  ok("nor when it closes", await size() === closed);

  await say("rilke"); await p.waitForTimeout(1200);
  const two = await media();
  ok("what narrows the canvas is said above the chat", /rainer maria rilke/i.test(await p.locator(".chatfilters").innerText()) && /^15 /.test(two), two);
  await say("this one is slow"); await p.waitForTimeout(500);
  await p.locator('.graph-ci__send[aria-label="Stop"]').click(); await p.waitForTimeout(400);
  ok("stop stops it", /^Stopped/.test(await p.locator(".ct-say").last().innerText()) && await p.locator('.graph-ci__send[aria-label="Send"]').count() === 1);
  await p.waitForTimeout(700);
  await shot("4-line");
  const back = p.locator('[aria-label="Revert to this message"]');
  ok("every request has its way back", await back.count() === 3);
  ok("in view without hovering", await p.evaluate(() => [...document.querySelectorAll(".ct-you__acts")].every((e) => getComputedStyle(e).opacity === "1")));
  await p.waitForTimeout(300);
  if (await p.evaluate(() => matchMedia("(hover: hover)").matches)) {
    await back.nth(1).hover(); await p.waitForTimeout(300);
    ok("pointing at it dims what would go, and only that", await p.evaluate(() => { const o = [...document.querySelectorAll(".ct-turn > .ct-atlas")].map((e) => +getComputedStyle(e).opacity); return o.length === 3 && o[0] === 1 && o[1] < 0.5 && o[2] < 0.5; }));
    await shot("4b-dims");
  }
  await back.nth(1).click(); await p.waitForTimeout(700);
  ok("the last reply left is in view", await p.evaluate(() => { const s = document.querySelector(".chatscroll").getBoundingClientRect(), r = document.querySelector(".ct-turn:last-of-type").getBoundingClientRect(); return r.bottom > s.top && r.top < s.bottom; }));
  ok("going back ends the chat just before it", await p.locator(".ct-turn").count() === 1);
  ok("puts the canvas back", /^3 /.test(await media()) && await p.locator(".chatfilters").count() === 0, await media());
  ok("and the words in the box", await p.inputValue(".graph-ci__text") === "rilke");
  await shot("5-went-back");
  await p.locator(".ct-aside button").click(); await p.waitForTimeout(300);
  ok("bring back undoes that, without saying it all again", await p.locator(".ct-turn").count() === 3 && await media() === two && await p.locator(".ct-w").count() === 0, await media());

  await p.setInputFiles('.graph-ci input[type="file"]', { name: "red.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(400);
  ok("an image waits as a chip, with its size", /red\.png\s*90×60/.test(await p.locator(".graph-ci .ct-chip").innerText()), await p.locator(".graph-ci .ct-chip").innerText().catch(() => null));
  await shot("6-attached");
  await say("posters like this"); await p.locator(".ct-turn").last().locator(".ct-say").waitFor({ timeout: 9000 }); await p.waitForTimeout(1500);
  ok("sent, it stays with the request", await p.locator(".ct-turn").last().locator(".ct-you .ct-chip img").count() === 1);
  ok("and is compared, within the kind it was asked about", /^The \d+ closest to red\.png/.test(await p.locator(".ct-say").last().innerText()), await p.locator(".ct-say").last().innerText());
  ok("saying how", /under poster, by (colour|look)/.test(await p.locator(".ct-turn").last().innerText()), await p.locator(".ct-turn").last().innerText());
  await p.waitForTimeout(400); await shot("7-image");
  const n = await p.locator(".ct-turn").count();
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(2800); await sheet();
  await p.locator(".histpill").click(); await p.waitForTimeout(500);
  await p.locator(".chat-hist__row").first().click(); await p.waitForTimeout(900);
  ok("kept in History, image and all", await p.locator(".ct-turn").count() === n && await p.locator(".ct-you .ct-chip img").count() === 1, await p.locator(".ct-turn").count());
  await p.locator('.ct-you [aria-label="Revert to this message"]').nth(1).click({ force: true }); await p.waitForTimeout(400);
  ok("and going back still works there", await p.locator(".ct-turn").count() === 1 && /^3 /.test(await media()), await media());

  /* Atlas is always there: New, and going back past the first request, both
     leave its introduction whole, time after time, under a head that says
     Agent again */
  const intro = () => p.evaluate(() => { const h = document.querySelector(".agent-home"), s = document.querySelector(".chatscroll"); const r = h?.getBoundingClientRect(); return !!h && r.height > 50 && getComputedStyle(h).opacity === "1" && /^Hi, I.m Atlas/.test(h.querySelector(".agent-home__say")?.textContent ?? "") && (document.querySelector(".ct-turn") || r.top >= s.getBoundingClientRect().top) ? true : [r?.height, h?.style.cssText]; });
  const head = () => p.locator(".graph-topic").innerText();
  const fresh = async (how) => { ok(how + ": Atlas introduces itself", await intro() === true, await intro()); ok(how + ": nothing else is left, the head says Agent", await p.locator(".ct-turn").count() === 0 && /^agent$/i.test(await head()), await head()); };
  for (const time of ["New", "New again"]) {
    await p.locator(".chathead button", { hasText: /^new$/i }).click(); await p.waitForTimeout(1300);
    await fresh(time);
    await say("rilke"); await p.waitForTimeout(1300);
    ok(time + ", then a request: the introduction stays above it", await intro() === true, await intro());
    ok("no line starts in empty space: the first square is the introduction's", await p.evaluate(() => { const w = document.querySelector(".ct-who"), h = document.querySelector(".agent-home"); return h.contains(w) && parseFloat(getComputedStyle(h, "::before").top) >= w.offsetTop + w.offsetHeight / 2; }));
  }
  await shot("8-after-new");
  await back.first().click(); await p.waitForTimeout(700);
  await fresh("Back past the first request"); await shot("9-back-to-start");
  ok("no errors", !errs.length, errs);
  await ctx.close();
}
await browser.close();
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
