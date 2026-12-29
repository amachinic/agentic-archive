"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/*
  A skill at work: pictures of the real app, one per step, with what is
  happening written under them. It walks through by itself while it is on
  screen and stops for good the moment a step is chosen. Pictures come from
  scripts/capture-docs.mjs, a dark and a light one of each.
*/
/** look: for each step, how far across the picture (0 to 100) a phone's
    narrower frame should sit. The chat's side, 100, when not given. */
export type Demo = { id: string; label: string; full?: boolean; steps: string[]; look?: number[] };

const STAY = 3600;

export function Shot({ name, alt }: { name: string; alt: string }) {
  return (
    <>
      <img className="on-dark" src={"/docs/" + name + "-dark.webp"} alt={alt} width={1600} height={1003} loading="lazy" decoding="async" />
      <img className="on-light" src={"/docs/" + name + "-light.webp"} alt={alt} width={1600} height={1003} loading="lazy" decoding="async" />
    </>
  );
}

export default function DocsDemo({ skill, demos, fullNote }: { skill: string; demos: Demo[]; fullNote: boolean }) {
  const [pick, setPick] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const demo = demos[pick];

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaying(true);
  }, []);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.6 });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!playing || !seen) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % demo.steps.length), STAY);
    return () => clearTimeout(t);
  }, [playing, seen, step, demo]);

  return (
    <div className="demo">
      <div className="demo__bar">
        <div className="demo__picks" role="group" aria-label={skill + " examples"}>
          {demos.length === 1 ? <span className="demo__one">{demo.label}</span> : demos.map((d, i) => (
            <button key={d.id} type="button" className={"pill" + (i === pick ? " is-active" : "")} aria-pressed={i === pick} onClick={() => { setPick(i); setStep(0); }}>{d.label}</button>
          ))}
        </div>
        <button type="button" className="demo__play" onClick={() => setPlaying((x) => !x)}>{playing ? "Pause" : "Play"}</button>
      </div>
      <div className="demo__stage" ref={box}>
        {demo.steps.map((text, i) => (
          <div key={demo.id + i} className={"demo__shot" + (i === step ? " is-on" : "")} aria-hidden={i !== step} style={{ "--look": (demo.look?.[i] ?? 100) + "%" } as CSSProperties}>
            <Shot name={demo.id + "-" + (i + 1)} alt={text} />
          </div>
        ))}
      </div>
      <ol className="demo__steps">
        {demo.steps.map((text, i) => (
          <li key={demo.id + i}>
            <button type="button" className={i === step ? "is-on" : ""} aria-current={i === step ? "step" : undefined} onClick={() => { setPlaying(false); setStep(i); }}>{text}</button>
          </li>
        ))}
      </ol>
      {demo.full && fullNote && <p className="demo__note">Taken in the full build. This copy is read-only.</p>}
    </div>
  );
}
