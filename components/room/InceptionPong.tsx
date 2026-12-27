"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { COURT, newPong, stepPong } from "./pong";

export default function InceptionPong({ onClose }: { onClose: () => void }) {
  const geometry = useRef(newPong());
  const held = useRef(new Set<string>());
  const target = useRef<number | null>(null);
  const player = useRef<SVGRectElement>(null);
  const cpu = useRef<SVGRectElement>(null);
  const ball = useRef<SVGCircleElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState([0, 0]);
  useEffect(() => { play.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!running) return;
    let last = 0;
    let frame = 0;
    function release() { held.current.clear(); target.current = null; last = 0; }
    function step(now: number) {
      const input = held.current;
      const down = input.has("ArrowDown") || input.has("s");
      const up = input.has("ArrowUp") || input.has("w");
      const s = geometry.current;
      const scored = last && stepPong(s, (now - last) / 1000, Number(down) - Number(up), target.current);
      last = now;
      player.current?.setAttribute("y", String(s.player - COURT.paddle / 2));
      cpu.current?.setAttribute("y", String(s.cpu - COURT.paddle / 2));
      ball.current?.setAttribute("cx", String(s.x));
      ball.current?.setAttribute("cy", String(s.y));
      if (scored) setScore([...s.scores]);
      if (s.scores[0] < 5 && s.scores[1] < 5) frame = requestAnimationFrame(step);
      else { setRunning(false); play.current?.focus({ preventScroll: true }); }
    }
    frame = requestAnimationFrame(step);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
      release();
    };
  }, [running]);
  function point(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    target.current = (event.clientY - bounds.top) / bounds.height * COURT.height;
  }
  const winner = score[0] === 5 ? "You win!" : score[1] === 5 ? "Computer wins" : null;

  return (
    <section aria-label="Pong" data-inception-pong className="w-full max-w-[400px] rounded-xl border border-cyan-200/30 bg-[#101921] p-2 text-white shadow-xl"
      onKeyDown={(e) => {
        if (!["ArrowUp", "ArrowDown", "w", "s"].includes(e.key)) return;
        e.preventDefault(); target.current = null; held.current.add(e.key);
      }}
      onKeyUp={(e) => { held.current.delete(e.key); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) held.current.clear(); }}>
      <header className="mb-1 flex items-center justify-between gap-2">
        <button type="button" onClick={onClose} className="min-h-8 rounded border border-white/25 px-1 text-xs focus-visible:outline focus-visible:outline-2">← Room</button>
        <h2 className="font-mono text-xs font-bold tracking-[.2em] text-cyan-100">PONG</h2>
        <span role="status" className="whitespace-nowrap font-mono text-xs" aria-label={`You ${score[0]}, computer ${score[1]}`}>{score[0]} : {score[1]}</span>
      </header>
      <svg aria-label="Pong court. Drag up or down to move your paddle." data-pong-court className="block w-full touch-none bg-black" viewBox="0 0 360 216"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); point(e); }}
        onPointerMove={(e) => { if (e.pointerType === "mouse" || e.currentTarget.hasPointerCapture(e.pointerId)) point(e); }}
        onPointerCancel={() => { target.current = null; }}>
        <path d="M180 0v216" stroke="#394957" strokeDasharray="6 7" />
        <rect ref={player} data-pong-paddle x="13" y="84" width="5" height="48" rx="1" fill="#8cecff" />
        <rect ref={cpu} x="342" y="84" width="5" height="48" rx="1" fill="#ff9acb" />
        <circle ref={ball} cx="180" cy="108" r="4" fill="white" />
      </svg>
      <div className="mt-1 flex min-h-8 flex-wrap items-center justify-between gap-1">
        <button ref={play} type="button" aria-disabled={running} onClick={() => {
          if (running) return;
          geometry.current = newPong(); setScore([0, 0]); setRunning(true);
        }} className="min-h-8 rounded bg-cyan-100 px-2 text-xs font-semibold text-[#101921] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{winner ? "Replay" : running ? "Playing" : "Play"}</button>
        <span className="text-[10px] text-white/80" aria-live="polite">{winner ?? "Drag or use ↑ ↓"}</span>
      </div>
    </section>
  );
}
