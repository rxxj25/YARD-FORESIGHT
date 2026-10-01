import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { RotateCcw, StepForward } from "lucide-react";
import { Reveal, Section } from "./Common";

/** Numbers = order in which boxes must leave (1 leaves first). Arrays are bottom -> top. */
const NAIVE = [2, 5, 1, 4, 3];
const SMART = [5, 4, 3, 2, 1];
const PAINT = ["#b23a2e", "#c9862b", "#3f8f4d", "#2f6fb0", "#6b5a8f"];

/** A corrugated shipping container, drawn (ribs, rails, door end, corner castings). */
function ContainerArt({ n }: { n: number }) {
  const c = PAINT[n - 1];
  return (
    <svg viewBox="0 0 220 50" className="h-full w-full" aria-hidden>
      <rect x="1" y="1" width="218" height="48" rx="2.5" fill={c} />
      {Array.from({ length: 30 }, (_, i) => <rect key={i} x={12 + i * 6.4} y="6" width="2.4" height="38" fill="rgba(0,0,0,.16)" />)}
      <rect x="1" y="1" width="218" height="5" fill="rgba(0,0,0,.28)" /><rect x="1" y="44" width="218" height="5" fill="rgba(0,0,0,.34)" />
      <rect x="1" y="1" width="9" height="48" fill="rgba(0,0,0,.22)" /><rect x="205" y="1" width="14" height="48" fill="rgba(0,0,0,.18)" />
      {[0, 1].map((i) => <rect key={i} x={207 + i * 5} y="9" width="1.6" height="32" fill="rgba(255,255,255,.35)" />)}
      {[[1, 1], [211, 1], [1, 41], [211, 41]].map(([x, y], i) => <rect key={i} x={x} y={y} width="8" height="8" fill="rgba(0,0,0,.45)" />)}
      <rect x="20" y="16" width="86" height="18" rx="2" fill="rgba(255,255,255,.92)" />
      <text x="63" y="29.5" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fontWeight="600" fill="#12103a">LEAVES #{n}</text>
    </svg>
  );
}

function useStack(initial: number[]) {
  const [stack, setStack] = useState(initial);
  const [next, setNext] = useState(1);
  const [lifted, setLifted] = useState<number[]>([]);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const step = () => {
    if (busy || next > 5) return;
    const at = stack.indexOf(next);
    const above = stack.slice(at + 1);
    setBusy(true);
    setLifted(above);
    setCount((c) => c + above.length);
    window.setTimeout(() => {
      setStack([...stack.slice(0, at), ...above]);
      setLifted([]);
      setNext((n) => n + 1);
      setBusy(false);
    }, above.length ? 800 : 380);
  };
  const reset = () => { setStack(initial); setNext(1); setLifted([]); setCount(0); setBusy(false); };
  const aboveNext = next > 5 ? 0 : stack.length - 1 - stack.indexOf(next);
  return { stack, next, lifted, count, step, reset, done: next > 5, aboveNext };
}

function Plate({ title, kicker, s, good, note }: { title: string; kicker: string; s: ReturnType<typeof useStack>; good?: boolean; note: string }) {
  return (
    <div className="dotgrid relative overflow-hidden rounded-3xl border t-ln bg-white p-6 md:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: good ? "#3fa34d" : "#e4572e" }}>{kicker}</p>
          <h3 className="h-section mt-2 text-xl md:text-2xl">{title}</h3>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] t-mu">Lifts so far</div>
          <div className="num-xl text-[64px]" style={{ color: s.count ? "#e4572e" : "#3fa34d" }}>{s.count}</div>
        </div>
      </div>

      <div className="relative mx-auto mt-4 h-[330px] w-full max-w-[400px]">
        <div className="absolute bottom-0 left-0 flex w-[232px] flex-col-reverse gap-[5px] border-b-[3px] border-[#12103a]/70 pb-[5px]">
          <AnimatePresence>
            {s.stack.map((n, i) => {
              const lifted = s.lifted.includes(n);
              return (
                <motion.div
                  key={n} layout initial={{ opacity: 0 }}
                  animate={{ opacity: 1, x: lifted ? 132 : 0, y: lifted ? -18 : 0, rotate: lifted ? 3 : 0 }}
                  exit={{ opacity: 0, x: -170, transition: { duration: 0.55 } }}
                  transition={{ type: "spring", stiffness: 240, damping: 26 }}
                  className="h-[54px] drop-shadow-[0_6px_8px_rgba(18,16,58,.22)]" style={{ zIndex: i + 1 }}
                >
                  <ContainerArt n={n} />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        <div className="absolute right-0 top-2 w-[140px] text-right">
          {s.done ? (
            <p className="text-sm font-medium t-mu">All five out.</p>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] t-mu">Next out</p>
              <p className="serif text-5xl leading-none">#{s.next}</p>
              <p className="mt-2 text-sm font-semibold" style={{ color: s.aboveNext ? "#e4572e" : "#3fa34d" }}>
                {s.aboveNext ? `${s.aboveNext} box${s.aboveNext > 1 ? "es" : ""} on top → ${s.aboveNext} lift${s.aboveNext > 1 ? "s" : ""}` : "clear → 0 lifts"}
              </p>
            </>
          )}
        </div>
      </div>
      <p className="mt-4 rounded-2xl px-4 py-3 text-[14px] leading-snug" style={{ background: good ? "rgba(63,163,77,.09)" : "rgba(228,87,46,.08)", color: "#12103a" }}>
        <b style={{ color: good ? "#3fa34d" : "#e4572e" }}>{good ? "Why it stays at 0: " : "Why it climbs: "}</b>{note}
      </p>
    </div>
  );
}

export default function ProblemDemo() {
  const a = useStack(NAIVE);
  const b = useStack(SMART);
  const both = () => { a.step(); b.step(); };
  const reset = () => { a.reset(); b.reset(); };

  return (
    <Section
      id="problem" num="01" eyebrow="The problem" tone="paper"
      title={<>A container is only as retrievable as <span className="t-ac">what sits on top of it.</span></>}
      lead="Every box above the one you need must be lifted out of the way first. Each lift is a reshuffle: wasted crane time, delayed vessels. The only lever is where each arriving box goes, before anyone knows for sure when it will leave."
    >
      <Reveal>
        <div className="grid gap-5 md:grid-cols-2">
          <Plate title="Stacked in arrival order" kicker="Without foresight" s={a} note="boxes were stacked in the order they arrived, so the one that leaves first is often buried. Every box above it must be lifted off: one lift each." />
          <Plate title="Stacked by expected exit" kicker="With foresight" s={b} good note="boxes are ordered by when they will leave, so the next one out is always on top. Nothing ever needs lifting, which is the goal, not a fault in the demo." />
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button onClick={both} disabled={a.done && b.done} className="pill disabled:opacity-40"><StepForward className="h-4 w-4" /> Retrieve next box</button>
          <button onClick={reset} className="pill-ghost"><RotateCcw className="h-4 w-4" /> Reset</button>
          <p className="t-mu max-w-md text-sm">The catch: in the real yard the leave-order is <em>not</em> known on arrival. Predicting it is the whole problem.</p>
        </div>
      </Reveal>
    </Section>
  );
}
