/*
  Colour and light, read from the picture.

  A museum's search matches the words in its records, and "blue" is hardly
  ever one of them: asked for "Oskar Schlemmer blue" the Art Institute answers
  with O'Keeffe's Blue and Green Music. So a colour or a light asked of the
  outside sources is measured on each candidate's own thumbnail instead.
*/
import sharp from "sharp";
import type { Candidate } from "./sources";

export const COLOURS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "monochrome"] as const;
export const LIGHTS = ["dark", "low contrast", "high contrast", "bright"] as const;
export type Colour = (typeof COLOURS)[number];
export type Light = (typeof LIGHTS)[number];

/* where each colour starts on the wheel, in degrees; red wraps round */
const WHEEL: [number, Colour][] = [[15, "red"], [42, "orange"], [68, "yellow"], [160, "green"], [195, "teal"], [250, "blue"], [290, "purple"], [345, "pink"], [361, "red"]];

export type Tone = {
  /* how much of the picture is each colour, 0 to 1 */
  share: Partial<Record<Colour, number>>;
  chroma: number; mean: number; range: number;
  /* read from a preview a few pixels wide, which averages extremes away */
  tiny: boolean;
};

export function toneOf(px: Uint8Array | Buffer, tiny = false): Tone {
  const count = Math.floor(px.length / 3) || 1;
  const share: Partial<Record<Colour, number>> = {};
  const luma: number[] = [];
  let chroma = 0, sum = 0;
  for (let i = 0; i + 2 < px.length; i += 3) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma.push(l); sum += l;
    if (max < 0.15 || d / max < (tiny ? 0.16 : 0.24)) continue; /* grey, black or white */
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
    const name = WHEEL.find(([to]) => h < to)![1];
    share[name] = (share[name] ?? 0) + 1 / count;
    chroma += 1 / count;
  }
  luma.sort((a, b) => a - b);
  const at = (q: number) => luma[Math.min(luma.length - 1, Math.floor(q * luma.length))] ?? 0;
  return { share, chroma, mean: sum / count, range: at(0.95) - at(0.05), tiny };
}

/** how strongly a picture is that colour, 0 when it is not */
export function colourScore(t: Tone, c: Colour): number {
  if (c === "monochrome") return t.chroma < 0.1 ? 1 - t.chroma : 0;
  const s = t.share[c] ?? 0;
  return s >= 0.18 ? s : 0;
}
export function hasLight(t: Tone, l: Light): boolean {
  switch (l) {
    case "dark": return t.mean < 0.33;
    case "bright": return t.mean > 0.66;
    case "high contrast": return t.range >= (t.tiny ? 0.45 : 0.68);
    case "low contrast": return t.range < (t.tiny ? 0.2 : 0.4);
  }
}

async function read(c: Candidate): Promise<Tone | null> {
  try {
    let bytes: Buffer;
    /* the Art Institute sends a preview inside its record and asks not to be
       hit for pictures in bulk, so its own preview is what is read */
    const inline = c.preview?.match(/^data:image\/\w+;base64,(.+)$/)?.[1];
    if (inline) bytes = Buffer.from(inline, "base64");
    else {
      if (!c.thumbUrl || !c.thumbUrl.startsWith("https://")) return null;
      const r = await fetch(c.thumbUrl, { headers: { Accept: "image/*" }, signal: AbortSignal.timeout(7_000) });
      if (!r.ok) return null;
      bytes = Buffer.from(await r.arrayBuffer());
    }
    const s = sharp(bytes, { limitInputPixels: 60_000_000 }).flatten({ background: "#ffffff" }).toColourspace("srgb");
    return toneOf(await (inline ? s : s.resize(40, 40, { fit: "fill" })).removeAlpha().raw().toBuffer(), !!inline);
  } catch { return null; }
}

/** the tone of every candidate, read a dozen at a time; null where a picture
    could not be read */
export async function tones(items: Candidate[]): Promise<(Tone | null)[]> {
  const out: (Tone | null)[] = new Array(items.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(12, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await read(items[i]); }
  }));
  return out;
}
