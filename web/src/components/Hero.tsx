import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";
import { AppData, fmt } from "../lib/data";
import { Counter } from "./Common";
import GlassCard from "./GlassCard";
import { photo } from "./Media";

export default function Hero({ data }: { data: AppData | null }) {
  const test = data?.summary["test/ebs"];
  const greedy = data?.summary["test/greedy"];
  const cut = test && greedy ? (1 - test.reshuffles_per_retrieval / greedy.reshuffles_per_retrieval) * 100 : 0;

  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], ["0%", "18%"]);
  const imgScale = useTransform(scrollYProgress, [0, 1], [1, 1.14]);
  const copyY = useTransform(scrollYProgress, [0, 0.6], [0, -90]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.5], [1, 0]);
  const cardsY = useTransform(scrollYProgress, [0, 0.7], [0, -60]);

  const kpis = [
    { k: "Reshuffles / retrieval", v: test ? <Counter to={test.reshuffles_per_retrieval} decimals={3} /> : "—", s: greedy ? `baseline ${greedy.reshuffles_per_retrieval.toFixed(3)}` : "" },
    { k: "Fewer moves than baseline", v: test ? <Counter to={cut} decimals={1} suffix="%" /> : "—", s: test && greedy ? `${fmt(greedy.total_reshuffles - test.total_reshuffles)} lifts avoided` : "" },
    { k: "Constraint violations", v: test ? <Counter to={test.hard_constraint_violations} /> : "—", s: test ? `${fmt(test.placement_events)} placements checked` : "" },
    { k: "Decision time", v: test ? <Counter to={(test.elapsed_sec / test.placement_events) * 1000} decimals={1} suffix=" ms" /> : "—", s: "per placement" },
  ];

  return (
    <header ref={ref} className="relative isolate">
      <div className="relative h-[100svh] min-h-[640px] overflow-hidden bg-[#9db9d3]">
        <motion.div style={{ y: imgY, scale: imgScale }} className="absolute inset-0 will-change-transform">
          <motion.img
            src={photo("hero.jpg")} alt="A container ship alongside gantry cranes in a working port"
            className="h-full w-full object-cover object-[60%_50%]"
            initial={{ scale: 1.12 }} animate={{ scale: 1 }} transition={{ duration: 14, ease: "easeOut" }}
            fetchPriority="high"
          />
        </motion.div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,rgba(8,12,38,.92)_0%,rgba(8,12,38,.6)_30%,rgba(8,12,38,.12)_58%,rgba(8,12,38,.28)_100%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(8,12,38,.72)_0%,rgba(8,12,38,.35)_38%,rgba(8,12,38,0)_62%)]" />

        <motion.div style={{ y: copyY, opacity: copyOpacity }} className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-end px-5 pb-44 md:pb-52">
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.8 }}
            className="mb-5 text-xs font-semibold uppercase tracking-[0.22em] text-white/85">
            DP World assessment · container yard placement
          </motion.p>
          <motion.h1 initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            className="h-display max-w-5xl text-[clamp(2rem,4.6vw,4.2rem)] text-white">
            Smarter yards.<br />Fewer moves.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65, duration: 0.9 }}
            className="mt-6 max-w-2xl text-lg font-light text-white/90 md:text-xl">
            Predictive stacking that knows when every container will leave, so the box you need is never buried.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85, duration: 0.9 }}
            className="mt-8 flex flex-wrap items-center gap-4">
            <a href="#replay" className="pill">Explore the live replay <ArrowRight className="h-5 w-5" /></a>
            <a href="#algorithm" className="inline-flex items-center gap-2 rounded-full border border-white/50 px-6 py-3.5 text-[15px] font-semibold text-white backdrop-blur hover:bg-white/10" style={{ fontFamily: "var(--font-head)", fontWeight: 500 }}>How it works</a>
          </motion.div>
        </motion.div>

        <motion.a href="#playground" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.3, duration: 0.8 }}
          className="glass absolute right-5 top-[42%] z-20 hidden items-center gap-3 py-2.5 pl-6 pr-2.5 text-[15px] font-medium md:flex" style={{ borderRadius: 999, fontFamily: "var(--font-head)" }}>
          Try the model
          <span className="grid h-9 w-9 place-items-center rounded-full bg-indigo"><Sparkles className="h-4 w-4" /></span>
        </motion.a>
      </div>

      {/* glass KPI strip straddling the hero's bottom edge */}
      <motion.div style={{ y: cardsY }} className="relative z-20 mx-auto -mt-32 max-w-7xl px-5 md:-mt-36">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
          {kpis.map((x, i) => (
            <motion.div key={x.k} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1 + i * 0.12, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}>
              <GlassCard float floatDelay={i * 0.7} className="px-5 py-6 md:px-7">
                <div className="h-section text-3xl text-white md:text-[2.6rem]">{x.v}</div>
                <div className="mt-2 text-sm font-semibold text-white">{x.k}</div>
                <div className="text-sm text-white/70">{x.s}</div>
              </GlassCard>
            </motion.div>
          ))}
        </div>
      </motion.div>
      <div className="h-16 bg-white md:h-24" />
    </header>
  );
}
