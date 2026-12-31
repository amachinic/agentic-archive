import sharp from "sharp";
import { bytes, library, nameCase, pool } from "@/lib/abilities/records";
import { IS_HOSTED_READ_ONLY } from "@/lib/runtime";

export const maxDuration = 60;
/*
  GET /api/sheet?ids=1,2,3&title=…  a contact sheet: an A4 PDF, twenty to a
  page, numbered in the order given. The PDF is written here by hand (pages, a
  built-in font, JPEG images), which is all a contact sheet needs.
*/
const W = 595.28, H = 841.89, M = 36, COLS = 4, ROWS = 5, GAP = 12, TOP = 58, CAP = 30;
/* the built-in font's own letters: Windows Latin. Anything else is spelt plainly */
const CP: Record<string, number> = { "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159 };
const enc = (t: string) => [...t].map((c) => { const p = c.codePointAt(0)!; const v = p < 256 ? p : CP[c] ?? c.normalize("NFD").codePointAt(0)!; return v < 32 ? 32 : v < 256 ? v : 63; });
const str = (t: string) => "(" + enc(t).map((v) => (v === 40 || v === 41 || v === 92 ? "\\" + String.fromCharCode(v) : v > 126 ? "\\" + v.toString(8).padStart(3, "0") : String.fromCharCode(v))).join("") + ")";
/* Helvetica's widths, near enough to keep a line inside its column */
const wide = (t: string, size: number) => enc(t).reduce((s, v) => { const c = String.fromCharCode(v); return s + (/[iljtfrI.,:;'|! ()]/.test(c) ? 0.29 : /[mwMW@]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.69 : 0.55); }, 0) * size;
const cut = (t: string, size: number, max: number) => { if (wide(t, size) <= max) return t; let s = t; while (s && wide(s + "…", size) > max) s = s.slice(0, -1); return s.trimEnd() + "…"; };

export async function GET(req: Request) {
  const u = new URL(req.url), { all } = library(), title = (u.searchParams.get("title") ?? "").replace(/\s+/g, " ").trim().slice(0, 90) || "Contact sheet";
  const ids = (u.searchParams.get("ids") ?? "").split(",").map(Number).filter((i) => all.has(i)).slice(0, IS_HOSTED_READ_ONLY ? 80 : 120);
  if (!ids.length) return Response.json({ error: "no images to put on the sheet" }, { status: 400 });
  const pics = await pool(ids, 8, async (id) => { const { data, info } = await sharp(await bytes(id), { failOn: "none", limitInputPixels: 120_000_000 }).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").resize(420, 420, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; });

  const parts: Buffer[] = [], at: number[] = []; let size = 0;
  const put = (b: Buffer | string) => { const x = typeof b === "string" ? Buffer.from(b, "latin1") : b; parts.push(x); size += x.length; };
  const obj = (n: number, body: string, stream?: Buffer) => { at[n] = size; put(n + " 0 obj\n" + (stream ? body.replace(/>>$/, "/Length " + stream.length + ">>") : body) + (stream ? "\nstream\n" : "")); if (stream) { put(stream); put("\nendstream"); } put("\nendobj\n"); };
  put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const pages = Math.ceil(ids.length / (COLS * ROWS)), cw = (W - 2 * M - GAP * (COLS - 1)) / COLS, ch = (H - TOP - M - GAP * (ROWS - 1) - 6) / ROWS, box = ch - CAP;
  const F = 3, F2 = 4, P0 = 5, I0 = P0 + pages * 2, day = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  obj(1, "<</Type/Catalog/Pages 2 0 R>>"); obj(2, "<</Type/Pages/Count " + pages + "/Kids[" + Array.from({ length: pages }, (_, p) => P0 + p * 2 + " 0 R").join(" ") + "]>>");
  obj(F, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>"); obj(F2, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>");
  for (let p = 0; p < pages; p++) {
    const mine = ids.slice(p * COLS * ROWS, (p + 1) * COLS * ROWS), text = (x: number, y: number, s: number, t: string, f = "F1", g = 0) => "BT /" + f + " " + s + " Tf " + g + " g " + x.toFixed(1) + " " + y.toFixed(1) + " Td " + str(t) + " Tj ET\n";
    let c = text(M, H - M - 8, 13, cut(title, 13, W - 2 * M - 90), "F2") + text(M, H - M - 20, 7.5, ids.length + (ids.length === 1 ? " image" : " images") + ", " + day, "F1", 0.45); const no = p + 1 + " of " + pages; c += text(W - M - wide(no, 7.5), H - M - 8, 7.5, no, "F1", 0.45);
    mine.forEach((id, i) => {
      const k = p * COLS * ROWS + i, x = M + (i % COLS) * (cw + GAP), y = H - TOP - 6 - Math.floor(i / COLS) * (ch + GAP), pic = pics[k], r = all.get(id)!;
      if (pic) { const s = Math.min(cw / pic.w, box / pic.h), w = pic.w * s, h = pic.h * s; c += "q " + w.toFixed(2) + " 0 0 " + h.toFixed(2) + " " + x.toFixed(2) + " " + (y - box).toFixed(2) + " cm /I" + k + " Do Q\n"; }
      c += text(x, y - box - 11, 7.5, cut(k + 1 + "  " + r.title, 7.5, cw)) + text(x, y - box - 20.5, 6.5, cut([r.artist.map(nameCase).join(", "), r.period !== "undated" ? r.period : "", "no. " + id].filter(Boolean).join(", "), 6.5, cw), "F1", 0.45);
    });
    obj(P0 + p * 2, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 " + W + " " + H + "]/Contents " + (P0 + p * 2 + 1) + " 0 R/Resources<</Font<</F1 " + F + " 0 R/F2 " + F2 + " 0 R>>/XObject<<" + mine.map((_, i) => { const k = p * COLS * ROWS + i; return pics[k] ? "/I" + k + " " + (I0 + k) + " 0 R" : ""; }).join("") + ">>>>>>");
    obj(P0 + p * 2 + 1, "<<>>", Buffer.from(c, "latin1"));
  }
  pics.forEach((pic, k) => { if (pic) obj(I0 + k, "<</Type/XObject/Subtype/Image/Width " + pic.w + "/Height " + pic.h + "/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode>>", pic.data); else obj(I0 + k, "null"); });
  const n = I0 + pics.length, start = size;
  put("xref\n0 " + n + "\n0000000000 65535 f \n" + Array.from({ length: n - 1 }, (_, i) => String(at[i + 1]).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<</Size " + n + "/Root 1 0 R/Info<</Title" + str(title) + ">>>>\nstartxref\n" + start + "\n%%EOF\n");
  return new Response(new Uint8Array(Buffer.concat(parts)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline; filename=\"" + (title.replace(/[^\w -]+/g, "").trim() || "contact-sheet") + ".pdf\"", "Cache-Control": "public, max-age=3600" } });
}
