import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Box, Grid3x3, Pause, Play } from "lucide-react";
import { AppData, Replay as ReplayData, URGENCY_COLORS, URGENCY_LABELS, decodeFrame, fmt } from "../lib/data";
import { Reveal, Section } from "./Common";

const YardScene = lazy(() => import("./YardScene"));

/** Draws the ten blocks as a heat-map: hue = how soon the top box leaves, brightness = stack height. */
function Heat({ replay, frame, label, accent }: { replay: ReplayData; frame: string; label: string; accent: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const { h, u } = decodeFrame(frame);
    const S = 5, gap = 8, cols = 2;
    const colW = Math.max(...replay.blocks.map((b) => b.bays)) * S + gap;
    const rowH = 6 * S + gap;
    const W = colW * cols, H = rowH * 5;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    let s = 0;
    replay.blocks.forEach((b, bi) => {
      const ox = (bi < 5 ? 0 : 1) * colW, oy = (bi % 5) * rowH;
      g.fillStyle = "rgba(255,255,255,0.07)";
      g.fillRect(ox - 1, oy - 1, b.bays * S + 1, b.rows * S + 1);
      for (let bay = 0; bay < b.bays; bay++) for (let row = 0; row < b.rows; row++) {
        const hh = h[s];
        if (hh) {
          g.globalAlpha = 0.28 + (hh / 5) * 0.72;
          g.fillStyle = URGENCY_COLORS[u[s]];
          g.fillRect(ox + bay * S, oy + row * S, S - 1, S - 1);
        }
        s++;
      }
      g.globalAlpha = 1;
    });
  }, [frame, replay]);
  return (
    <div className="rounded-2xl border t-ln bg-white/[.06] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold" style={{ color: accent }}>{label}</span>
      </div>
      <canvas ref={ref} className="w-full" style={{ aspectRatio: "2 / 1.55" }} />
    </div>
  );
}

function Curves({ replay, at }: { replay: ReplayData; at: number }) {
  const W = 900, H = 330, L = 64, R = 92, T = 30, B = 44;
  const ratio = (c: [number, number, number][]) => c.map(([i, r, n]) => [i, n ? r / n : 0] as const);
  const a = ratio(replay.curve_ebs), b = ratio(replay.curve_greedy);
  const maxI = replay.n_events, maxV = 1;
  const X = (i: number) => L + (i / maxI) * (W - L - R);
  const Y = (v: number) => H - B - (v / maxV) * (H - B - T);
  const line = (s: readonly (readonly [number, number])[]) => s.map(([i, v], k) => `${k ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const area = (s: readonly (readonly [number, number])[]) => `${line(s)} L${X(s[s.length - 1][0]).toFixed(1)},${Y(0)} L${X(s[0][0]).toFixed(1)},${Y(0)} Z`;
  const k = Math.min(at, a.length - 1);
  const ca = a[k], cb = b[k], la = a[a.length - 1], lb = b[b.length - 1];
  const tick = (f: number) => fmtDay(replay.stamps[Math.min(replay.stamps.length - 1, Math.round(f * (replay.stamps.length - 1)))]);
  const chip = (x: number, y: number, text: string, color: string, dy = 0) => (
    <g transform={`translate(${Math.min(x + 10, W - R - 70)},${y + dy})`}>
      <rect x="0" y="-12" width="62" height="22" rx="11" fill={color} /><text x="31" y="3.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="#12103a" fontFamily="JetBrains Mono">{text}</text>
    </g>
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Running reshuffles per retrieval for both yards">
      <defs>
        <linearGradient id="gF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a99bff" stopOpacity=".38" /><stop offset="1" stopColor="#a99bff" stopOpacity="0" /></linearGradient>
        <linearGradient id="gB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd166" stopOpacity=".22" /><stop offset="1" stopColor="#ffd166" stopOpacity="0" /></linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="rgba(255,255,255,0.10)" /><text x={L - 10} y={Y(v) + 4} textAnchor="end" fontSize="11.5" fill="rgba(255,255,255,.55)" fontFamily="JetBrains Mono">{v.toFixed(2)}</text></g>
      ))}
      <text x="14" y={(T + H - B) / 2} transform={`rotate(-90 14 ${(T + H - B) / 2})`} textAnchor="middle" fontSize="11.5" fill="rgba(255,255,255,.55)" fontFamily="Figtree">reshuffles per retrieval (running average)</text>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={L + f * (W - L - R)} y={H - 16} textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"} fontSize="11.5" fill="rgba(255,255,255,.55)" fontFamily="JetBrains Mono">{tick(f)}</text>)}
      <path d={area(b)} fill="url(#gB)" /><path d={area(a)} fill="url(#gF)" />
      <path d={line(b)} fill="none" stroke="#ffd166" strokeWidth="2.4" strokeLinejoin="round" />
      <path d={line(a)} fill="none" stroke="#a99bff" strokeWidth="3" strokeLinejoin="round" />
      {/* end-of-line labels */}
      <text x={X(lb[0]) + 10} y={Y(lb[1]) + 4} fontSize="13" fontWeight="700" fill="#ffd166" fontFamily="Figtree">Baseline {lb[1].toFixed(2)}</text>
      <text x={X(la[0]) + 10} y={Y(la[1]) + 4} fontSize="13" fontWeight="700" fill="#a99bff" fontFamily="Figtree">Foresight {la[1].toFixed(2)}</text>
      {/* playhead */}
      <line x1={X(ca[0])} x2={X(ca[0])} y1={T - 6} y2={H - B} stroke="rgba(255,255,255,.45)" strokeDasharray="4 5" />
      <circle cx={X(cb[0])} cy={Y(cb[1])} r="5" fill="#ffd166" stroke="#12103a" strokeWidth="2" />
      <circle cx={X(ca[0])} cy={Y(ca[1])} r="5.5" fill="#a99bff" stroke="#12103a" strokeWidth="2" />
      {chip(X(cb[0]), Y(cb[1]), cb[1].toFixed(3), "#ffd166", -18)}
      {chip(X(ca[0]), Y(ca[1]), ca[1].toFixed(3), "#a99bff", 22)}
    </svg>
  );
}

const fmtDay = (s: string) => new Date(s + "Z").toLocaleString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
const fmtStamp = (s: string) => new Date(s + "Z").toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export default function Replay({ data }: { data: AppData | null }) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const n = data?.replay.ebs.length ?? 0;

  useEffect(() => {
    if (!playing || !n) return;
    const id = window.setInterval(() => setI((x) => (x + 1) % n), 140);
    return () => window.clearInterval(id);
  }, [playing, n]);

  const stats = useMemo(() => {
    if (!data) return null;
    const e = data.replay.curve_ebs[Math.min(i, n - 1)], g = data.replay.curve_greedy[Math.min(i, n - 1)];
    return { e, g };
  }, [data, i, n]);

  return (
    <Section
      id="replay" num="04" eyebrow="Live replay · test split" tone="night"
      title={<>Watch 20 days of <span className="t-ac">terminal traffic</span> unfold.</>}
      lead="The same 19,508 events, played into two yards: the lowest-stack baseline and Yard Foresight. Colour is the truth the policy never sees: red stacks hold a box that will leave before one sitting on top of it — a reshuffle waiting to happen."
      wide
    >
      {!data ? <div className="rounded-2xl border t-ln bg-white/[.06] h-96 animate-pulse" /> : (
        <Reveal>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button onClick={() => setPlaying((p) => !p)} className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-night hover:bg-white/90" aria-label={playing ? "Pause" : "Play"}>
              {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
            </button>
            <div className="min-w-[220px] flex-1">
              <input type="range" min={0} max={n - 1} value={i} onChange={(e) => { setPlaying(false); setI(parseInt(e.target.value)); }} className="w-full" aria-label="Timeline" />
            </div>
            <div className="font-mono text-sm t-fg">{fmtStamp(data.replay.stamps[i])}</div>
            <div className="flex rounded-full border t-ln p-0.5 text-xs">
              {([["2d", Grid3x3, "Heat-map"], ["3d", Box, "3D yard"]] as const).map(([k, Ic, l]) => (
                <button key={k} onClick={() => setView(k)} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${view === k ? "bg-white text-night" : "t-mu"}`}><Ic className="h-3.5 w-3.5" />{l}</button>
              ))}
            </div>
          </div>

          {view === "2d" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Heat replay={data.replay} frame={data.replay.greedy[i]} label="Lowest-stack baseline" accent="#ffd166" />
              <Heat replay={data.replay} frame={data.replay.ebs[i]} label="Yard Foresight" accent="#a99bff" />
            </div>
          ) : (
            <div className="relative h-[600px] overflow-hidden rounded-3xl border" style={{ borderColor: "rgba(255,255,255,.22)", background: "radial-gradient(120% 90% at 50% 10%, #ffffff 0%, #ecebfa 55%, #d9d6f2 100%)" }}>
              <Suspense fallback={null}><YardScene blocks={data.replay.blocks} frames={data.replay.ebs} frame={i} mode="urgency" /></Suspense>
              <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-white/90 px-4 py-1.5 text-xs shadow-sm" style={{ color: "#12103a" }}>Yard Foresight · drag to orbit, scroll to zoom · coloured caps show each stack's status</div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs t-mu">
            <span className="font-mono uppercase tracking-widest t-mu">Stack status</span>
            {URGENCY_LABELS.map((l, k) => <span key={l} className="inline-flex items-center gap-2"><i className="h-2 w-5 rounded-sm" style={{ background: URGENCY_COLORS[k] }} />{l}</span>)}
            <span className="t-mu">· stronger colour = taller stack</span>
          </div>

          <div className="mt-5 rounded-3xl border t-ln bg-white/[.06] p-5 md:p-7">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="h-section text-lg">Running reshuffles per retrieval</h3>
                <p className="t-mu mt-1 max-w-2xl text-[14px] leading-snug">How to read it: each line is reshuffles so far divided by retrievals so far, so lower is better. The dashed line is the moment shown above. The gap between the two lines is the lifting Foresight saves.</p>
              </div>
              <div className="flex gap-4 text-sm"><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: "#a99bff" }} />Yard Foresight</span><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: "#ffd166" }} />Lowest-stack baseline</span></div>
            </div>
            <div className="mt-4"><Curves replay={data.replay} at={i} /></div>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              {[
                { k: "Foresight so far", v: stats ? fmt(stats.e[1]) : 0, s: `${fmt(data.replay.blocked_ebs[Math.min(i, n - 1)])} stacks with a reshuffle waiting`, c: "#a99bff" },
                { k: "Baseline so far", v: stats ? fmt(stats.g[1]) : 0, s: `${fmt(data.replay.blocked_greedy[Math.min(i, n - 1)])} stacks with a reshuffle waiting`, c: "#ffd166" },
                { k: "Lifts avoided so far", v: stats ? fmt(Math.max(0, stats.g[1] - stats.e[1])) : 0, s: stats && stats.g[1] > 0 ? `${Math.max(0, Math.round((1 - stats.e[1] / stats.g[1]) * 100))}% fewer than the baseline` : "", c: "#5eead4" },
              ].map((t) => (
                <div key={t.k} className="rounded-2xl border t-ln bg-white/[.05] p-4">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] t-mu">{t.k}</div>
                  <div className="num-xl mt-1 text-[54px] tabular-nums" style={{ color: t.c }}>{t.v}</div>
                  <div className="t-mu text-[13px]">{t.s}</div>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      )}
    </Section>
  );
}
