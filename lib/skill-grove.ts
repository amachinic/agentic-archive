/*
  Draws the skill tree as mycelium: threads of fine pixels that fork and feel
  their way, with each skill named in a pill that follows it, and what is in it named in
  smaller, paler ones. Every grain is one
  point on the graphics card; names are drawn on a second, plain canvas.

  It knows nothing of React. components/SkillTree.tsx makes one, tells it what
  is chosen, and is told what was pressed. It draws only while on screen.
*/
import { NODES, NODE, SKILL_OF, isAbility, withNeeds, type NodeKind, type SkillNode, type Stage } from "./skills";
import { DEPTH, PLACE, type V3 } from "./skill-space";

type Grain = { n: Leaf; p: Leaf; count: number; w: number; road?: Road; trunk?: boolean; weak?: boolean; core?: boolean };
type Leaf = SkillNode & { i: number; at: V3; depth: number };
type Road = { len: number; at: (u: number) => [V3, [V3, V3, V3]] };
type Spot = { id: string; n: Leaf; x: number; y: number; s: number; z: number; r: number; a: number; on: number };
type Box = [number, number, number, number, string];
type Seat = { side: number; o: number; bad: number; rest: number; k: number; v: number; w?: number };

const TAU = Math.PI * 2, GOLD = 2.399963;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const onBall = (i: number, n: number): V3 => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * GOLD; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const sides = (t: V3): [V3, V3] => { const a = unit(cross(t, Math.abs(t[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0])); return [a, cross(t, a)]; };

const T: Leaf[] = NODES.map((n, i) => ({ ...n, i, at: PLACE.get(n.id)!, depth: DEPTH.get(n.id)! }));
const N = new Map(T.map((n) => [n.id, n]));
const SK = T.filter((n) => n.kind === "skill");
const RAD: Partial<Record<NodeKind, number>> = { area: 0.07, capability: 0.12, combination: 0.2 };

/** the area an ability sits in */
export function areaOf(id: string): string {
  let n: SkillNode = NODE.get(id)!;
  for (let i = 0; n.kind !== "area" && i < 12; i++) n = NODE.get(n.needs.find((k) => SKILL_OF[k] === SKILL_OF[n.id])!)!;
  return n.id;
}
/** what lights up with this one: what it rests on, and everything inside it */
export function litFor(id: string): Set<string> {
  const s = withNeeds([id]);
  if (!isAbility(id)) for (const x of T) if (x.kind !== "combination" && x.kind !== "agent" && (SKILL_OF[x.id] === id || (x.kind === "capability" && areaOf(x.id) === id))) s.add(x.id);
  return s;
}

/* ---- the grains ---- */
/* a path with a sideways frame at every step */
function road(at: (u: number) => V3): Road {
  const P: V3[] = [], K = 56; for (let i = 0; i <= K; i++) P.push(at(i / K));
  let len = 0; for (let i = 0; i < K; i++) len += Math.hypot(...add(P[i + 1], P[i], -1));
  const F = P.map((_, i): [V3, V3, V3] => { const t = unit(add(P[Math.min(K, i + 1)], P[Math.max(0, i - 1)], -1)); return [t, ...sides(t)]; });
  return { len, at: (u) => { const x = clamp(u, 0, 1) * K, i = Math.min(K - 1, Math.floor(x)); return [add(P[i], add(P[i + 1], P[i], -1), x - i), F[i]]; } };
}

function parts(): Grain[] {
  const out: Grain[] = [], xyz = (f: (k: number) => number): V3 => [f(0), f(1), f(2)];
  for (const n of T) {
    if (n.kind === "agent") continue;
    if (n.kind === "skill") for (let j = 0; j < 3; j++) {
      const i = SK.indexOf(n) + j * 4, bend: V3 = [n.at[0] * 0.1, 0.35, n.at[2] * 0.1];
      const wind = (t: number): V3 => { const r = 0.1 + (1 - t) ** 1.6 * 1.1 + Math.sin(t * Math.PI) * 0.12, q = i * 0.53 + t * (4.6 + (i % 3)) * (i % 2 ? 1 : -1); return [Math.cos(q) * r, -7 + t * 6.4, Math.sin(q) * r]; }, from = wind(1);
      out.push({ n, p: n, trunk: true, count: 1500, w: 0.045, road: road((u) => { if (u < 0.72) return wind(u / 0.72); const t = (u - 0.72) / 0.28, v = 1 - t, w = Math.sin(t * Math.PI) * (j - 1) * 0.16; return xyz((k) => v * v * from[k] + 2 * v * t * bend[k] + t * t * n.at[k] + (k === 1 ? w : w * (k ? -0.6 : 0.6))); }) });
    } else {
      n.needs.forEach((id, i) => {
        const p = N.get(id)!, join = n.kind === "combination", weak = join || i > 0;
        const m = xyz((k) => ((p.at[k] + n.at[k]) / 2) * (k === 1 ? 1 : 0.94) + (k === 1 ? (join ? 0.35 : -0.12) : 0));
        out.push({ n, p, weak, count: weak ? 320 : n.kind === "area" ? 1100 : 720, w: n.kind === "area" ? 0.05 : 0.034, road: road((u) => { const v = 1 - u; return xyz((k) => v * v * p.at[k] + 2 * v * u * m[k] + u * u * n.at[k]); }) });
      });
      out.push({ n, p: n, w: 0, count: n.kind === "area" ? 160 : n.kind === "capability" ? 460 : 700 });
      out.push({ n, p: n, w: 0, core: true, count: 1 });
    }
  }
  return out;
}

/* place (3), strength, size, how far along: then node, parent, kind, chance */
const WIDE = 10;
let grown: { A: Float32Array; count: number } | null = null;
function grains() {
  if (grown) return grown;
  const all = parts(), count = all.reduce((a, p) => a + p.count, 0), A = new Float32Array(count * WIDE); let o = 0;
  all.forEach((e, part) => {
    const s = part * 37.7, k = e.count, kind = e.core ? 2 : e.road ? 0 : 1; let made = 0;
    const put = (p: V3, b: number, size: number, u: number) => { if (made++ >= k) return; A.set([p[0], p[1], p[2], e.trunk ? b * clamp((p[1] + 6.6) / 5, 0, 1) * 0.8 : b, size, u, e.n.i, e.p.i, kind, hash(o + 0.5)], o * WIDE); o++; };
    if (e.core) put(e.n.at, 1, { area: 0.022, capability: 0.05, combination: 0.066 }[e.n.kind as "area" | "capability" | "combination"], 1);
    else if (e.road) {
      /* two threads, and finer ones that leave them and fork */
      const main = Math.floor(k * (e.weak ? 1 : 0.42)), kids = e.weak ? 0 : e.trunk ? 11 : Math.max(4, Math.round(e.road.len * 5));
      for (let i = 0; i < k; i++) {
        if (i < main) { const u = i / main, j = i % 2, [c, f] = e.road.at(u), w = Math.sin(u * Math.PI) * e.w; put(add(add(c, f[1], Math.sin(u * 9 + s + j * 2.4) * w + Math.sin(u * 31 + s) * w * 0.25), f[2], Math.cos(u * 7 + s * 2 + j * 3) * w), 0.75, 0.0095, u); continue; }
        const q = i % kids, h = s + q * 17, row = Math.floor((i - main) / kids), t = row / Math.ceil((k - main) / kids), u0 = 0.06 + 0.88 * ((q + hash(h)) / kids), [c, f] = e.road.at(u0), a = hash(h + 1) * TAU;
        const L = (e.trunk ? 0.75 : 0.2 + hash(h + 2) * 0.34) * (1 - u0 * 0.3), fork = t > 0.45 ? (row % 2 ? 1 : -1) * (t - 0.45) : 0;
        const out = add(add(add([0, 0, 0], f[1], Math.cos(a)), f[2], Math.sin(a)), f[0], 0.7), wob = Math.sin(t * 7 + h) * 0.07 * t + fork * 0.75;
        put(add(add(c, out, t * L), cross(out, f[0]), wob * L), 0.62 * (1 - t * 0.75), 0.008, Math.min(1, u0 + t * 0.2));
      }
    } else {
      /* a tuft where a branch arrives */
      const F = e.n.kind === "area" ? 5 : 11, R = RAD[e.n.kind]!;
      for (let i = 0; i < k; i++) {
        const q = i % F, row = Math.floor(i / F), t = row / Math.ceil(k / F), d = onBall(q, F), [a, b] = sides(d), g = q * 1.7 + s, l = R * (0.75 + hash(q + s) * 0.8), fork = t > 0.5 ? (row % 2 ? 1 : -1) * (t - 0.5) * 0.7 : 0;
        put(add(add(add(e.n.at, d, t * l), a, (Math.sin(t * 6 + g) * 0.16 * t + fork) * l), b, Math.cos(t * 5 + g) * 0.16 * t * l), 0.75 * (1 - t * 0.72), 0.0085, 1);
      }
    }
  });
  return (grown = { A, count });
}

/* Fine: every grain snaps to a grid of small squares, and a grain too faint
   for its square is left out rather than drawn grey. Nothing moves by itself. */
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos; layout(location=1) in vec3 look; layout(location=2) in vec4 id; /* strength, size, along; node, parent, kind, chance */
uniform vec4 S[${T.length}]; uniform vec4 C[${T.length}]; uniform vec3 cam; uniform vec3 at; uniform vec4 scr; uniform vec3 k; /* side of a square in real pixels, pixel ratio, F */
out float a; flat out float kind; flat out float stage; flat out float across;
float bayer(vec2 c){ ivec2 p=ivec2(mod(c,4.)); int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[p.x+p.y*4])+.5)/16.; }
void main(){
  vec4 s=S[int(id.x)], q=S[int(id.y)], c=C[int(id.x)]; bool trunk=c.w<1.5; kind=id.z; stage=s.w;
  vec3 r=pos-at; float cy=cos(cam.x),sy=sin(cam.x),cp=cos(cam.y),sp=sin(cam.y),x1=r.x*cy-r.z*sy,z1=r.x*sy+r.z*cy,z=r.y*sp+z1*cp+cam.z,f=k.z/max(z,.05),D=k.x;
  vec2 xy=vec2(scr.z+x1*f, scr.w-(r.y*cp-z1*sp)*f), g=floor(xy*k.y/D);
  float fog=clamp(1.25-(z-cam.z+3.)/11.,.2,1.)*clamp((z-.6)/1.4,0.,1.), lit=min(s.y,q.y);
  /* a branch fades in where it stands, base a little before tip */
  float shown=kind<.5?smoothstep(0.,1.,clamp(s.x*1.5-look.z*.5,0.,1.)):smoothstep(.2,1.,s.x), tone=look.x*fog*lit*(stage<.5?1.:stage<1.5?.6:.38);
  a=clamp(fog*lit*(stage<.5?1.:stage<1.5?.7:.45),0.,1.)*shown; across=1.;
  if(kind<1.5){ if(pow(clamp(tone,0.,1.),1.5)*(trunk?.62:1.5)<bayer(g)) a=0.; }
  else across=max(1.,floor(clamp(look.y*f*(1.+s.z*.2)*2.,2.4,40.)*k.y/D/2.)*2.+1.);
  if(z<.6||a<.012){ gl_Position=vec4(9.); gl_PointSize=1.; return; }
  vec2 p=(g+.5)*D/k.y; gl_Position=vec4(p.x/scr.x*2.-1.,1.-p.y/scr.y*2.,0.,1.); gl_PointSize=across*D;
}`, FS = `#version 300 es
precision highp float; in float a; flat in float kind; flat in float stage; flat in float across; uniform vec3 ink; out vec4 o;
void main(){
  if(kind>1.5&&across>1.5){ float r=length(floor(gl_PointCoord*across)-(across-1.)*.5), R=across*.5; if(r>R) discard; if(across>4.5&&r<R-1.15&&(stage>1.5||(stage>.5&&r>.8))) discard; }
  o=vec4(ink*a,a); }`;

/* ---- the drawing ---- */
const HOME = { yaw: 5.3, pitch: 0.37 };
/* when the four places beside a dot are full: further out, joined by a hairline */
const FAR = [20, 34, 50, 68, 88].flatMap((j) => [[16, -j], [-16, -j], [16, j], [-16, j]]).concat([[44, 0], [-44, 0], [60, -22], [60, 22], [-60, -22], [-60, 22]]);
const ROWS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8];
const PLACES = Array.from({ length: 4 + FAR.length + ROWS.length * 2 }, (_, i) => i);
/* where a skill's pill may stand when another has its place, in its own widths and heights */
const NUDGE = [[0, 1], [0, -1], [0.55, 0.6], [-0.55, 0.6], [0.55, -0.6], [-0.55, -0.6], [0, 2], [0, -2], [0.6, 1.2], [-0.6, 1.2], [0.6, 2], [-0.6, 2]];
const seatOf = (): Seat => ({ side: -1, o: 0, bad: 0, rest: 0, k: 1, v: 0 });
const over = (x0: number, y0: number, x1: number, y1: number, l: Box[], gap: number, own?: string) => l.some((t) => t[4] !== own && x0 - gap < t[2] && x1 + gap > t[0] && y0 - gap < t[3] && y1 + gap > t[1]);

export type GroveView = { sel: string | null; lit: Set<string> | null; want: Stage; full: boolean; paused: boolean };
export type Grove = {
  set: (v: GroveView, camera: "home" | "focus" | "keep") => void;
  point: (id: string | null) => void;
  zoom: (k: number) => void;
  spots: () => { id: string; x: number; y: number }[];
  destroy: () => void;
};

/** null when the browser has no WebGL 2: the list says the same things */
export function growGrove(el: {
  box: HTMLElement; gl: HTMLCanvasElement; names: HTMLCanvasElement; pills: HTMLElement; panel: () => HTMLElement | null;
}, onPick: (id: string | null) => void): Grove | null {
  const gl = el.gl.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true }), g = el.names.getContext("2d")!;
  if (!gl) return null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const prog = gl.createProgram()!;
  for (const [type, text] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const x = gl.createShader(type)!; gl.shaderSource(x, text); gl.compileShader(x); gl.attachShader(prog, x); gl.deleteShader(x); }
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog); const U = Object.fromEntries(["S", "C", "cam", "at", "scr", "k", "ink"].map((x) => [x, gl.getUniformLocation(prog, x)]));
  const { A, count } = grains(), buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, A, gl.STATIC_DRAW);
  ([[0, 3, 0], [1, 3, 12], [2, 4, 24]] as const).forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, WIDE * 4, at); });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquation(gl.MAX); gl.uniform4fv(U.C, new Float32Array(T.flatMap((n) => [...n.at, n.depth])));

  let view: GroveView = { sel: null, lit: null, want: 0, full: false, paused: false };
  let hover: string | null = null, lit: Set<string> | null = null, time = 0, dt = 16, last = 0, born = 0, fly = 0, touched = false, raf = 0, seen = false, W = 1, H = 1, sans = "sans-serif", ink = "240,240,240", drawn = "", tones: string[] = []; const tags: Box[] = [];
  const home = () => ({ ...HOME, dist: [12.2, 13.2, 13.8][view.want], at: [0, [2, 2.5, 2.8][view.want], 0] as V3 }), cam = home(), to = home();
  const glow = T.map(() => 1), close = T.map(() => 0), S = new Float32Array(T.length * 4); let spots: Spot[] = [];
  const nameSeat = T.map(seatOf), pillSeat = SK.map(seatOf);
  const near = (y: number) => y + Math.round((cam.yaw - y) / TAU) * TAU;
  const relight = () => { lit = !view.sel && hover ? litFor(hover) : view.lit; };
  const point = (id: string | null) => { if (hover !== id) { hover = id; relight(); } };

  const pills = SK.map((s) => {
    const b = document.createElement("button"), caps = T.filter((n) => n.kind === "capability" && SKILL_OF[n.id] === s.id);
    b.type = "button"; b.className = "skt-pill"; b.innerHTML = `${s.name}<i>${caps.filter((n) => n.stage === 0).length}/${caps.length}</i>`; b.dataset.id = s.id;
    b.onclick = () => onPick(view.sel === s.id ? null : s.id); b.onpointerenter = () => point(s.id); b.onpointerleave = () => point(null);
    el.pills.append(b); return b;
  });

  const rgb = (name: string) => { g.fillStyle = "#888"; g.fillStyle = getComputedStyle(el.box).getPropertyValue(name).trim() || "#888"; const h = String(g.fillStyle); return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const paint = () => { const a = rgb("--text-primary"), b = rgb("--bg"); ink = a.join(); /* the small pills: an area, an ability, one pointed at */ tones = [0.09, 0.15, 0.27].map((k) => `rgb(${a.map((v, i) => Math.round(b[i] + (v - b[i]) * k))})`); gl.uniform3f(U.ink, a[0] / 255, a[1] / 255, a[2] / 255); sans = getComputedStyle(el.box).fontFamily; nameSeat.forEach((q) => delete q.w); };

  /* the panel takes a side, or the foot, and the tree keeps to the rest.
     `done`: how it will be once the panel has finished moving */
  const layout = (done?: boolean) => {
    const p = el.panel(), wide = W > 760, shut = p?.classList.contains("is-shut"), all = wide ? H - 116 : H * 0.46, tall = done ? (shut ? 50 : all) : p?.offsetHeight ?? 0;
    const open = p ? clamp((tall - 50) / Math.max(1, all - 50), 0, 1) : 0, mx = wide ? (W - ((p?.offsetWidth ?? 0) + 12) * open) / 2 : W / 2, floor = wide ? H - 56 : H - 58 - tall - 6, room = wide ? H : floor * 1.15;
    return { wide, mx, floor, my: (52 + floor) / 2, F: Math.min(room * 1.2, mx * 2 * 0.93), right: wide ? mx * 2 - 4 : W - 8 };
  };
  /* look from every side, and keep the one where these stand furthest apart */
  const refocus = () => {
    const n = N.get(view.sel!)!, l = [...lit!].map((x) => N.get(x)!).filter((x) => x.kind !== "agent" && x.stage <= view.want), root = n.kind === "combination" ? null : N.get(SKILL_OF[n.id]);
    if (!l.length) return;
    const b = layout(true), pad = b.wide ? 146 : 104, wantW = Math.max(120, b.right - pad * 2), wantH = Math.max(80, b.floor - 142); let top: { score: number; yaw: number; pitch: number; dist: number; at: V3 } | null = null;
    for (let q = 0; q < 40; q++) for (const pitch of [0.3, 0.46, 0.62]) {
      const yaw = (q / 40) * TAU, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), at = [0, 1, 2].map((k) => l.reduce((a, x) => a + x.at[k], 0) / l.length) as V3; let dist = 9, P: [number, number, Leaf][] = [];
      for (let i = 0; i < 7; i++) {
        P = l.map((x) => { const r = add(x.at, at, -1), x1 = r[0] * cy - r[2] * sy, z1 = r[0] * sy + r[2] * cy, s = b.F / Math.max(0.8, r[1] * sp + z1 * cp + dist); return [x1 * s, -(r[1] * cp - z1 * sp) * s, x]; });
        const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = b.F / dist, dx = (x0 + x1) / 2 / s, dy = -(y0 + y1) / 2 / s;
        at[0] += dx * cy - dy * sp * sy; at[2] += -dx * sy - dy * sp * cy; at[1] += dy * cp; dist = clamp(dist * Math.max((x1 - x0) / wantW, (y1 - y0) / wantH), Math.max(4.6, b.F / 125), 16);
      }
      let score = 0; for (const p of P) { let k = 99; for (const o of P) if (o !== p) k = Math.min(k, Math.hypot((p[0] - o[0]) * 0.35, p[1] - o[1])); score += Math.min(k, 34); }
      const up = root ? P.find((p) => p[2] === root)?.[1] ?? 0 : 0; score = score / P.length + clamp(up / 60, -2, 3);
      if (!top || score > top.score) top = { score, yaw, pitch, dist, at };
    }
    Object.assign(to, { yaw: near(top!.yaw), pitch: top!.pitch, dist: top!.dist, at: top!.at }); fly = performance.now();
  };

  /* A name keeps its seat. It fades out before it may sit anywhere else, and a
     lost seat has to be clearly free before it is taken again, so nothing blinks. */
  const toward = (ms: number) => (calm ? 1 : 1 - Math.exp(-dt / ms));
  const seat = (q: Seat, want: boolean, find: () => number, holds: (k: number) => boolean) => {
    if (q.side < 0) { if (q.rest > 0) q.rest -= dt; else if (want) q.side = find(); q.bad = 0; }
    const ok = want && q.side >= 0 && holds(q.side); q.bad = ok ? 0 : q.bad + dt; const stay = q.side >= 0 && (ok || (want && q.bad < 160));
    q.o += ((stay ? 1 : 0) - q.o) * toward(stay ? 260 : 170); if (!stay && q.o < 0.015) { if (q.side >= 0) q.rest = 320; q.o = 0; q.side = -1; } return stay;
  };

  const names = (spot: Spot[], d: number, box: ReturnType<typeof layout>) => {
    const { right, floor } = box, sel = view.sel, taken: Box[] = [], rings: Box[] = [], held: Box[] = []; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    const inside = (x0: number, y0: number, x1: number, y1: number) => Math.min(x0 - 4, right - x1, y0 - 50, floor - y1), has = (id: string) => !!lit?.has(id);
    const p = el.panel(); if (p && box.wide && p.offsetHeight < H - 130) { const t: Box = [p.offsetLeft, p.offsetTop, p.offsetLeft + p.offsetWidth, p.offsetTop + p.offsetHeight, "~"]; taken.push(t); held.push(t); }
    /* a pill never sits on the chosen branch */
    if (sel) for (const s of spots) if (s.n.kind !== "skill" && has(s.id)) { rings.push([s.x - s.r - 4, s.y - s.r - 4, s.x + s.r + 4, s.y + s.r + 4, s.id]); for (const id of s.n.needs) { const a = spot[N.get(id)!.i]; if (has(id) && a.z > 0.6) for (const t of [0.25, 0.5, 0.75]) { const x = a.x + (s.x - a.x) * t, y = a.y + (s.y - a.y) * t; rings.push([x - 5, y - 5, x + 5, y + 5, s.id]); } } }
    const lead = (id: string) => (sel === id ? 0 : !lit || lit.has(id) ? 1 : 2);
    SK.map((s, i) => [s, i] as const).sort((a, b) => +(b[0].id === sel) - +(a[0].id === sel)).forEach(([s, i]) => {
      const p = spot[s.i], q = pillSeat[i], b = pills[i], w = b.offsetWidth, h = b.offsetHeight, away = !!sel && lead(s.id) === 2, show = p.on > 0.6 && (p.z > 0.6 || away);
      const at = (k: number): [number, number, number, number] => { let x = p.x - w / 2, y = p.y - h / 2; if (!away && k) { const [i, j] = NUDGE[k - 1]; x += i * w; y += j * (h + 6); } if (away && k > 7) { const j = k - 8; x = j % 2 ? 17 : right - w - 13; y = floor - 13 - h - (h + 7) * (j >> 1); } else if (away) { x = clamp(x, 12, right - w - 8); y = clamp(y, 58, floor - h - 8); if (k > 3) { const dy = (h + 7) * (k - 3); y += y + dy + h < floor - 8 ? dy : -dy; } } return [x, y, x + w, y + h]; };
      const all = PLACES.slice(0, away ? 16 : sel === s.id ? 1 : 1 + NUDGE.length), clear = (k: number, gap: number) => inside(...at(k)) > gap && !over(...at(k), held, gap), best = (gap: number) => all.find((k) => clear(k, gap) && !over(...at(k), rings, gap, s.id)), mine = hover === s.id || sel === s.id;
      const stay = seat(q, show, () => best(6) ?? all.find((k) => clear(k, 6)) ?? -1, (k) => inside(...at(k)) > (sel === s.id && !fly ? -3 : -14) && (mine || (!over(...at(k), held, -3) && (!over(...at(k), rings, -9, s.id) || best(10) === undefined))));
      q.k += ((lead(s.id) === 2 && !sel ? 0.28 : 1) - q.k) * toward(170); const r = at(Math.max(0, q.side)); if (stay) held.push([...r, s.id]);
      /* nearer is clearer: it fades with distance, with size, and into the edges */
      const far = 1 - 0.7 * smooth(cam.dist + 2.2, cam.dist + 6, p.z), o = q.o * q.k * (away ? 1 : (sel ? 1 : far) * smooth(15, 28, p.s) * smooth(0.9, 2.6, p.z) * smooth(-14, sel === s.id ? -9 : 6, inside(...r))); q.v += (o - q.v) * toward(80);
      b.classList.toggle("is-on", sel === s.id); b.style.transform = `translate(${r[0].toFixed(1)}px,${r[1].toFixed(1)}px)`; b.style.opacity = q.v.toFixed(3); b.style.pointerEvents = o > 0.12 ? "auto" : "none";
    });
    taken.push(...held.map((t): Box => [t[0], t[1], t[2], t[3], "~"]));
    const seenNow = new Set(spots.map((s) => s.n.i)), dots = spots.filter((s) => s.n.kind !== "skill");
    /* room beside a dot, so a name is never read as its neighbour's */
    for (const s of dots) if (s.a > 0.05 && (!sel || has(s.id))) { const m = s.n.kind === "area" ? 0 : 10; taken.push([s.x - s.r - m, s.y - s.r, s.x + s.r + m, s.y + s.r, s.id]); }
    const rank = (s: Spot) => (sel === s.id || hover === s.id ? 0 : has(s.id) ? 2 : s.n.kind === "area" ? 3 : 4) * 100 + s.z - (nameSeat[s.n.i].side >= 0 ? 50 : 0);
    g.textBaseline = "alphabetic"; tags.length = 0; T.forEach((_, i) => { if (!seenNow.has(i)) nameSeat[i] = { ...seatOf(), w: nameSeat[i].w }; });
    for (const s of dots.sort((a, b) => rank(a) - rank(b))) {
      const n = s.n, q = nameSeat[n.i], must = sel === s.id || hover === s.id, ours = !!sel && has(s.id), area = n.kind === "area", from = area ? 30 : 44, show = ours ? 1 : sel ? 0 : smooth(0.2, 0.42, s.a) * smooth(from - 7, from + 7, s.s), px = area ? 10 : 11, pad = area ? 7 : 8; g.font = `400 ${px}px ${sans}`;
      const w = (q.w ??= g.measureText(n.name).width + pad * 2), h = area ? 8.5 : 10, r = s.r + 5;
      const at = (k: number): [number, number, number, number] => {
        const j = k - 4 - FAR.length, f = FAR[k - 4];
        const [x, y] = k < 4 ? [[s.x + r, s.y], [s.x - r - w, s.y], [s.x - w / 2, s.y + r + h - 1], [s.x - w / 2, s.y - r - h + 1]][k] : j < 0 ? [f[0] > 0 ? s.x + f[0] : s.x + f[0] - w, s.y + f[1]] : [(j % 2) === (s.x < right / 2 ? 0 : 1) ? 12 : right - w - 8, s.y + ROWS[j >> 1] * 23];
        return [x, y - h, x + w, y + h];
      };
      const stay = seat(q, s.on > 0.55 && !(ours && fly) && (must || show > 0.01), () => (ours || must ? PLACES : PLACES.slice(0, 4)).find((k) => inside(...at(k)) > 6 && !over(...at(k), taken, ours ? 1 : 5, n.id)) ?? -1, (k) => inside(...at(k)) > -10 && (must || !over(...at(k), taken, -3, n.id)));
      if (q.side < 0) { q.v = 0; continue; } const b = at(q.side); if (stay) taken.push([...b, "~"]); q.k += ((must ? 1 : 0) - q.k) * toward(140);
      const own = (ours ? (area ? 0.72 : [1, 0.86, 0.7][n.stage]) : clamp(s.a * (area ? 0.62 : [1.05, 0.8, 0.62][n.stage]), 0, 1)) * show, aim = q.o * (own + (1 - own) * q.k) * smooth(-10, 6, inside(...b)), o = (q.v += (aim - q.v) * toward(80)); if (o < 0.01) continue;
      if (q.side > 3) { const x = clamp(s.x, b[0], b[2]), y = clamp(s.y, b[1] + 2, b[3] - 2), l = Math.hypot(x - s.x, y - s.y); if (l > s.r + 6) { g.strokeStyle = `rgba(${ink},${o * 0.4})`; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x + ((x - s.x) / l) * (s.r + 3), s.y + ((y - s.y) / l) * (s.r + 3)); g.lineTo(x + ((s.x - x) / l) * 3, y + ((s.y - y) / l) * 3); g.stroke(); } }
      g.globalAlpha = Math.min(1, o * 1.8); /* solid before its words are, so no branch runs through them */ g.fillStyle = tones[must ? 2 : area ? 0 : 1]; g.beginPath(); g.roundRect(b[0], b[1], w, h * 2, h); g.fill();
      /* centred on its capitals, as the eye reads it */
      g.globalAlpha = o; g.fillStyle = `rgb(${ink})`; g.fillText(n.name, b[0] + pad, b[1] + h + g.measureText("H").actualBoundingBoxAscent / 2); g.globalAlpha = 1; if (o > 0.12) tags.push([...b, n.id]);
    }
  };

  const frame = (now: number) => {
    raf = seen && !view.paused ? requestAnimationFrame(frame) : 0; dt = Math.min(50, now - (last || now - 16)); last = now; born ||= now;
    const m = toward(210); cam.yaw += (to.yaw - cam.yaw) * m; cam.pitch += (to.pitch - cam.pitch) * m; cam.dist += (to.dist - cam.dist) * m; cam.at = add(cam.at, add(to.at, cam.at, -1), m);
    /* names wait for the camera to arrive, then take their places once */
    if (fly && (now - fly > 1500 || (Math.abs(to.yaw - cam.yaw) < 0.03 && Math.abs(to.dist - cam.dist) < 0.12 && Math.hypot(...add(to.at, cam.at, -1)) < 0.05))) fly = 0;
    time += (view.want - time) * toward(320);
    const box = layout(), { F, mx, my } = box, d = Math.min(devicePixelRatio || 1, 2), pw = Math.round(W * d), ph = Math.round(H * d); for (const c of [el.gl, el.names]) if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const open = calm ? 1e9 : now - born, cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), sel = view.sel; spots = [];
    const spot = T.map((n, i): Spot => {
      const on = clamp(time - n.stage + 1, 0, 1) * smooth(n.depth * 420 - 420, n.depth * 420 + 1300, open), aim = lit ? (lit.has(n.id) ? (sel ? 1.3 : 1) : sel ? 0.045 : 0.1) : n.kind === "combination" ? 0.55 : 1;
      glow[i] += (aim - glow[i]) * toward(120); close[i] += ((hover === n.id || sel === n.id ? 1 : 0) - close[i]) * toward(110); S.set([on, glow[i], close[i], n.stage], i * 4);
      const r = add(n.at, cam.at, -1), x1 = r[0] * cy - r[2] * sy, z1 = r[0] * sy + r[2] * cy, z = r[1] * sp + z1 * cp + cam.dist, s = F / Math.max(z, 0.05), fog = clamp(1.25 - (z - cam.dist + 3) / 11, 0.2, 1) * clamp((z - 0.6) / 1.4, 0, 1);
      const o: Spot = { id: n.id, n, x: mx + x1 * s, y: my - (r[1] * cp - z1 * sp) * s, s, z, on, a: fog * glow[i], r: clamp(s * 0.05, 3, 40) };
      if (on > 0.35 && z > 0.6 && n.kind !== "agent") spots.push(o); return o;
    });
    /* still, unless something changed */
    const same = [pw, ph, ink, cam.yaw, cam.pitch, cam.dist, ...cam.at, mx, my, ...S].map((v) => (typeof v === "number" ? v.toFixed(4) : v)).join(); if (same !== drawn) { drawn = same;
    gl.viewport(0, 0, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4fv(U.S, S); gl.uniform3f(U.cam, cam.yaw, cam.pitch, cam.dist); gl.uniform3f(U.at, ...cam.at); gl.uniform4f(U.scr, W, H, mx, my); gl.uniform3f(U.k, Math.max(2, Math.round(2 * clamp(F / 860, 0.6, 1.25) * d)), d, F); gl.drawArrays(gl.POINTS, 0, count); }
    names(spot, d, box);
  };
  const wake = () => { if (seen && !view.paused && !raf) { last = 0; raf = requestAnimationFrame(frame); } };

  /* the hand: one finger or button turns, two pinch */
  const off = new AbortController(), on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, passive = true) => el.names.addEventListener(k, f as EventListener, { signal: off.signal, passive });
  const hands = new Map<number, { x: number; y: number }>(), local = (e: PointerEvent) => { const r = el.names.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }; let moved = 0;
  const hit = (p: { x: number; y: number }) => tags.find((t) => p.x > t[0] && p.x < t[2] && p.y > t[1] && p.y < t[3])?.[4] ?? spots.map((s) => [Math.hypot(s.x - p.x, s.y - p.y) - s.r, s.id] as const).filter((x) => x[0] < 11).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
  on("pointerdown", (e) => { hands.set(e.pointerId, local(e)); moved = hands.size > 1 ? 99 : 0; try { el.names.setPointerCapture(e.pointerId); } catch { /* gone */ } });
  on("pointermove", (e) => {
    const p = local(e), was = hands.get(e.pointerId); if (!was) { if (e.pointerType !== "touch") { point(hit(p)); el.names.style.cursor = hover ? "pointer" : "grab"; } return; }
    const dx = p.x - was.x, dy = p.y - was.y; moved += Math.abs(dx) + Math.abs(dy); if (moved < 4) return; touched = true; fly = 0; el.names.style.cursor = "grabbing";
    if (hands.size > 1) { const o = [...hands].find(([id]) => id !== e.pointerId)![1]; to.dist = clamp((to.dist * Math.hypot(was.x - o.x, was.y - o.y)) / Math.max(1, Math.hypot(p.x - o.x, p.y - o.y)), 2.2, 30); }
    else { to.yaw += dx * 0.0062; to.pitch = clamp(to.pitch + dy * 0.0052, -0.5, 1.45); }
    hands.set(e.pointerId, p);
  });
  const up = (e: PointerEvent) => { const p = hands.get(e.pointerId); hands.delete(e.pointerId); el.names.style.cursor = "grab"; if (p && moved < 4 && e.type === "pointerup") { const id = hit(p); if (id !== view.sel) onPick(id); } };
  on("pointerup", up); on("pointercancel", up); on("pointerleave", () => point(null));
  /* on the page the wheel still scrolls the page; ctrl, a pinch or full screen zooms */
  on("wheel", (e) => { if (!view.full && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); touched = true; to.dist = clamp(to.dist * Math.exp(clamp(e.deltaY, -80, 80) * (e.ctrlKey ? 0.008 : 0.0022)), 2.2, 30); }, false);

  const mo = new MutationObserver(paint); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const ro = new ResizeObserver(() => { const was = W; W = el.box.clientWidth; H = el.box.clientHeight; if (view.sel && Math.abs(was - W) > 2) refocus(); }); ro.observe(el.box);
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { threshold: 0.1 }); io.observe(el.box);
  document.fonts?.ready.then(() => nameSeat.forEach((q) => delete q.w));
  W = el.box.clientWidth; H = el.box.clientHeight; paint();

  return {
    set: (v, camera) => {
      view = v; hover = null; relight();
      if (camera === "home") { Object.assign(to, home(), { yaw: near(HOME.yaw) }); touched = false; fly = 0; }
      else if (v.sel && camera === "focus") { touched = true; refocus(); }
      else if (!v.sel && !touched) Object.assign(to, home(), { yaw: to.yaw });
      wake();
    },
    point, zoom: (k) => { touched = true; to.dist = clamp(to.dist * k, 2.2, 30); }, spots: () => spots,
    destroy: () => { cancelAnimationFrame(raf); seen = false; off.abort(); mo.disconnect(); ro.disconnect(); io.disconnect(); pills.forEach((b) => b.remove()); gl.deleteBuffer(buf); gl.deleteProgram(prog); },
  };
}
