"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Piece from "./Piece";
import { unpack } from "@/lib/abilities/pack";
import type { Piece as PieceData } from "@/lib/abilities/types";

const asData = async (url: string) => {
  const b = await (await fetch(url)).blob();
  return new Promise<string>((done, no) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
};
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export default function ShowPage() {
  const [piece, setPiece] = useState<PieceData | null | undefined>(undefined), [say, setSay] = useState<Record<string, string>>({}), body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const read = () => void unpack(location.hash.slice(1)).then((p) => { setPiece(p); if (p) document.title = p.title; });
    read(); addEventListener("hashchange", read); return () => removeEventListener("hashchange", read);
  }, []);
  const tell = (k: string, s: string) => { setSay((x) => ({ ...x, [k]: s })); setTimeout(() => setSay((x) => ({ ...x, [k]: "" })), 2400); };
  /* one file that opens anywhere: the page as drawn, its pictures inside it */
  async function download() {
    if (!piece || !body.current) return;
    setSay((x) => ({ ...x, file: "Working…" }));
    try {
      const el = body.current.cloneNode(true) as HTMLElement;
      el.querySelectorAll("iframe").forEach((f) => f.remove());
      el.querySelectorAll("button").forEach((b) => { if (b.classList.contains("pc-pic")) { const s = document.createElement("span"); s.className = "pc-pic"; s.append(...b.childNodes); b.replaceWith(s); } else b.remove(); });
      const pics = [...el.querySelectorAll<HTMLImageElement | SVGImageElement>("img, image")], seen = new Map<string, Promise<string>>();
      await Promise.all(pics.map(async (p) => { const at = p instanceof SVGElement ? "href" : "src", url = p.getAttribute(at); if (!url) return; if (!seen.has(url)) seen.set(url, asData(url).catch(() => "")); const d = await seen.get(url)!; if (d) p.setAttribute(at, d); else p.remove(); p.removeAttribute("loading"); }));
      const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).map((r) => r.cssText).filter((t) => /(^|[\s,{])\.(pc|show)\b|^\.pc|^\.show/.test(t)).join("\n");
      const v = getComputedStyle(document.documentElement), vars = ["--text-primary", "--text-secondary", "--text-muted", "--surface", "--border", "--border-strong", "--bg", "--motion-duration", "--motion-ease"].map((n) => n + ":" + v.getPropertyValue(n)).join(";");
      const html = "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + safe(piece.title) + "</title><style>:root{" + vars + "}body{margin:0;background:var(--bg);color:var(--text-primary);font-family:system-ui,sans-serif}*{box-sizing:border-box}" + css + "</style><main class=\"show\">" + el.innerHTML + "</main></html>";
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([html], { type: "text/html" })); a.download = (piece.title.replace(/[^\p{L}\p{N} -]+/gu, "").trim() || "page") + ".html"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      tell("file", "Downloaded");
    } catch { tell("file", "That didn’t work"); }
  }
  if (piece === undefined) return null;
  if (!piece) return <div className="show__in show__empty"><p>This link has no page in it. It may have been cut short when it was copied.</p><p><Link href="/">Go to the archive</Link></p></div>;
  return (
    <div className="show__in">
      <div className="show__bar"><Link href="/">The archive</Link><div>
        <button type="button" onClick={() => void navigator.clipboard.writeText(location.href).then(() => tell("link", "Copied"), () => tell("link", "Couldn’t copy"))}>{say.link || "Copy the link"}</button>
        <button type="button" disabled={say.file === "Working…"} onClick={() => void download()}>{say.file || "Download the page"}</button>
        {!!piece.ids?.length && <a href={"/api/sheet?ids=" + piece.ids.join(",") + "&title=" + encodeURIComponent(piece.title)} target="_blank" rel="noreferrer">Contact sheet</a>}
      </div></div>
      <div ref={body}><Piece piece={piece} wide /></div>
    </div>
  );
}
