import { useEffect, useState } from "react";

export interface BlockDim { name: string; bays: number; rows: number; tiers: number }

export interface Replay {
  blocks: BlockDim[];
  every: number;
  stamps: string[];
  ebs: string[];
  greedy: string[];
  curve_ebs: [number, number, number][];
  curve_greedy: [number, number, number][];
  blocked_ebs: number[];
  blocked_greedy: number[];
  n_events: number;
}

export interface ExplainCandidate { stack: number; score: number; exp_reshuffles: number; height: number }
export interface ExplainSample {
  event: string; vessel: string; weight: string; port: string; type: string; top3: ExplainCandidate[];
}
export interface VesselRate { id: string; p_truck: number; p_roll: number | null; n: number }

export interface Insights {
  exit_split: Record<string, number>;
  truck_dwell_hist: [number, number][];
  hour_of_day: Record<string, number[]>;
  vessels: VesselRate[];
  dwell_quantiles: Record<string, number[]>;
  global_rates: { p_truck: number; p_roll: number };
  load_scatter: { vessel: string; etd: string; points: [number, string, string][] };
  n_train_pairs: number;
  explain: ExplainSample[];
  ablation: { name: string; value: number; note: string }[];
}

export interface RunSummary {
  total_events: number; placement_events: number; retrieval_events: number;
  total_reshuffles: number; reshuffles_per_retrieval: number; reshuffle_percentage: number;
  hard_constraint_violations: number; errors: number; elapsed_sec: number;
  score_reshuffles: number; score_violations: number; quantitative_score: number;
}
export type Summary = Record<string, RunSummary>;

export interface AppData { replay: Replay; insights: Insights; summary: Summary }

const base = import.meta.env.BASE_URL;

export function useAppData(): { data: AppData | null; error: string | null } {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all(["replay", "insights", "summary"].map((n) =>
      fetch(`${base}data/${n}.json`).then((r) => {
        if (!r.ok) throw new Error(`${n}.json: ${r.status}`);
        return r.json();
      })))
      .then(([replay, insights, summary]) => alive && setData({ replay, insights, summary }))
      .catch((e) => alive && setError(String(e)));
    return () => { alive = false; };
  }, []);
  return { data, error };
}

/** Decode one replay frame: per stack `{h, u}` (height, urgency bucket of the top box). */
export function decodeFrame(frame: string): { h: Uint8Array; u: Uint8Array } {
  const h = new Uint8Array(frame.length);
  const u = new Uint8Array(frame.length);
  for (let i = 0; i < frame.length; i++) {
    const c = frame.charCodeAt(i) - 48;
    h[i] = c >> 2;
    u[i] = c & 3;
  }
  return { h, u };
}

/** Per-stack bucket: number of blocking pairs (a lower box that leaves before one above it). */
export const URGENCY_COLORS = ["#3fa34d", "#f2a93b", "#e4572e", "#9c1c2c"] as const;
export const URGENCY_LABELS = ["no reshuffle waiting", "1 blocking pair", "2 pairs", "3+ pairs"] as const;

export const fmt = (n: number, d = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Map a flat stack index to block / bay / row (bay-major, like the simulator). */
export function locateStack(blocks: BlockDim[], s: number): { block: string; bay: number; row: number } {
  let off = 0;
  for (const b of blocks) {
    const n = b.bays * b.rows;
    if (s < off + n) {
      const k = s - off;
      return { block: b.name, bay: Math.floor(k / b.rows) + 1, row: (k % b.rows) + 1 };
    }
    off += n;
  }
  return { block: "?", bay: 0, row: 0 };
}
