import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { AppData, Insights, fmt, locateStack } from "../lib/data";
import { Reveal, Section } from "./Common";

/* ---------------------------------------------------------------- probability model (mirrors solution/retrieval_model.py) */
type Atom = [number, number]; // [hours after arrival, probability]

function atoms(slot: number, pTruck: number, pRoll: number, dwell: number[]): Atom[] {
  const out: Atom[] = [[slot, (1 - pTruck) * (1 - pRoll)], [slot + 120, (1 - pTruck) * pRoll]];
  dwell.forEach((d) => out.push([d, pTruck / dwell.length]));
  return out;
}
/** P(T_new > T_resident): the chance the newcomer has to be lifted when the resident leaves. */
function pBlock(newcomer: Atom[], resident: Atom[]): number {
  let p = 0;
  for (const [tn, pn] of newcomer) for (const [tr, pr] of resident) p += pn * pr * (tn > tr ? 1 : tn === tr ? 0.5 : 0);
  return p;
}

const C = { ship: "#a99bff", roll: "#ffd166", truck: "#5eead4", hot: "#ff8a5c", ok: "#5eead4", ink: "#12103a" };

const STEPS = [
  { t: "Learn", d: "Count what the 20 train days show." },
  { t: "Predict", d: "Turn each box into a cloud of exit times." },
  { t: "Score", d: "Price every open stack in expected lifts." },
  { t: "Place", d: "Drop the box on the cheapest stack." },
  { t: "Adapt", d: "Keep learning from every retrieval." },
];

/* ---------------------------------------------------------------- small UI atoms */
function Slider({ label, hint, v, set, min, max, step, show, color }: { label: string; hint?: string; v: number; set: (n: number) => void; min: number; max: number; step: number; show: string; color: string }) {
  const pct = ((v - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-2 flex items-baseline justify-between text-sm"><span className="text-white/75">{label}</span><span className="font-mono text-base text-white">{show}</span></div>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(parseFloat(e.target.value))}
        className="stage-range w-full" style={{ ["--fill" as string]: `${pct}%`, ["--c" as string]: color }} />
      {hint && <div className="mt-1 text-xs text-white/45">{hint}</div>}
    </label>
  );
}

function Tile({ v, k, d, c }: { v: ReactNode; k: string; d: string; c?: string }) {
  return (
    <div className="rounded-2xl border border-white/12 bg-white/[.05] p-5">
      <div className="num-xl text-[52px]" style={{ color: c }}>{v}</div>
      <div className="mt-2 text-sm font-semibold uppercase tracking-[0.1em]">{k}</div>
      <div className="mt-1 text-[13px] leading-snug text-white/60">{d}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- stage 1: LEARN */
function StageLearn({ ins }: { ins: Insights | null }) {
  const all = ins?.dwell_quantiles.DISCHARGE ?? [8, 24, 42, 135, 282];
  // the model stores 15 quantiles; the ruler shows the ones people reason about
  const marks = [0.1, 0.25, 0.5, 0.75, 0.9];
  const q = all.length > 8 ? marks.map((p) => all[Math.min(all.length - 1, Math.floor(p * all.length))]) : all;
  const labels = all.length > 8 ? marks.map((p) => `${Math.round(p * 100)}%`) : ["7%", "21%", "36%", "50%", "64%", "79%", "93%"].slice(0, q.length);
  const W = 640, x = (h: number) => 24 + Math.sqrt(Math.min(h, 330) / 330) * (W - 60);   // sqrt axis: early quantiles stay legible
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile v={`${ins ? Math.round(ins.global_rates.p_truck * 100) : 28}%`} k="Truck share" d="learned per vessel, e.g. VSL003 ≈ 52%, VSL008 ≈ 6%" c={C.truck} />
        <Tile v={`${ins ? Math.round(ins.global_rates.p_roll * 100) : 19}%`} k="Rolled a call" d="ship-bound boxes that load one call late" c={C.roll} />
        <Tile v="1.00" k="Load-order fit" d="ports ascending, HEAVY → LIGHT: exact slot" c={C.ship} />
      </div>
      <div className="mt-8">
        <div className="mb-3 flex items-baseline justify-between"><h4 className="h-section text-base">How long truck-bound boxes wait</h4><span className="text-xs text-white/50">quantiles of the train data · square-root time axis</span></div>
        <svg viewBox={`0 0 ${W} 100`} className="w-full" role="img" aria-label="Truck dwell quantiles">
          <line x1="16" x2={W - 16} y1="56" y2="56" stroke="rgba(255,255,255,.25)" />
          {[0, 12, 24, 48, 96, 168, 300].map((h) => (
            <g key={h}><line x1={x(h)} x2={x(h)} y1="52" y2="60" stroke="rgba(255,255,255,.3)" /><text x={x(h)} y="84" textAnchor="middle" fontSize="11" fill="rgba(255,255,255,.5)" fontFamily="JetBrains Mono">{h}h</text></g>
          ))}
          {q.map((h, i) => (
            <g key={i}>
              <circle cx={x(h)} cy="56" r="6" fill={C.truck} />
              <text x={x(h)} y={i % 2 ? 24 : 40} textAnchor="middle" fontSize="11.5" fill="#fff" fontFamily="JetBrains Mono">{Math.round(h)}h</text>
              <text x={x(h)} y={i % 2 ? 13 : 29} textAnchor="middle" fontSize="9.5" fill="rgba(255,255,255,.5)" fontFamily="Figtree">{labels[i]}</text>
            </g>
          ))}
        </svg>
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-white/70">No black box: rates, load-window positions and dwell quantiles are plain counts over {ins ? fmt(ins.n_train_pairs) : "8,874"} matched retrievals, stored in one small JSON file.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- stage 2: PREDICT (playground) */
function Lane({ label, color, list, W, x, base }: { label: string; color: string; list: Atom[]; W: number; x: (h: number) => number; base: number }) {
  return (
    <g>
      <line x1="16" x2={W - 16} y1={base} y2={base} stroke="rgba(255,255,255,.22)" />
      <text x="16" y={base - 76} fontSize="11.5" fontWeight="700" fill={color} fontFamily="Figtree" letterSpacing="1.2">{label}</text>
      {list.map(([t, p], i) => {
        const h = Math.max(3, (p / 0.8) * 62);
        const c = i === 0 ? color : i === 1 ? C.roll : C.truck;
        return <g key={i}><line x1={x(t)} x2={x(t)} y1={base} y2={base - h} stroke={c} strokeWidth="5.5" strokeLinecap="round" opacity={i === 0 ? 1 : 0.85} /><circle cx={x(t)} cy={base - h} r="4.2" fill={c} /></g>;
      })}
    </g>
  );
}

function StagePredict({ dwell }: { dwell: number[] }) {
  const [pt, setPt] = useState(0.28);
  const [pr, setPr] = useState(0.2);
  const [res, setRes] = useState(60);
  const [nw, setNw] = useState(24);
  const A = useMemo(() => atoms(res, pt, pr, dwell), [res, pt, pr, dwell]);
  const B = useMemo(() => atoms(nw, pt, pr, dwell), [nw, pt, pr, dwell]);
  const p = pBlock(B, A);
  const verdict = p < 0.25 ? ["Safe to stack", C.ok] : p < 0.55 ? ["Risky", C.roll] : ["Likely to trap it", C.hot];
  const W = 640, x = (h: number) => 16 + (Math.min(h, 300) / 300) * (W - 32);
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-white/60">Chance the newcomer must be lifted when the resident leaves</p>
          <div className="flex items-baseline gap-4"><span className="num-xl text-[84px]" style={{ color: verdict[1] }}>{p.toFixed(2)}</span><span className="text-sm font-semibold uppercase tracking-[0.12em]" style={{ color: verdict[1] }}>{verdict[0]}</span></div>
        </div>
        <p className="max-w-xs text-[13px] leading-snug text-white/55">Each spike is a possible exit time. <span style={{ color: C.ship }}>Violet</span>: the ship slot. <span style={{ color: C.roll }}>Amber</span>: rolled to the next call. <span style={{ color: C.truck }}>Teal</span>: truck pick-up.</p>
      </div>
      <svg viewBox={`0 0 ${W} 230`} className="mt-4 w-full" role="img" aria-label="Exit-time probability clouds for a resident and a newcomer">
        <Lane label="RESIDENT (already in the stack)" color={C.ship} list={A} W={W} x={x} base={104} />
        <Lane label="NEWCOMER (about to go on top)" color="#c9beff" list={B} W={W} x={x} base={206} />
        {[0, 48, 96, 144, 192, 240, 288].map((h) => <text key={h} x={x(h)} y="224" textAnchor="middle" fontSize="10.5" fill="rgba(255,255,255,.45)" fontFamily="JetBrains Mono">{h}h</text>)}
      </svg>
      <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <Slider label="Resident's ship slot" v={res} set={setRes} min={6} max={150} step={1} show={`${res} h`} color={C.ship} />
        <Slider label="Newcomer's ship slot" v={nw} set={setNw} min={6} max={150} step={1} show={`${nw} h`} color="#c9beff" />
        <Slider label="P(leaves by truck)" v={pt} set={setPt} min={0} max={0.6} step={0.01} show={`${(pt * 100).toFixed(0)}%`} color={C.truck} />
        <Slider label="P(rolled to the next call)" v={pr} set={setPr} min={0} max={0.5} step={0.01} show={`${(pr * 100).toFixed(0)}%`} color={C.roll} />
      </div>
      <p className="mt-5 text-[15px] leading-relaxed text-white/65">Even when the newcomer sails <i>before</i> the resident, unpredictable truck pick-ups keep this above zero. That is why the policy weighs probabilities instead of comparing single departure dates.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- stage 3: SCORE (real candidates drawn as stacks) */
function StackDrawing({ height, chosen }: { height: number; chosen: boolean }) {
  const bw = 96, bh = 22, gap = 4, base = 168;
  return (
    <svg viewBox="0 0 132 190" className="mx-auto h-[150px]" aria-hidden>
      <line x1="10" x2="122" y1={base + 4} y2={base + 4} stroke="rgba(255,255,255,.4)" strokeWidth="2" />
      {Array.from({ length: height }, (_, i) => (
        <g key={i}>
          <rect x="18" y={base - (i + 1) * (bh + gap) + gap} width={bw} height={bh} rx="2" fill="#4a4785" />
          {Array.from({ length: 14 }, (_, k) => <rect key={k} x={26 + k * 6.4} y={base - (i + 1) * (bh + gap) + gap + 4} width="2" height={bh - 8} fill="rgba(255,255,255,.1)" />)}
        </g>
      ))}
      <motion.g initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 180, damping: 14, delay: chosen ? 0.25 : 0.1 }}>
        <rect x="18" y={base - (height + 1) * (bh + gap) + gap} width={bw} height={bh} rx="2" fill={chosen ? "#7c6cf0" : "none"} stroke={chosen ? "#c9beff" : "rgba(255,255,255,.55)"} strokeDasharray={chosen ? "0" : "4 3"} strokeWidth="1.6" />
        <text x={18 + bw / 2} y={base - (height + 1) * (bh + gap) + gap + 15} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff" fontFamily="JetBrains Mono">NEW</text>
      </motion.g>
    </svg>
  );
}

function StageScore({ data }: { data: AppData | null }) {
  const samples = data?.insights.explain.slice(0, 6) ?? [];
  const [i, setI] = useState(0);
  const s = samples[i];
  if (!data || !s) return <div className="h-72 animate-pulse rounded-2xl bg-white/5" />;
  const max = Math.max(...s.top3.map((c) => c.exp_reshuffles), 0.4);
  return (
    <div>
      <p className="text-[15px] leading-relaxed text-white/70">For each arrival the policy prices <b className="text-white">every open stack</b> and keeps the cheapest. These are the best three candidates from real placements in the test replay.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {samples.map((x, n) => (
          <button key={x.event} onClick={() => setI(n)} className={`rounded-full border px-3 py-1 font-mono text-xs transition ${n === i ? "border-white bg-white text-night" : "border-white/25 text-white/70 hover:border-white/60"}`}>{x.event}</button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 text-sm text-white/60"><b className="text-white">{s.type === "DISCHARGE" ? "Ship discharge" : "Truck arrival"}</b><span className="font-mono">{s.vessel}</span><span className="font-mono">{s.port}</span><span className="font-mono">{s.weight}</span></div>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {s.top3.map((c, n) => {
          const loc = locateStack(data.replay.blocks, c.stack);
          return (
            <motion.div key={`${s.event}-${c.stack}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.08 }}
              className={`relative rounded-2xl border p-4 ${n === 0 ? "border-[#c9beff] bg-white/[.10] shadow-[0_0_0_4px_rgba(169,155,255,.15)]" : "border-white/12 bg-white/[.04]"}`}>
              <span className={`absolute left-3 top-3 grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${n === 0 ? "bg-[#a99bff] text-night" : "bg-white/12 text-white/70"}`}>{n + 1}</span>
              {n === 0 && <span className="absolute right-3 top-3 rounded-full bg-[#5eead4] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-night">played</span>}
              <div className="pt-6"><StackDrawing height={Math.min(c.height, 4)} chosen={n === 0} /></div>
              <div className="mt-3 font-mono text-[12px] text-white/75">{loc.block} · bay {loc.bay} · row {loc.row}</div>
              <div className="mt-1 flex items-baseline gap-2"><span className="num-xl text-[40px]">{c.exp_reshuffles.toFixed(2)}</span><span className="text-xs text-white/55">expected lifts</span></div>
              <div className="mt-2 h-1.5 rounded-full bg-white/12"><div className="h-full rounded-full" style={{ width: `${Math.max(5, (c.exp_reshuffles / max) * 100)}%`, background: n === 0 ? C.ship : "rgba(255,255,255,.5)" }} /></div>
              <div className="mt-2 text-[11px] text-white/45">tier {c.height + 1} · score {c.score.toFixed(2)}</div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- stage 4: PLACE */
function StagePlace() {
  return (
    <div className="grid items-center gap-8 md:grid-cols-[220px_1fr]">
      <div className="relative mx-auto h-[250px] w-[170px]">
        <svg viewBox="0 0 170 250" className="h-full w-full" aria-hidden>
          <line x1="10" x2="160" y1="238" y2="238" stroke="rgba(255,255,255,.4)" strokeWidth="2" />
          {[0, 1, 2].map((i) => (<g key={i}><rect x="20" y={210 - i * 30} width="130" height="26" rx="2" fill="#4a4785" />{Array.from({ length: 18 }, (_, k) => <rect key={k} x={28 + k * 6.6} y={214 - i * 30} width="2" height="18" fill="rgba(255,255,255,.1)" />)}</g>))}
        </svg>
        <motion.div className="absolute left-[20px] top-0 grid h-[26px] w-[130px] place-items-center rounded-sm bg-[#7c6cf0] text-[11px] font-bold tracking-wider text-white"
          animate={{ y: [-30, 96, 96, -30], opacity: [0, 1, 1, 0] }} transition={{ duration: 3.2, repeat: Infinity, times: [0, 0.35, 0.85, 1], ease: "easeInOut" }}>NEW</motion.div>
      </div>
      <div>
        <p className="text-[15px] leading-relaxed text-white/70">The cheapest stack wins, and the placement is valid by construction: the tier is always <span className="font-mono text-white">height + 1</span>, the block and bay exist, and full stacks are never candidates.</p>
        <div className="mt-6 grid grid-cols-3 gap-3">
          <Tile v="1,920" k="Stacks" d="scored per decision, in one NumPy pass" c={C.ship} />
          <Tile v="≈12 ms" k="Latency" d="per placement, pure Python" c={C.roll} />
          <Tile v="0" k="Invalid" d="in 9,861 test placements" c={C.truck} />
        </div>
        <pre className="mt-5 overflow-x-auto rounded-2xl border border-white/12 bg-black/25 p-4 font-mono text-[12.5px] leading-6 text-white/85"><code>{`cost  = G[M].sum(1)             # expected lifts, every stack at once
score = cost + 0.03 * height    # tiny preference for low stacks
best  = int(np.argmin(score))   # the cheapest stack
return Position(block, bay, row, height[best] + 1)`}</code></pre>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- stage 5: ADAPT (the real Bayesian update) */
function StageAdapt({ ins }: { ins: Insights | null }) {
  const prior = ins?.global_rates.p_truck ?? 0.28;
  const S = 10;                                   // PRIOR_STRENGTH in solution/retrieval_model.py
  const [n, setN] = useState(24);
  const [share, setShare] = useState(0.5);
  const post = (n * share + S * prior) / (n + S);
  const bar = (v: number) => `${Math.min(100, v * 100)}%`;
  return (
    <div>
      <p className="text-[15px] leading-relaxed text-white/70">Every retrieval updates the vessel's truck and roll rates. This is the exact Beta-smoothing rule the model uses, with a prior worth {S} observations:</p>
      <div className="mt-4 rounded-2xl border border-white/12 bg-white/[.05] px-5 py-4 text-center serif text-[clamp(1.2rem,2.4vw,1.8rem)]">
        p̂ = ( k + {S} · p<sub>prior</sub> ) / ( n + {S} )
      </div>
      <p className="mt-2 text-center text-xs text-white/50">n = exits observed for this vessel · k = how many of them left by truck · p<sub>prior</sub> = the train-data average</p>
      <div className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <Slider label="Exits observed for this vessel (n)" v={n} set={setN} min={0} max={200} step={1} show={`${n}`} color={C.ship} />
        <Slider label="Share of them by truck" v={share} set={setShare} min={0} max={1} step={0.01} show={`${Math.round(share * 100)}%`} color={C.truck} />
      </div>
      <div className="mt-8">
        <div className="relative h-4 rounded-full bg-white/12">
          <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: bar(post), background: "linear-gradient(90deg,#7c6cf0,#5eead4)" }} />
          <span className="absolute -top-1.5 h-7 w-0.5 bg-white/70" style={{ left: bar(prior) }} />
        </div>
        <div className="relative mt-2 h-10 text-xs">
          <span className="absolute -translate-x-1/2 text-white/55" style={{ left: bar(prior) }}>prior {Math.round(prior * 100)}%</span>
        </div>
        <div className="flex items-baseline gap-3"><span className="num-xl text-[56px]" style={{ color: C.truck }}>{Math.round(post * 100)}%</span><span className="text-sm text-white/60">estimated truck share, {n === 0 ? "prior only" : `after ${n} exits`}</span></div>
      </div>
      <p className="mt-3 text-[15px] leading-relaxed text-white/65">With few observations the estimate stays near the prior; after a few dozen exits the vessel's own history dominates. The yard mirror is also re-synchronised whenever the simulator re-stacks boxes.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- section */
export default function Algorithm({ data }: { data: AppData | null }) {
  const [step, setStep] = useState(1);
  const railRef = useRef<HTMLOListElement>(null);
  const nodes = useRef<(HTMLSpanElement | null)[]>([]);
  const [rail, setRail] = useState({ top: 20, total: 0, fill: 0 });      // px, measured from the real node positions
  useEffect(() => {
    const measure = () => {
      const ol = railRef.current, first = nodes.current[0], last = nodes.current[STEPS.length - 1], cur = nodes.current[step];
      if (!ol || !first || !last || !cur) return;
      const base = ol.getBoundingClientRect().top;
      const c = (el: HTMLElement) => el.getBoundingClientRect().top - base + el.offsetHeight / 2;
      setRail({ top: c(first), total: c(last) - c(first), fill: c(cur) - c(first) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step]);
  useEffect(() => {
    const on = () => { if (location.hash === "#playground") setStep(1); };
    on(); window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const ins = data?.insights ?? null;

  const stage = [
    <StageLearn key="0" ins={ins} />,
    <StagePredict key="1" dwell={ins?.dwell_quantiles.DISCHARGE ?? [8, 24, 42, 135, 282]} />,
    <StageScore key="2" data={data} />,
    <StagePlace key="3" />,
    <StageAdapt key="4" ins={ins} />,
  ][step];

  return (
    <Section
      id="algorithm" num="03" eyebrow="The algorithm" tone="paper" wide
      title={<>Expected-blocking stacking: <span className="t-ac">minimise the reshuffles you can predict.</span></>}
      lead="A reshuffle happens when a box that leaves later sits above one that leaves earlier. So score every stack by the probability of exactly that, and be honest about what is uncertain. The idea follows the stochastic relocation model of Zweers, Bhulai and van der Mei (EJOR 2020), extended with exit-time distributions learned from the data."
    >
      {/* the whole policy in one line */}
      <Reveal>
        <div className="rounded-3xl border t-ln bg-white px-6 py-9 md:px-12 md:py-12">
          <div className="serif text-center text-[clamp(1.5rem,3.8vw,3.3rem)] leading-[1.25]">
            score(<i>s</i>) = <span style={{ color: "#3b2fa0" }}>Σ</span><sub className="text-[.5em]"><i>c</i> ∈ <i>s</i></sub>{" "}
            <span className="border-b-[3px]" style={{ borderColor: "#e4572e" }}>P( T<sub className="text-[.55em]">new</sub> &gt; T<sub className="text-[.55em]"><i>c</i></sub> )</span> + 0.03 · <i>h</i>(<i>s</i>)
          </div>
          <div className="mx-auto mt-9 grid max-w-4xl gap-6 text-[15px] leading-relaxed md:grid-cols-3">
            <div className="t-ln border-t pt-3"><b style={{ color: "#3b2fa0" }}>Σ over the stack.</b> <span className="t-mu">Add up the risk to every box already there.</span></div>
            <div className="t-ln border-t pt-3"><b style={{ color: "#e4572e" }}>The lift probability.</b> <span className="t-mu">Chance the new box is still on top when box <i>c</i> must leave: one expected reshuffle.</span></div>
            <div className="t-ln border-t pt-3"><b>A whisper of height.</b> <span className="t-mu">A tiny tie-break that prefers low stacks.</span></div>
          </div>
        </div>
      </Reveal>

      {/* stepper + stage */}
      <div id="playground" className="mt-12 grid scroll-mt-24 gap-8 lg:grid-cols-[330px_1fr]">
        <ol ref={railRef} className="relative self-start">
          <div className="absolute left-[19px] w-px bg-[var(--ln)]" style={{ top: rail.top, height: rail.total }} />
          {/* the filled line runs from step 1 down to whichever step is selected */}
          <motion.div className="absolute left-[18px] w-[3px] rounded bg-[#3b2fa0]" style={{ top: rail.top }}
            initial={false} animate={{ height: rail.fill }} transition={{ type: "spring", stiffness: 160, damping: 22 }} />
          {STEPS.map((s, i) => {
            const on = i === step;
            return (
              <li key={s.t} className="relative">
                <button onClick={() => setStep(i)} className="group relative flex w-full items-start gap-5 py-4 text-left" aria-current={on}>
                  <span ref={(el) => { nodes.current[i] = el; }} className={`relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 text-sm font-bold transition ${on ? "border-[#3b2fa0] bg-[#3b2fa0] text-white" : i < step ? "border-[#3b2fa0] bg-white text-[#3b2fa0]" : "t-ln bg-white t-mu group-hover:border-[#3b2fa0]"}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="num-xl pointer-events-none absolute -right-1 top-1/2 -translate-y-1/2 text-[72px] opacity-[.08]">0{i + 1}</span>
                    <span className={`h-section block text-xl transition ${on ? "t-ac" : ""}`}>{s.t}</span>
                    <span className="t-mu block pr-16 text-[15px] leading-snug">{s.d}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="relative isolate overflow-hidden rounded-[28px] bg-night p-6 text-white shadow-[0_30px_70px_-30px_rgba(18,16,58,.7)] md:p-9" style={{ minHeight: 560 }}>
          <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(420px circle at 100% 0%, rgba(91,75,196,.32), transparent 70%)" }} />
          <div className="relative">
            <div className="mb-6 flex items-center justify-between">
              <p className="eyebrow" style={{ color: "#a99bff" }}>Step {step + 1} of 5 · {STEPS[step].t}</p>
              <div className="flex gap-2">
                <button aria-label="Previous step" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))} className="grid h-9 w-9 place-items-center rounded-full border border-white/25 transition hover:bg-white/10 disabled:opacity-30"><ArrowLeft className="h-4 w-4" /></button>
                <button aria-label="Next step" disabled={step === 4} onClick={() => setStep((s) => Math.min(4, s + 1))} className="grid h-9 w-9 place-items-center rounded-full bg-white text-night transition hover:bg-white/90 disabled:opacity-30"><ArrowRight className="h-4 w-4" /></button>
              </div>
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.28 }}>
                {stage}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <div className="mt-16 grid gap-10 md:grid-cols-3">
        <Reveal>
          <div className="t-ln h-full border-t pt-5">
            <h3 className="h-section text-lg">Complexity per decision</h3>
            <p className="t-mu mt-2 text-[15px] leading-relaxed">
              <span className="t-fg font-mono">O(B · A · K)</span> time, with B ≈ boxes in non-full stacks (≤ 7k), A ≤ 18 atoms for the newcomer and K = 18 per resident: one broadcast NumPy pass.
              Space <span className="t-fg font-mono">O(N·K)</span> for a float table over ≤ 14k box rows.
            </p>
          </div>
        </Reveal>
        <Reveal delay={0.06}>
          <div className="t-ln h-full border-t pt-5">
            <h3 className="h-section text-lg">Alternatives rejected</h3>
            <ul className="t-mu mt-2 space-y-2 text-[15px] leading-relaxed">
              <li><b className="t-fg">Sort by ETD only</b>: 0.99. Same-vessel boxes tie and stack in random order.</li>
              <li><b className="t-fg">Best-fit gap penalty</b>: no reliable gain; positive weights are clearly worse.</li>
              <li><b className="t-fg">Steering the simulator's re-stacking</b>: worse; the effect is real but fragile.</li>
              <li><b className="t-fg">MIP / RL</b>: the future is unknown and the budget is milliseconds; the mixture model already captures the signal.</li>
            </ul>
          </div>
        </Reveal>
        <Reveal delay={0.12}>
          <div className="t-ln h-full border-t pt-5">
            <h3 className="h-section text-lg">Two traps found in the data</h3>
            <ul className="t-mu mt-2 space-y-2 text-[15px] leading-relaxed">
              <li><b className="t-fg">Ghost slots.</b> The test yard has 313 stacks with tier gaps; the loader pads them with empty entries that still count as height and as blockers. The policy models them as boxes that never leave.</li>
              <li><b className="t-fg">Label ≠ reality.</b> About 20% of ship-bound boxes load one call later than their ETD says.</li>
            </ul>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
