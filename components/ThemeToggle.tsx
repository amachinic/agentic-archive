"use client";

import { useEffect, useRef, useState } from "react";
import { IconSun, IconMoon } from "./icons";

/*
  Light / dark, the same control as on the portfolio (Luvsich): a bare sun or
  moon that names the mode you would switch TO. On a change the marks roll one
  way, like a drum: the next comes in from the top as the last leaves below.

  data-theme on <html> is the truth: the boot script in layout.tsx sets it
  before first paint, and every toggle on the page watches it, so two of them
  never disagree. The flip rides a View Transition where there is one, so the
  whole page cross-fades instead of swapping hard.
*/
type Theme = "dark" | "light";
const read = (): Theme => (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
const ROLL = 430; /* ms, a touch over the slide in globals.css */

const Sun = () => <IconSun width={14} height={14} />;
const Moon = () => <IconMoon width={12} height={14} />;

export default function ThemeToggle() {
  const [{ theme, rolling }, set] = useState<{ theme: Theme; rolling: boolean }>({ theme: "dark", rolling: false });
  const now = useRef<Theme>("dark");

  useEffect(() => {
    let timer = 0;
    now.current = read(); set({ theme: now.current, rolling: false });
    const mo = new MutationObserver(() => {
      const next = read(); if (next === now.current) return;
      now.current = next; set({ theme: next, rolling: true });
      clearTimeout(timer); timer = window.setTimeout(() => set({ theme: next, rolling: false }), ROLL);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { mo.disconnect(); clearTimeout(timer); };
  }, []);

  function toggle() {
    if (rolling) return;
    const next = read() === "dark" ? "light" : "dark", apply = () => document.documentElement.setAttribute("data-theme", next);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (doc.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(apply);
    else apply();
    try { localStorage.setItem("atlas-theme", next); } catch { /* blocked storage */ }
  }

  /* at rest the lower mark shows; while rolling both are still in their old
     places, and the drum brings the upper one down */
  const sunBelow = (theme === "dark") !== rolling, label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className={"theme-switch" + (rolling ? " is-rolling" : "")} onClick={toggle} title={label} aria-label={label}>
      <span className="theme-switch__window">
        <span className="theme-switch__drum">
          <span>{sunBelow ? <Moon /> : <Sun />}</span>
          <span>{sunBelow ? <Sun /> : <Moon />}</span>
        </span>
      </span>
    </button>
  );
}
