import { Check } from "lucide-react";
import { AppData, fmt } from "../lib/data";
import { Reveal, Section } from "./Common";

const NAMES: [string, string, string][] = [
  ["random", "Random", "#9aa0b4"],
  ["greedy", "Lowest stack (baseline)", "#e4572e"],
  ["ebs", "Yard Foresight", "#3b2fa0"],
];

function Ring({ value, of, label }: { value: number; of: number; label: string }) {
  const r = 70, c = 2 * Math.PI * r, f = (value / of) * c;
  return (
    <svg viewBox="0 0 180 196" className="w-full max-w-[220px]" role="img" aria-label={`${value} of ${of} points`}>
      <circle cx="90" cy="90" r={r} fill="none" stroke="var(--ln)" strokeWidth="14" />
      <circle cx="90" cy="90" r={r} fill="none" stroke="#3b2fa0" strokeWidth="14" strokeLinecap="round"
        strokeDasharray={`${f} ${c}`} transform="rotate(-90 90 90)" />
      <text x="90" y="92" textAnchor="middle" className="serif" fontSize="50" fill="var(--fg)">{value.toFixed(1)}</text>
      <text x="90" y="118" textAnchor="middle" fontSize="12" fill="var(--mu)" fontFamily="Figtree" fontWeight="600" letterSpacing="1.5">OF {of} POINTS</text>
      <text x="90" y="186" textAnchor="middle" fontSize="10.5" fill="var(--mu)" fontFamily="Figtree">{label}</text>
    </svg>
  );
}

function BarRow({ label, value, color, max = 1, i = 0, strong = false }: { label: string; value: number; color: string; max?: number; i?: number; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[150px_1fr_54px] items-center gap-4 md:grid-cols-[190px_1fr_54px]">
      <span className={`text-[15px] leading-tight ${strong ? "font-semibold" : "t-mu"}`}>{label}</span>
      <div className="relative h-3.5 rounded-full" style={{ background: "var(--ln)" }}>
        <div className="a-gx absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color, animationDelay: `${i * 90}ms` }} />
      </div>
      <span className="text-right font-mono text-[15px] tabular-nums">{value.toFixed(3)}</span>
    </div>
  );
}

export default function Results({ data }: { data: AppData | null }) {
  const t = data?.summary["test/ebs"], g = data?.summary["test/greedy"];
  const floor = 0.18;
  return (
    <Section
      id="results" num="05" eyebrow="Results" tone="paper" wide
      title={<>Measured, not <span className="t-ac">promised.</span></>}
      lead="Every number comes from the provided simulator. The policy was tuned on train only. The test split was first run with a version that crashed on ghost slots; after that robustness fix the code was frozen, and every later re-run reproduces the same 6,443 reshuffles."
    >
      {!data || !t || !g ? <div className="h-80 animate-pulse rounded-2xl bg-black/5" /> : (
        <div className="space-y-16">
          <Reveal>
            <div className="grid items-end gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
              <div>
                <p className="eyebrow" style={{ color: "var(--accent)" }}>Test split · reshuffles per retrieval</p>
                <div className="num-xl mt-3 text-[110px] md:text-[190px]" style={{ color: "#3b2fa0" }}>{t.reshuffles_per_retrieval.toFixed(3)}</div>
                <p className="t-mu mt-3 max-w-md text-lg">
                  against <b className="t-fg">{g.reshuffles_per_retrieval.toFixed(3)}</b> for the lowest-stack baseline: <b className="t-fg">{fmt(g.total_reshuffles - t.total_reshuffles)}</b> fewer lifts across {fmt(t.retrieval_events)} retrievals.
                </p>
              </div>
              <Ring value={t.quantitative_score} of={40} label={`baseline ${g.quantitative_score.toFixed(1)} / 40`} />
              <div className="t-ln space-y-5 md:border-l md:pl-8">
                {[["0", "hard-constraint violations", "10 / 10 constraint points"], [fmt(t.placement_events), "placements validated", "every one accepted first time"], ["2", "independent recounts", "a from-scratch simulator matches exactly"]].map(([v, k, d]) => (
                  <div key={k}><div className="serif text-5xl leading-none">{v}</div><div className="mt-1 text-sm font-semibold">{k}</div><div className="t-mu text-[13px]">{d}</div></div>
                ))}
              </div>
            </div>
          </Reveal>

          <div className="grid gap-14 md:grid-cols-2">
            <Reveal>
              <div className="t-ln border-t pt-5">
                <h3 className="h-section text-lg">Reshuffles per retrieval, lower is better</h3>
                <div className="mt-7 space-y-10">
                  {(["test", "train"] as const).map((split) => (
                    <div key={split}>
                      <div className="t-mu mb-4 text-[11px] font-semibold uppercase tracking-[0.16em]">{split} split</div>
                      <div className="space-y-4">
                        {NAMES.map(([k, label, color], i) => (
                          <BarRow key={k} label={label} value={data.summary[`${split}/${k}`]?.reshuffles_per_retrieval ?? 0} color={color} i={i} strong={k === "ebs"} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.06}>
              <div className="t-ln border-t pt-5">
                <h3 className="h-section text-lg">How far could it go? Oracle experiments</h3>
                <p className="t-mu mb-9 mt-2 max-w-md text-[15px] leading-relaxed">Hand the same policy hidden information (train). The dashed line is the floor set by the randomly stacked starting yard, which no placement can change.</p>
                <div className="relative space-y-4">
                  {data.insights.ablation.map((a, i) => {
                    const oracle = a.note.startsWith("oracle");
                    const ours = a.name.includes("ours");
                    return <BarRow key={a.name} label={a.name.replace(" (ours)", "")} value={a.value} i={i} strong={ours}
                      color={ours ? "#3b2fa0" : oracle ? "#b9b5e6" : "#e4572e"} />;
                  })}
                  {/* floor marker: positioned inside the bar track column (grid: label | track | value) */}
                  <div className="pointer-events-none absolute inset-y-0 hidden md:block" style={{ left: 190 + 16, right: 54 + 16 }}>
                    <div className="absolute inset-y-[-10px] border-l-2 border-dashed" style={{ left: `${floor * 100}%`, borderColor: "#3fa34d" }} />
                    <span className="absolute -top-7 whitespace-nowrap text-[11px] font-bold uppercase tracking-wider" style={{ left: `${floor * 100}%`, color: "#3fa34d", transform: "translateX(-50%)" }}>floor ≈ 0.18</span>
                  </div>
                </div>
                <p className="t-mu mt-8 text-[15px] leading-relaxed">Even with exact exit times the policy stays near 0.38 on train, and 0.41 on test (a ceiling of about 26.8 of 40 points). The biggest recoverable gap is truck pick-up timing, which nothing in the data predicts beyond the vessel.</p>
              </div>
            </Reveal>
          </div>
        </div>
      )}
    </Section>
  );
}

const ITEMS = [
  ["solution/", "my_strategy.py · retrieval_model.py · fit.py + fitted params.json. Pure Python + NumPy, no external solver."],
  ["docs/design.md", "Algorithm & rationale, trade-offs and rejected alternatives, train-data analysis, per-decision complexity."],
  ["results/results.json", "Output of the provided runner on the test split, plus the greedy baseline for reference."],
  ["tests/test_solution.py", "13 new tests (35 total pass): model invariants, ghost slots, validity, head-to-head against greedy."],
  ["validate_submission.sh", "Structure check + quick run, passes."],
  ["web/ (this site)", "React + Three.js dashboard generated from the real replay data via tools/export_replay.py."],
];

export function Deliverables() {
  return (
    <Section id="deliverables" num="06" eyebrow="Deliverables & honest limits" tone="white"
      title={<>Everything the brief asks for, <span className="t-ac">and what it can't claim.</span></>}>
      <div className="grid gap-12 md:grid-cols-2">
        <Reveal>
          <ul className="t-ln divide-y border-y" style={{ borderColor: "var(--ln)" }}>
            {ITEMS.map(([k, v]) => (
              <li key={k} className="flex gap-4 py-5" style={{ borderColor: "var(--ln)" }}>
                <Check className="mt-1 h-4 w-4 shrink-0 text-green" />
                <div><div className="font-mono text-sm">{k}</div><div className="t-mu mt-1 text-[15px]">{v}</div></div>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.08}>
          <div className="rounded-3xl bg-paper p-7 md:p-9">
            <h3 className="h-section text-lg">Disclosures</h3>
            <ul className="t-mu mt-5 space-y-4 text-[15px] leading-relaxed">
              <li><b className="t-fg">The rubric's "advanced" band (0.10–0.20) is not reached.</b> Measured on train, the initial layout alone forces ≈ 0.18, so I treat that band as out of reach for any placement-only policy.</li>
              <li><b className="t-fg">Test-split runs.</b> The first run crashed on ghost slots (a robustness bug, not a tuning problem); after the fix the code was frozen. Later runs are verification re-runs and reproduce the result exactly. No parameter was chosen using test results.</li>
              <li><b className="t-fg">Random baseline is unseeded</b>, so its figure moves by ±0.01 between runs.</li>
              <li><b className="t-fg">EVALUATION.md</b> is referenced in the brief but missing from the folder; the rubric weights for design/tests/code are unknown.</li>
              <li><b className="t-fg">Photography:</b> real port photographs from Unsplash (free licence), credited in the footer. No DP World imagery or branding is used.</li>
            </ul>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
