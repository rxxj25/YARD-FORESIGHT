import { ReactNode, useMemo } from "react";
import { Insights, fmt } from "../lib/data";
import { Reveal, Section } from "./Common";

const W_COL: Record<string, string> = { HEAVY: "#ff8a5c", MEDIUM: "#ffd166", LIGHT: "#7dd3fc" };

function Block({ title, note, read, children, className = "" }: { title: string; note: ReactNode; read?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`t-ln border-t pt-5 ${className}`}>
      <h3 className="h-section text-lg">{title}</h3>
      <p className="t-mu mb-6 mt-2 max-w-xl text-[15px] leading-relaxed">{note}</p>
      {children}
      {read && (
        <div className="mt-5 rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed" style={{ borderColor: "var(--ln)", background: "rgba(255,255,255,.04)" }}>
          <span className="mr-2 text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: "var(--accent)" }}>How to read this</span>
          <span className="t-mu">{read}</span>
        </div>
      )}
    </div>
  );
}

/** Numbers in brief: big serif numerals, hairline-separated. */
function Brief({ items }: { items: { v: string; k: string; d: string; c?: string }[] }) {
  return (
    <div className="t-ln grid grid-cols-2 divide-x border-y md:grid-cols-4" style={{ borderColor: "var(--ln)" }}>
      {items.map((x) => (
        <div key={x.k} className="px-4 py-8 first:pl-0 md:px-8" style={{ borderColor: "var(--ln)" }}>
          <div className="num-xl text-[64px] md:text-[96px]" style={{ color: x.c }}>{x.v}</div>
          <div className="mt-3 text-sm font-semibold uppercase tracking-[0.1em]">{x.k}</div>
          <div className="t-mu mt-1 text-sm leading-snug">{x.d}</div>
        </div>
      ))}
    </div>
  );
}

/** 10 x 10 dot matrix: every dot is 1% of matched retrievals. */
function Waffle({ ship, truck }: { ship: number; truck: number }) {
  const pct = Math.round((ship / (ship + truck)) * 100);
  const R = 9, G = 26;
  return (
    <div className="flex flex-wrap items-center gap-8">
      <svg viewBox={`0 0 ${G * 10} ${G * 10}`} className="w-full max-w-[300px]" role="img" aria-label={`${pct}% leave by ship, ${100 - pct}% by truck`}>
        {Array.from({ length: 100 }, (_, i) => {
          const col = Math.floor(i / 10), row = 9 - (i % 10);
          return <circle key={i} className="a-pop" style={{ animationDelay: `${i * 9}ms`, transformOrigin: `${col * G + G / 2}px ${row * G + G / 2}px` }}
            cx={col * G + G / 2} cy={row * G + G / 2} r={R} fill={i < pct ? "#a99bff" : "#5eead4"} />;
        })}
      </svg>
      <div className="space-y-4 text-[15px]">
        <div className="flex items-center gap-3"><i className="h-3.5 w-3.5 rounded-full" style={{ background: "#a99bff" }} /><span><b className="serif text-3xl">{pct}</b> <span className="t-mu">of 100 leave by ship, at a scheduled time</span></span></div>
        <div className="flex items-center gap-3"><i className="h-3.5 w-3.5 rounded-full" style={{ background: "#5eead4" }} /><span><b className="serif text-3xl">{100 - pct}</b> <span className="t-mu">collected by truck, at random</span></span></div>
      </div>
    </div>
  );
}

function Staircase({ data }: { data: Insights["load_scatter"] }) {
  const ports = useMemo(() => [...new Set(data.points.map((p) => p[1]))].sort(), [data]);
  const maxT = Math.max(...data.points.map((p) => p[0]), 1);
  const W = 640, H = 300, L = 52, T = 14, B = 30;
  const rowY = (i: number) => T + ((H - T - B) * (i + 0.5)) / ports.length;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Load order: ports ascending, heavy first">
        {ports.map((p, i) => (
          <g key={p}>
            <line x1={L} x2={W - 6} y1={rowY(i)} y2={rowY(i)} stroke="var(--ln)" />
            <text x={L - 10} y={rowY(i) + 4} textAnchor="end" fontSize="11" fill="var(--mu)" fontFamily="JetBrains Mono">{p.replace("PORT_", "P")}</text>
          </g>
        ))}
        {data.points.map((p, i) => {
          const yi = ports.indexOf(p[1]);
          const off = p[2] === "HEAVY" ? -5 : p[2] === "LIGHT" ? 5 : 0;
          return <circle key={i} cx={L + ((W - L - 12) * p[0]) / maxT} cy={rowY(yi) + off} r="2.3" fill={W_COL[p[2]]} opacity=".92" />;
        })}
        <text x={L} y={H - 8} fontSize="11" fill="var(--mu)" fontFamily="JetBrains Mono">load window opens →</text><text x="6" y="11" fontSize="10.5" fill="var(--mu)" fontFamily="Figtree">destination port ↓</text>
        <text x={W - 10} y={H - 8} textAnchor="end" fontSize="11" fill="var(--mu)" fontFamily="JetBrains Mono">{maxT.toFixed(0)} h later (window closes)</text>
      </svg>
      <div className="t-mu mt-2 flex flex-wrap gap-5 text-sm">
        {Object.entries(W_COL).map(([k, c]) => <span key={k}><i className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} />{k.toLowerCase()}</span>)}
        <span>· one dot = one container, {data.vessel}</span>
      </div>
    </div>
  );
}

function DwellHist({ hist }: { hist: [number, number][] }) {
  const W = 640, H = 286, L = 8, B = 50, T = 48;
  const max = Math.max(...hist.map((h) => h[1]), 1);
  const bw = (W - L * 2) / hist.length;
  const fastEnd = hist.findIndex((h) => h[0] >= 48);
  const tailStart = hist.findIndex((h) => h[0] >= 96);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Truck dwell-time histogram">
      {hist.map(([lo, n], i) => {
        const h = ((H - T - B) * n) / max;
        const x = L + i * bw + 5;
        const hot = i < fastEnd;
        return (
          <g key={lo}>
            <rect className="a-gy" style={{ animationDelay: `${i * 50}ms` }} x={x} y={H - B - h} width={bw - 10} height={h} rx="2" fill={hot ? "#ffd166" : "#a99bff"} opacity={hot ? 1 : 0.8} />
            <text x={x + (bw - 10) / 2} y={H - B - h - 6} textAnchor="middle" fontSize="11" fill="var(--fg)" fontFamily="JetBrains Mono">{n}</text>
            <text x={x + (bw - 10) / 2} y={H - B + 16} textAnchor="middle" fontSize="10.5" fill="var(--mu)" fontFamily="JetBrains Mono">{lo}h</text>
          </g>
        );
      })}
      <line x1={L} x2={W - L} y1={H - B} y2={H - B} stroke="var(--ln)" />
      <text x={W / 2} y={H - 1} textAnchor="middle" fontSize="11" fill="var(--mu)" fontFamily="Figtree">hours the container waited before its truck came →</text>
      <text x={L + 2} y={T - 14} fontSize="10.5" fill="var(--mu)" fontFamily="Figtree" style={{ display: "none" }}>containers</text>
      {fastEnd > 0 && <g><path d={`M${L + 5} 22 H${L + fastEnd * bw - 5}`} stroke="#ffd166" strokeWidth="1.5" /><text x={L + 5} y="14" fontSize="11" fill="#ffd166" fontFamily="Figtree" fontWeight="600">FAST LANE · under 2 days</text></g>}
      {tailStart > 0 && <g><path d={`M${L + tailStart * bw + 5} 22 H${W - L - 5}`} stroke="#a99bff" strokeWidth="1.5" /><text x={W - L - 5} y="14" textAnchor="end" fontSize="11" fill="#a99bff" fontFamily="Figtree" fontWeight="600">LONG TAIL · up to two weeks</text></g>}
    </svg>
  );
}

function VesselBars({ vessels }: { vessels: Insights["vessels"] }) {
  const rows = [...vessels].filter((v) => v.n >= 60).sort((a, b) => b.p_truck - a.p_truck);
  const max = Math.max(...rows.map((r) => r.p_truck), 0.01);
  return (
    <div className="space-y-2.5">
      {rows.map((v, i) => (
        <div key={v.id} className="grid grid-cols-[112px_1fr_48px] items-center gap-3 text-sm">
          <span className="t-mu font-mono text-[13px]">{v.id}{v.p_truck >= 0.99 && <sup className="ml-1 text-[9px] font-sans font-semibold uppercase tracking-wide" style={{ color: "#5eead4" }}>truck-only</sup>}</span>
          <div className="relative h-3 overflow-hidden rounded-full" style={{ background: "var(--ln)" }}>
            <div className="a-gx absolute inset-y-0 left-0 rounded-full" style={{ width: `${(v.p_truck / max) * 100}%`, background: v.p_truck >= 0.99 ? "#5eead4" : v.id === "VSL003" || v.id === "VSL008" ? "#ffd166" : "#a99bff", animationDelay: `${i * 45}ms` }} />
          </div>
          <span className="text-right font-mono text-[13px]">{Math.round(v.p_truck * 100)}%</span>
        </div>
      ))}
      <p className="t-mu pt-2 text-[13px]">Share of a vessel's boxes that leave by truck. Four vessels have no ship calls at all (truck-only); among the rest VSL003 is truck-heavy and VSL008 almost never.</p>
    </div>
  );
}

function Sparks({ hod }: { hod: Record<string, number[]> }) {
  const series: [string, string, string][] = [["LOAD", "Ship loading", "#a99bff"], ["DISCHARGE", "Ship discharge", "#7dd3fc"], ["TRUCK_DLVR", "Truck delivery", "#ffd166"], ["TRUCK_RECV", "Truck receiving", "#5eead4"]];
  return (
    <div className="grid grid-cols-2 gap-x-8 gap-y-9 md:grid-cols-4">
      {series.map(([k, label, c]) => {
        const v = hod[k] ?? [];
        const max = Math.max(...v, 1), peak = v.indexOf(max);
        const W = 240, H = 74;
        const pts = v.map((y, i) => `${(i / 23) * W},${H - 6 - (y / max) * (H - 16)}`);
        const line = `M${pts.join(" L")}`;
        return (
          <div key={k}>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
              <path d={`${line} L${W},${H} L0,${H} Z`} fill={c} opacity=".16" />
              <path d={line} fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round" />
              <circle cx={(peak / 23) * W} cy={10} r="3.8" fill={c} />
            </svg>
            <div className="t-mu -mt-0.5 flex justify-between font-mono text-[10px]"><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>24h</span></div>
            <div className="mt-2 text-sm font-semibold">{label}</div>
            <div className="t-mu text-[13px]">busiest at {String(peak).padStart(2, "0")}:00 · {fmt(max)} events in that hour</div>
          </div>
        );
      })}
    </div>
  );
}

export default function DataInsights({ ins }: { ins: Insights | null }) {
  return (
    <Section
      id="data" num="02" eyebrow="What 20 days of train data say" tone="night" wide
      title={<>The chaos is <span className="t-ac">structured.</span></>}
      lead="Before writing a line of policy I mined the training period for regularities. Three of them carry almost all of the signal."
    >
      {!ins ? <div className="h-96 animate-pulse rounded-2xl bg-white/5" /> : (
        <div className="space-y-14">
          <Reveal>
            <Brief items={[
              { v: `${Math.round((ins.exit_split.LOAD / (ins.exit_split.LOAD + ins.exit_split.TRUCK_DLVR)) * 100)}%`, k: "leave by ship", d: `of ${fmt(ins.n_train_pairs)} matched retrievals, at a scheduled time`, c: "#a99bff" },
              { v: `${Math.round((ins.exit_split.TRUCK_DLVR / (ins.exit_split.LOAD + ins.exit_split.TRUCK_DLVR)) * 100)}%`, k: "leave by truck", d: "at a time no attribute predicts beyond the vessel", c: "#5eead4" },
              { v: `${Math.round(ins.global_rates.p_roll * 100)}%`, k: "rolled a call", d: "of ship-bound boxes load one call later than labelled", c: "#ffd166" },
              { v: "1.00", k: "load-order rank fit", d: "ports ascending, then HEAVY → MEDIUM → LIGHT" },
            ]} />
          </Reveal>

          <div className="grid gap-x-14 gap-y-14 md:grid-cols-2">
            <Reveal><Block title="Two ways out" note="How containers leave the yard." read="Each of the 100 dots stands for 1% of the 8,874 retrievals we could match to an arrival. Violet dots left on a ship at a scheduled time; teal dots were collected by a truck at an unscheduled time."><Waffle ship={ins.exit_split.LOAD} truck={ins.exit_split.TRUCK_DLVR} /></Block></Reveal>
            <Reveal delay={0.05}><Block title="Loading is a staircase" note="Within a load window, ports go in ascending order and each port loads heavy first. Knowing a ship-bound box's port and weight pins down its slot almost exactly." read="Horizontal: hours since the load window opened. Vertical: the container's destination port. One dot is one container, coloured by weight class. Dots climb left to right in clean steps because the ship loads one port at a time, heaviest boxes first, so a box's port and weight tell us when it will be lifted aboard."><Staircase data={ins.load_scatter} /></Block></Reveal>
            <Reveal><Block title="Truck pick-ups are the wild card" note="How long truck-bound boxes sit before collection: a fast lane, then a long tail. This is the main uncertainty left after the model." read="Horizontal: how many hours a truck-bound container waited before pickup, grouped into time bins. Vertical (number above each bar): how many containers fell in that bin. The tall yellow bars on the left are pickups within about two days; the violet bars on the right are the long tail, up to two weeks. That spread is why their exit time cannot be pinned down."><DwellHist hist={ins.truck_dwell_hist} /></Block></Reveal>
            <Reveal delay={0.05}><Block title="Each vessel has a personality" note="Truck share differs sharply by vessel, so rates are learned per vessel (Beta-smoothed) and keep updating online." read="Each row is one vessel. The bar length is the percentage of that vessel's containers that leave by truck instead of by ship. Teal rows are truck-only vessels that never call at the berth; yellow rows are the extremes among real ships."><VesselBars vessels={ins.vessels} /></Block></Reveal>
          </div>

          <Reveal><Block title="Gate and berth rhythm" note="Events per hour of day. Trucks work the gate from 06:00 to 22:00; ship operations run around the clock. Context, but too weak to sharpen exit-time estimates." read="Each small chart is one kind of event. Horizontal: hour of the day, 00:00 to 24:00. Vertical: how many events happened in that hour of the day, added up over the 20 train days, each chart scaled to its own busiest hour. The dot marks the busiest hour. Truck curves drop to near zero at night; ship curves never do."><Sparks hod={ins.hour_of_day} /></Block></Reveal>
        </div>
      )}
    </Section>
  );
}
