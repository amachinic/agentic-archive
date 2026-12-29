"use client";

/*
  The skill tree: everything Atlas can do and could do, as a place to move
  through. Three dimensions to turn, and a fourth, time: Now, Next, Later.
  The facts are lib/skills.ts; where each stands is lib/skill-space.ts.

  Nothing here changes Atlas. A plan is a sketch, kept in this browser: any
  step can be taken back, and adding something brings along what it rests on.

  Drawn on a plain 2D canvas with its own small projection: about seventy
  points do not need a 3D library. It draws only while it is on screen.
*/

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AGENTS, LEADS, NODE, NODES, SKILLS, SKILL_OF, STAGES, isAbility, withNeeds, without, type SkillNode, type Stage } from "@/lib/skills";
import { DEPTH, PLACE, type V3 } from "@/lib/skill-space";
import { opacityAt, stillAt } from "./ArchetypePix";
import { IconPlus, IconX, IconUndo, IconRefresh } from "./icons";

const STAR = "M87.97,33.82c-.88-8.75-.81-18.25-.74-27.44.01-1.48.04-6.37.04-6.37l-6.27-.08.02,1.98c.02,1.92.05,3.86.08,5.82.11,6.86.23,13.96-.23,20.71-1.98,29.07-13.51,56.01-32.49,75.87-13.46,14.09-29.94,24.2-48.52,29.9v14.34c20.94-21.43,46.24-33.43,75.33-35.7,3.2-.41,6.68-.63,10.26-.63,24.45,0,53.36,10.15,71.93,25.24,5.47,4.45,10.26,8.93,14.48,13.49v-15.84c-18.75-5.35-36.08-15.44-49.91-29.42-19.29-19.22-31.36-44.75-33.97-71.88Z";
const HOME = { yaw: 2.53, pitch: 0.42, dist: 13.8, at: [0, 2.6, 0] as V3 };
const KIND = { agent: "Agent", skill: "Skill", area: "Area", capability: "Capability", combination: "Combination" } as const;
const STATE = { today: "Works now", started: "Started", idea: "Not built" } as const;
const MODE = new Map(SKILLS.map((s) => [s.id as string, s.mode]));
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => 1 - (1 - t) ** 3;
const DUST = Array.from({ length: 620 }, (_, i) => [hash(i + 1), hash(i + 400), hash(i + 900), hash(i + 1300)]);
const CUBE = 30;

const Mark = ({ n, planned }: { n: { stage: Stage; kind?: string }; planned?: boolean }) =>
  <i className={"skt-mark is-" + n.stage + (n.kind === "combination" ? " is-join" : "") + (planned ? " is-planned" : "")} aria-hidden />;

export default function SkillTree({ readOnly, overlay, onTry, onClose }: {
  /** on the read-only copy, say what needs the full build */
  readOnly?: boolean;
  /** opened over another page: fills the screen, and closing leaves */
  overlay?: boolean; onTry?: (say: string) => void; onClose?: () => void;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), side = useRef<HTMLElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [set, setSet] = useState<string | null>(null);
  const [time, setTime] = useState<Stage>(2);
  const [list, setList] = useState(false);
  const [full, setFull] = useState(false);
  const [copied, setCopied] = useState(false);
  /* the plan and every plan before it, so any step can be taken back */
  const [past, setPast] = useState<{ all: string[][]; i: number }>({ all: [[]], i: 0 });
  const plan = past.all[past.i];

  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem("atlas-skill-plan") ?? "[]"); if (Array.isArray(v) && v.length) setPast({ all: [[], v.filter((x) => NODE.has(x))], i: 1 }); } catch { /* a fresh plan */ }
  }, []);
  const write = (all: string[][], i: number) => {
    setPast({ all, i });
    try { localStorage.setItem("atlas-skill-plan", JSON.stringify(all[i])); } catch { /* not kept */ }
  };
  const change = (next: string[]) => write([...past.all.slice(0, past.i + 1), next], past.i + 1);
  const step = (d: 1 | -1) => { const i = past.i + d; if (past.all[i]) write(past.all, i); };
  const wanted = (ids: string[]) => [...new Set([...plan, ...[...withNeeds(ids)].filter((x) => isAbility(x) && NODE.get(x)!.stage > 0)])];
  const togglePlan = (id: string) => change(plan.includes(id) ? without(plan, id) : wanted([id]));

  const agent = AGENTS.find((a) => a.id === set);
  const lit = useMemo(() => {
    if (sel) { const s = withNeeds([sel]); LEADS.get(sel)!.forEach((x) => s.add(x)); if (NODE.get(sel)!.kind === "skill") NODES.forEach((x) => { if (SKILL_OF[x.id] === sel) s.add(x.id); }); return s; }
    if (agent) return withNeeds(agent.picks);
    if (set === "plan" && plan.length) return withNeeds(plan);
    return null;
  }, [sel, agent, set, plan]);

  /* what the drawing reads; React never re-renders for a frame */
  const live = useRef({ lit, sel, time, plan: new Set(plan), full, panel: false });
  live.current = { lit, sel, time, plan: new Set(plan), full, panel: !!(sel || set) };
  const cam = useRef({ ...HOME, to: { ...HOME }, touched: false, hover: null as string | null, spots: [] as { id: string; x: number; y: number; r: number; w: number; z: number }[] });

  const pick = useCallback((id: string | null, face = true) => {
    setSel(id); cam.current.touched = true;
    if (!id) return;
    const stage = NODE.get(id)!.stage;
    setTime((t) => (stage > t ? stage : t));
    const c = cam.current, p = PLACE.get(id)!, n = NODE.get(id)!;
    c.to.at = [...p]; c.to.dist = Math.min(c.to.dist, n.kind === "agent" || n.kind === "skill" ? 9 : 7.4);
    /* chosen by name: turn its branch to the front, reaching left, clear of
       the panel. Chosen by hand: leave the view as the hand had it. */
    if (face && Math.hypot(p[0], p[2]) > 1.2) { const want = -Math.PI / 2 - 0.9 - Math.atan2(p[2], p[0]), turn = Math.PI * 2; c.to.yaw = want + Math.round((c.to.yaw - want) / turn) * turn; }
  }, []);
  const reset = () => { const c = cam.current; c.to = { ...HOME, at: [...HOME.at], yaw: HOME.yaw + Math.round((c.yaw - HOME.yaw) / (Math.PI * 2)) * Math.PI * 2 }; setSel(null); };
  const show = (id: string | null) => {
    setSet(id); reset();
    /* room for a whole agent beside its panel */
    if (id) cam.current.to.dist = 17.5;
    if (id && id !== "atlas") setTime(2);
  };
  const zoom = (k: number) => { const c = cam.current; c.touched = true; c.to.dist = clamp(c.to.dist * k, 2.4, 34); };

  /* full screen is the browser's top layer, so no panel can sit over it and
     the drawing is never rebuilt */
  const setScreen = useCallback((on: boolean) => {
    const el = box.current; if (!el) return;
    if (on) { el.setAttribute("popover", "manual"); try { el.showPopover(); } catch { /* fixed is enough */ } canvas.current?.focus(); }
    else { try { el.hidePopover(); } catch { /* already */ } el.removeAttribute("popover"); }
    setFull(on);
  }, []);
  useEffect(() => { if (overlay) setScreen(true); }, [overlay, setScreen]);
  const leave = () => { if (overlay) onClose?.(); else setScreen(false); };

  const attempt = (say: string) => { if (onTry) onTry(say); else router.push("/?ask=" + encodeURIComponent(say)); };
  const copyPlan = async () => {
    const text = "Skill tree plan\n" + [1, 2].map((s) => plan.map((p) => NODE.get(p)!).filter((n) => n.stage === s)
      .map((n) => "- " + n.name + " (" + STAGES[s].toLowerCase() + "): " + n.does + " Needs: " + n.needs.map((x) => NODE.get(x)!.name).join(", ")).join("\n")).filter(Boolean).join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* no clipboard */ }
  };

  /* ---- the drawing ---- */
  useEffect(() => {
    const el = canvas.current!, g = el?.getContext("2d")!;
    if (list || !g) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const star = new Path2D(STAR);
    let W = 0, H = 0, raf = 0, seen = false, began = 0, last = 0, grown = 0, shift = 0, lift = 0;
    let ink = "240,240,240", ground = "0,0,0", mark = "126,187,28", dark = true, sans = "sans-serif", mono = "monospace";
    const glow = new Map<string, number>(NODES.map((n) => [n.id, 1]));
    const widths = new Map<string, number>();

    const rgb = (name: string) => { g.fillStyle = "#000"; g.fillStyle = getComputedStyle(el).getPropertyValue(name).trim() || "#888"; const h = String(g.fillStyle); return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(","); };
    const paint = () => { ink = rgb("--text-primary"); ground = rgb("--bg"); mark = rgb("--processing-accent"); dark = document.documentElement.dataset.theme === "dark"; const s = getComputedStyle(el); sans = s.fontFamily; mono = s.getPropertyValue("--font-mono"); widths.clear(); };
    const size = () => { const r = el.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; el.width = W * d; el.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
    paint(); size();
    const mo = new MutationObserver(paint); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const ro = new ResizeObserver(size); ro.observe(el);
    document.fonts?.ready.then(() => widths.clear());

    const frame = (now: number) => {
      raf = seen ? requestAnimationFrame(frame) : 0;
      if (!began) began = now;
      const dt = Math.min(50, now - (last || now)), c = cam.current, L = live.current; last = now;
      const k = calm ? 1 : 1 - Math.exp(-dt / 170);
      if (!c.touched && !calm) c.to.yaw += dt * 0.000045;
      c.yaw += (c.to.yaw - c.yaw) * k; c.pitch += (c.to.pitch - c.pitch) * k; c.dist += (c.to.dist - c.dist) * k;
      c.at = c.at.map((v, i) => v + (c.to.at[i] - v) * k) as V3;
      grown += (L.time - grown) * (calm ? 1 : 1 - Math.exp(-dt / 320));
      const open = calm ? 99 : (now - began) / 260;
      /* the panel takes a side, so the middle moves out from under it */
      const wide = W > 640, p = L.panel ? side.current : null;
      shift += ((p && wide ? -p.offsetWidth / 2 : 0) - shift) * k; lift += ((p && !wide ? -p.offsetHeight / 2 : 0) - lift) * k;

      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), F = Math.min(H * 1.2, W * 1.15);
      const eye = (v: V3): V3 => { const x = v[0] - c.at[0], y = v[1] - c.at[1], z = v[2] - c.at[2], x1 = x * cy - z * sy, z1 = x * sy + z * cy; return [x1, y * cp - z1 * sp, y * sp + z1 * cp + c.dist]; };
      const flat = (e: V3) => { const s = F / Math.max(e[2], 0.05); return { x: W / 2 + shift + e[0] * s, y: H / 2 + lift - e[1] * s, s, z: e[2] }; };
      const fog = (z: number) => clamp(1.25 - (z - c.dist + 3) / 11, 0.2, 1) * clamp((z - 0.6) / 1.4, 0, 1);

      g.clearRect(0, 0, W, H);
      /* light behind the trunk */
      const mid = flat(eye([0, 1.6, 0]));
      if (mid.z > 0.5) {
        const r = Math.min(mid.s * 6.5, W * 1.5), wash = g.createRadialGradient(mid.x, mid.y, 0, mid.x, mid.y, r);
        wash.addColorStop(0, `rgba(${ink},${dark ? 0.085 : 0.05})`); wash.addColorStop(1, `rgba(${ink},0)`);
        g.fillStyle = wash; g.fillRect(0, 0, W, H);
      }
      /* dust that wraps round wherever you go: the space has no edge */
      for (const [a, b, d, e] of DUST) {
        const rise = calm ? 0 : now * 0.00009 * (0.4 + e);
        const at = [a * CUBE, b * CUBE + rise, d * CUBE].map((v, i) => { const m = (v - c.at[i]) % CUBE; return c.at[i] + (m < 0 ? m + CUBE : m) - CUBE / 2; }) as V3;
        const s = flat(eye(at)); if (s.z < 0.6) continue;
        const px = clamp(s.s * (0.018 + e * 0.03), 0.7, 3.2);
        g.fillStyle = `rgba(${ink},${(0.14 + e * 0.5) * clamp(1.5 - s.z / 24, 0, 1)})`; g.fillRect(s.x, s.y, px, px);
      }

      /* where everything is this moment: a thing grows out of what it needs */
      const spot = new Map<string, { x: number; y: number; s: number; z: number; v: V3; on: number; a: number }>();
      const hot = c.hover && !L.sel ? withNeeds([c.hover]) : null;
      for (const n of NODES) {
        const on = ease(clamp(grown - n.stage + 1, 0, 1)) * ease(clamp(open - DEPTH.get(n.id)!, 0, 1));
        const from = n.needs.length ? spot.get(n.needs[0])?.v ?? PLACE.get(n.needs[0])! : PLACE.get(n.id)!, to = PLACE.get(n.id)!;
        const v = to.map((x, i) => from[i] + (x - from[i]) * on) as V3;
        const want = L.lit ? (L.lit.has(n.id) ? 1 : 0.14) : hot && !hot.has(n.id) ? 0.4 : 1;
        glow.set(n.id, glow.get(n.id)! + (want - glow.get(n.id)!) * k);
        const f = flat(eye(v)); spot.set(n.id, { ...f, v, on, a: fog(f.z) * on * glow.get(n.id)! });
      }

      /* the trunk */
      g.lineWidth = 1;
      for (let i = 0; i < 7; i++) {
        g.beginPath();
        for (let j = 0; j <= 14; j++) {
          const t = j / 14, r = 0.05 + (1 - t) ** 2 * 1.5, q = i * 0.9 + t * 2.6 * (i % 2 ? 1 : -1);
          const s = flat(eye([Math.cos(q) * r, -7 + t * 7, Math.sin(q) * r])); if (s.z < 0.6) break;
          if (j) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y);
        }
        const top = flat(eye([0, 0, 0])), foot = flat(eye([0, -6, 0])), fade = g.createLinearGradient(0, top.y, 0, foot.y + 0.01);
        fade.addColorStop(0, `rgba(${ink},${0.4 * clamp(open, 0, 1)})`); fade.addColorStop(1, `rgba(${ink},0)`);
        g.strokeStyle = fade; g.stroke();
      }

      /* the lines */
      for (const n of NODES) {
        const b = spot.get(n.id)!; if (b.on < 0.02) continue;
        n.needs.forEach((id, i) => {
          const a = spot.get(id)!; if (a.z < 0.6 || b.z < 0.6) return;
          const join = n.kind === "combination", cross = i > 0 && !join;
          const both = Math.min(a.a, b.a), strong = L.lit ? L.lit.has(n.id) && L.lit.has(id) : !!hot?.has(n.id) && hot.has(id);
          const m = flat(eye(a.v.map((v, x) => (v + b.v[x]) / 2 * (x === 1 ? 1 : 0.94) + (x === 1 ? (join ? 0.35 : -0.12) : 0)) as V3));
          const planned = L.plan.has(n.id) && (L.plan.has(id) || NODE.get(id)!.stage === 0);
          const base = strong ? 0.8 : join || cross ? 0.13 : n.stage === 0 ? 0.5 : 0.26;
          g.strokeStyle = `rgba(${planned ? mark : ink},${(planned ? Math.max(base, 0.6) : base) * both})`;
          g.lineWidth = clamp((n.kind === "skill" ? 0.045 : 0.018) * b.s, 0.6, n.kind === "skill" ? 3 : 1.5);
          g.setLineDash(n.stage > 0 ? [3, 4] : []);
          g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(m.x, m.y, b.x, b.y); g.stroke();
          /* what works is alive: light runs along it */
          if (!calm && n.stage === 0 && i === 0 && both > 0.25) {
            const t = (now * 0.00022 + hash(DEPTH.get(n.id)! * 7 + n.name.length * 3)) % 1, u = 1 - t, px = clamp(b.s * 0.045, 1.4, 4);
            g.fillStyle = `rgba(${ink},${Math.sin(t * Math.PI) * both * 0.9})`;
            g.fillRect(u * u * a.x + 2 * u * t * m.x + t * t * b.x - px / 2, u * u * a.y + 2 * u * t * m.y + t * t * b.y - px / 2, px, px);
          }
        });
      }
      g.setLineDash([]);

      /* the points, far to near */
      const order = NODES.filter((n) => spot.get(n.id)!.on > 0.04 && spot.get(n.id)!.z > 0.6).sort((a, b) => spot.get(b.id)!.z - spot.get(a.id)!.z);
      c.spots = [];
      for (const n of order) {
        const s = spot.get(n.id)!, planned = L.plan.has(n.id), picked = L.sel === n.id, near = picked || c.hover === n.id;
        const half = clamp(s.s * ({ agent: 0.36, skill: 0.27, area: 0.055, capability: 0.095, combination: 0.125 }[n.kind]), n.kind === "area" ? 2 : 3, 46) * (0.4 + 0.6 * s.on) * (near ? 1.15 : 1);
        const col = planned ? mark : ink;
        if (n.stage === 0 && n.kind !== "area" || near || planned) {
          const r = half * (n.kind === "agent" || n.kind === "skill" ? 2.6 : 4), halo = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
          halo.addColorStop(0, `rgba(${col},${(dark ? 0.3 : 0.12) * s.a})`); halo.addColorStop(1, `rgba(${col},0)`);
          g.fillStyle = halo; g.fillRect(s.x - r, s.y - r, r * 2, r * 2);
        }
        g.save(); g.translate(s.x, s.y);
        if (n.kind === "agent") {
          const q = (half * 2) / 176; g.scale(q, q); g.translate(-85.8, -77.5); g.fillStyle = `rgba(${ink},${s.a})`; g.fill(star);
        } else if (n.kind === "skill") {
          const cell = (half * 2) / 5, mode = MODE.get(n.id)!, tick = Math.floor((now - began) / 95);
          for (let i = 0; i < 25; i++) {
            const o = calm ? (stillAt(mode, i) ? 0.95 : 0.08) : opacityAt(mode, i, mode === "forms" ? now - began : tick * 95, tick);
            g.fillStyle = `rgba(${ink},${o * s.a})`; g.fillRect(-half + (i % 5) * cell + cell * 0.09, -half + Math.floor(i / 5) * cell + cell * 0.09, cell * 0.82, cell * 0.82);
          }
        } else {
          if (n.kind === "combination") g.rotate(Math.PI / 4);
          /* solid ground first, so no line shows through a hollow one */
          g.fillStyle = `rgba(${ground},${s.on})`; g.fillRect(-half, -half, half * 2, half * 2);
          if (n.kind === "area") { g.fillStyle = `rgba(${ink},${s.a * 0.75})`; g.fillRect(-half, -half, half * 2, half * 2); }
          else {
            g.lineWidth = 1; g.strokeStyle = `rgba(${col},${s.a * (n.stage === 2 && !planned ? 0.6 : 1)})`; g.strokeRect(-half, -half, half * 2, half * 2);
            const fill = n.stage === 0 || planned ? half : n.stage === 1 ? half * 0.42 : 0;
            g.fillStyle = `rgba(${col},${s.a})`; if (fill) g.fillRect(-fill, -fill, fill * 2, fill * 2);
          }
        }
        g.restore();
        if (picked) { const r = half * (n.kind === "combination" ? 1.5 : 1) + 6; g.strokeStyle = `rgba(${ink},${0.55 * s.on})`; g.lineWidth = 1; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(s.x + x * r, s.y + y * (r - 5)); g.lineTo(s.x + x * r, s.y + y * r); g.lineTo(s.x + x * (r - 5), s.y + y * r); g.stroke(); } }
        c.spots.push({ id: n.id, x: s.x, y: s.y, r: half, w: 0, z: s.z });
      }

      /* names: the ones that matter first, and never one on another */
      const rank = (n: SkillNode) => (L.sel === n.id ? 0 : c.hover === n.id ? 1 : n.kind === "agent" || n.kind === "skill" ? 2 : L.lit?.has(n.id) ? 3 : n.kind === "combination" ? 5 : n.kind === "area" ? 4 : 6) * 100 + spot.get(n.id)!.z;
      const taken = c.spots.map((s) => [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r, s.id] as [number, number, number, number, string]);
      const edge = p && wide ? W - p.offsetWidth - 14 : W;
      g.textBaseline = "middle";
      for (const n of [...order].sort((a, b) => rank(a) - rank(b))) {
        const s = spot.get(n.id)!, must = L.sel === n.id || c.hover === n.id, big = n.kind === "skill" || n.kind === "agent";
        if (!must && (s.a < 0.3 || (!big && s.s < (n.kind === "area" ? 30 : n.kind === "combination" ? 38 : 47)))) continue;
        const px = big ? clamp(s.s * 0.24, 13, 19) : n.kind === "area" ? 10 : 12;
        g.font = (n.kind === "area" ? "400 " + px + "px " + mono : "400 " + px + "px " + sans);
        const text = n.kind === "area" ? n.name.toUpperCase() : n.name, id = text + px.toFixed(1);
        if (!widths.has(id)) widths.set(id, g.measureText(text).width);
        const w = widths.get(id)!, spotted = c.spots.find((x) => x.id === n.id)!, r = spotted.r * (n.kind === "combination" ? 1.42 : 1), h = px * 0.62 + 2;
        const ways: [number, number][] = big ? [[s.x - w / 2, s.y + r + h + 3], [s.x + r + 8, s.y], [s.x - r - 8 - w, s.y], [s.x - w / 2, s.y - r - h - 3]] : [[s.x + r + 7, s.y], [s.x - r - 7 - w, s.y], [s.x - w / 2, s.y + r + h + 2], [s.x - w / 2, s.y - r - h - 2]];
        const spare = ways.find(([x, y]) => x > 6 && x + w < edge - 6 && y - h > 52 && y + h < H - 50 && !taken.some((t) => t[4] !== n.id && x - 3 < t[2] && x + w + 3 > t[0] && y - h < t[3] && y + h > t[1])) ?? (must || (big && s.a > 0.5 && s.y + r + h * 2 < H - 50) ? ways[0] : null);
        if (!spare) continue;
        const [x, y] = spare; taken.push([x, y - h, x + w, y + h, n.id + "~"]);
        g.fillStyle = `rgba(${ink},${must ? 1 : clamp(s.a * (n.kind === "area" ? 0.7 : n.stage === 0 || big ? 1.05 : 0.8), 0, 1)})`;
        g.fillText(text, x, y);
      }
    };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !raf) { last = 0; raf = requestAnimationFrame(frame); } }, { threshold: 0.15 });
    io.observe(el);

    /* the hand: one finger or button turns, two move and pinch */
    const hands = new Map<number, { x: number; y: number }>(); let moved = 0;
    const hit = (x: number, y: number) => cam.current.spots.map((s) => ({ s, d: Math.hypot(s.x - x, s.y - y) - s.r })).filter((o) => o.d < 13).sort((a, b) => a.d - b.d)[0]?.s.id ?? null;
    const local = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const slide = (dx: number, dy: number) => {
      const c = cam.current, q = c.dist / Math.min(H * 1.2, W * 1.15), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
      const x = -dx * q, y = dy * q; c.to.at = [c.to.at[0] + x * cy - y * sp * sy, c.to.at[1] + y * cp, c.to.at[2] - x * sy - y * sp * cy];
    };
    const down = (e: PointerEvent) => { hands.set(e.pointerId, local(e)); moved = hands.size > 1 ? 99 : 0; try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } };
    const move = (e: PointerEvent) => {
      const at = local(e), was = hands.get(e.pointerId), c = cam.current;
      if (!was) { c.hover = e.pointerType === "touch" ? null : hit(at.x, at.y); el.style.cursor = c.hover ? "pointer" : "grab"; return; }
      const dx = at.x - was.x, dy = at.y - was.y; moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 4) return;
      c.touched = true; c.hover = null; el.style.cursor = "grabbing";
      if (hands.size > 1) {
        const other = [...hands].find(([id]) => id !== e.pointerId)![1];
        c.to.dist = clamp(c.to.dist * Math.hypot(was.x - other.x, was.y - other.y) / Math.max(1, Math.hypot(at.x - other.x, at.y - other.y)), 2.4, 34); slide(dx / 2, dy / 2);
      } else if (e.shiftKey || e.buttons === 2 || e.buttons === 4) slide(dx, dy);
      else { c.to.yaw += dx * 0.0062; c.to.pitch = clamp(c.to.pitch + dy * 0.0052, -0.5, 1.45); }
      hands.set(e.pointerId, at);
    };
    const up = (e: PointerEvent) => {
      const at = hands.get(e.pointerId); hands.delete(e.pointerId); el.style.cursor = "grab";
      if (at && moved < 4 && e.type === "pointerup") { pick(hit(at.x, at.y), false); }
    };
    /* on the page the wheel still scrolls the page; ctrl, a pinch or full screen zooms */
    const wheel = (e: WheelEvent) => { if (!live.current.full && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); const c = cam.current; c.touched = true; c.to.dist = clamp(c.to.dist * Math.exp(clamp(e.deltaY, -80, 80) * (e.ctrlKey ? 0.008 : 0.0022)), 2.4, 34); };
    const out = () => { cam.current.hover = null; }, menu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", out); el.addEventListener("wheel", wheel, { passive: false }); el.addEventListener("contextmenu", menu);
    return () => {
      cancelAnimationFrame(raf); seen = false; io.disconnect(); ro.disconnect(); mo.disconnect();
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", out); el.removeEventListener("wheel", wheel); el.removeEventListener("contextmenu", menu);
    };
  }, [list, pick]);

  /* arrows go to the nearest thing that way, as on a game's map */
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { if (sel) setSel(null); else if (set) show(null); else if (full) leave(); else return; e.stopPropagation(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); step(e.shiftKey ? 1 : -1); return; }
    if (e.target !== canvas.current) return;
    if (e.key === "+" || e.key === "=") zoom(0.8); else if (e.key === "-") zoom(1.25);
    const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!way) return;
    e.preventDefault();
    const spots = cam.current.spots, from = spots.find((s) => s.id === sel);
    if (!from) { pick("atlas"); return; }
    const best = spots.filter((s) => s !== from).map((s) => { const x = s.x - from.x, y = s.y - from.y, on = x * way[0] + y * way[1], off = Math.abs(x * way[1]) + Math.abs(y * way[0]); return { id: s.id, on, cost: on + off * 2 }; })
      .filter((o) => o.on > 6).sort((a, b) => a.cost - b.cost)[0];
    if (best) pick(best.id, false);
  };

  const n = sel ? NODE.get(sel)! : null;
  const chips = (label: string, ids: string[]) => ids.length > 0 && (
    <div className="skt-rel"><span className="mono-label">{label}</span>
      <div>{ids.map((id) => <button key={id} className="skt-chip" onClick={() => pick(id)}><Mark n={NODE.get(id)!} planned={plan.includes(id)} />{NODE.get(id)!.name}</button>)}</div>
    </div>
  );
  const picks = agent ? [...withNeeds(agent.picks)].filter(isAbility).map((x) => NODE.get(x)!) : [];
  const rows = (items: SkillNode[], remove?: boolean) => (
    <ul className="skt-rows">{[...items].sort((a, b) => a.stage - b.stage).map((x) => (
      <li key={x.id}><button onClick={() => pick(x.id)}><Mark n={x} planned={plan.includes(x.id)} />{x.name}</button>
        {remove && <button className="skt-less" aria-label={"Remove " + x.name} onClick={() => togglePlan(x.id)}><IconX width={11} height={11} /></button>}</li>
    ))}</ul>
  );

  return (
    <div ref={box} className={"skt" + (full ? " is-full" : "") + (list ? " is-list" : "")} onKeyDown={keys} role="group" aria-label="Skill tree">
      <div className="skt-top">
        <div className="skt-agents" role="group" aria-label="Show an agent">
          <button aria-pressed={!set} onClick={() => show(null)}>Everything</button>
          {AGENTS.map((a) => <button key={a.id} aria-pressed={set === a.id} onClick={() => show(set === a.id ? null : a.id)}>{a.name}</button>)}
          <button aria-pressed={set === "plan"} onClick={() => show(set === "plan" ? null : "plan")}>My plan{plan.length > 0 && <b>{plan.length}</b>}</button>
        </div>
        <div className="skt-tools">
          <button onClick={() => { setList((v) => !v); setSel(null); }}>{list ? "Tree" : "List"}</button>
          <button onClick={() => (full ? leave() : setScreen(true))}>{full ? "Close" : "Full screen"}</button>
        </div>
      </div>

      {list ? (
        <div className="skt-list">
          {SKILLS.map((s) => (
            <section key={s.id}><h4>{s.name}</h4><p>{s.does}</p>
              {s.areas.map((a) => <div key={a.id}><span className="mono-label">{a.name}</span>{rows(a.caps.map((c) => NODE.get(c.id)!).filter((c) => c.stage <= time && (!lit || sel || lit.has(c.id))))}</div>)}
            </section>
          ))}
          <section><h4>Combinations</h4><p>What becomes possible when skills meet.</p>{rows(NODES.filter((x) => x.kind === "combination" && x.stage <= time && (!lit || sel || lit.has(x.id))))}</section>
        </div>
      ) : (
        <canvas ref={canvas} tabIndex={0} role="img" aria-label="Atlas at the centre, with its four skills branching out. Use the arrow keys to move between them, or the List button to read them." />
      )}

      {(n || set) && (
        <aside ref={side} className="skt-side" key={sel ?? set}>
          <button className="skt-x" aria-label="Close" onClick={() => (n ? setSel(null) : show(null))}><IconX width={12} height={12} /></button>
          {n ? (
            <>
              <span className="mono-label">{n.kind === "capability" ? NODE.get(SKILL_OF[n.id])!.name : KIND[n.kind]}</span>
              <h4>{n.name}</h4>
              <p>{n.does}</p>
              {isAbility(n.id) && <p className="skt-state"><Mark n={n} planned={plan.includes(n.id)} />{STAGES[n.stage]}{n.full && readOnly && ", in the full build"}{n.tool && <code>{n.tool}</code>}</p>}
              {n.start && <p className="skt-note">{n.start}</p>}
              {(n.say || (isAbility(n.id) && n.stage > 0)) && (
                <div className="skt-acts">
                  {n.say && <button className="is-main" onClick={() => attempt(n.say!)}>Try “{n.say}”</button>}
                  {isAbility(n.id) && n.stage > 0 && <button className={plan.includes(n.id) ? "" : "is-main"} onClick={() => togglePlan(n.id)}>{plan.includes(n.id) ? "Remove from plan" : <><IconPlus width={11} height={11} />Add to plan</>}</button>}
                </div>
              )}
              {isAbility(n.id) && chips("Builds on", n.needs)}
              {chips(isAbility(n.id) ? "Leads to" : "Inside", LEADS.get(n.id)!)}
            </>
          ) : agent ? (
            <>
              <span className="mono-label">Agent</span>
              <h4>{agent.name}</h4>
              <p>{agent.does}</p>
              <p className="skt-state"><Mark n={{ stage: agent.state === "today" ? 0 : agent.state === "started" ? 1 : 2 }} />{STATE[agent.state]}</p>
              {agent.state === "started" && <p className="skt-note">It has written instructions and runs from the project’s code, not from the chat.</p>}
              <div className="skt-rel"><span className="mono-label">{agent.state === "today" ? "What it is for" : "Why a separate agent"}</span><p>{agent.why}</p></div>
              {agent.state !== "today" && <div className="skt-acts"><button className="is-main" onClick={() => { change(wanted(agent.picks)); show("plan"); }}><IconPlus width={11} height={11} />Add to my plan</button></div>}
              <div className="skt-rel"><span className="mono-label">{picks.filter((x) => x.stage === 0).length} of {picks.length} work now</span>{rows(picks)}</div>
            </>
          ) : (
            <>
              <span className="mono-label">A sketch, kept in this browser</span>
              <h4>My plan</h4>
              {plan.length === 0 && <p>Nothing yet. Choose something hollow in the tree and add it. What it builds on comes with it.</p>}
              <div className="skt-acts">
                <button disabled={past.i === 0} onClick={() => step(-1)}><IconUndo width={12} height={12} />Undo</button>
                <button disabled={past.i === past.all.length - 1} onClick={() => step(1)}><IconUndo width={12} height={12} style={{ transform: "scaleX(-1)" }} />Redo</button>
                {plan.length > 0 && <button onClick={() => change([])}>Clear</button>}
                {plan.length > 0 && <button onClick={copyPlan}>{copied ? "Copied" : "Copy"}</button>}
              </div>
              {plan.length > 0 && rows(plan.map((x) => NODE.get(x)!), true)}
            </>
          )}
        </aside>
      )}

      <div className="skt-foot">
        <div className="skt-time" role="group" aria-label="Time">
          {STAGES.map((t, i) => <button key={t} aria-pressed={time === i} onClick={() => { setTime(i as Stage); if (n && n.stage > i) setSel(null); }}><Mark n={{ stage: i as Stage }} />{i === 0 ? "Now" : t}</button>)}
        </div>
        {!list && <span className="skt-hint">Drag to turn. {full ? "Scroll to move closer." : "Ctrl and scroll to move closer."}</span>}
        {!list && <div className="skt-tools">
          <button aria-label="Move closer" onClick={() => zoom(0.75)}><IconPlus width={12} height={12} /></button>
          <button aria-label="Move away" onClick={() => zoom(1.33)}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M1.5 6h9" stroke="currentColor" strokeWidth="1.2" /></svg></button>
          <button aria-label="See all of it" onClick={reset}><IconRefresh width={12} height={12} /></button>
        </div>}
      </div>
    </div>
  );
}
