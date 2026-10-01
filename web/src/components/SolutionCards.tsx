import { ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { Section } from "./Common";
import GlassCard from "./GlassCard";
import { photo } from "./Media";

const CARDS = [
  { id: "problem", title: "The Problem", body: "Why a stacked container costs a crane move, and why the leave-order is never known on arrival.", img: "problem.jpg" },
  { id: "data", title: "Terminal Data", body: "Twenty days of events reveal a strict loading staircase, vessel personalities and a truck wildcard.", img: "data.jpg" },
  { id: "algorithm", title: "Expected-Blocking Model", body: "Every box becomes a cloud of possible exit times; every stack is scored by the reshuffles it will cause.", img: "algorithm.jpg" },
  { id: "replay", title: "Live Replay", body: "Scrub through 19,508 test events and watch two yards diverge, as a heat-map or in 3D.", img: "replay.jpg" },
  { id: "results", title: "Measured Results", body: "0.668 reshuffles per retrieval on test, zero violations, cross-checked by an independent simulator.", img: "results.jpg" },
  { id: "deliverables", title: "Deliverables & Limits", body: "Code, design doc, tests and results, with an honest account of what the numbers can and cannot claim.", img: "deliverables.jpg" },
];

export default function SolutionCards() {
  return (
    <Section id="overview" tone="canvas" wide eyebrow="Explore" title={<>What we built for the yard</>}
      lead="One placement engine, from raw event logs to a scored, verified, replayable result.">
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((c, i) => (
          <motion.div key={c.id}
            initial={{ opacity: 0, y: 70, clipPath: "inset(10% 8% 10% 8% round 26px)" }}
            whileInView={{ opacity: 1, y: 0, clipPath: "inset(0% 0% 0% 0% round 26px)" }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 1, delay: (i % 3) * 0.12, ease: [0.16, 1, 0.3, 1] }}>
            <a href={`#${c.id}`} className="group relative block h-[420px] overflow-hidden rounded-[26px] shadow-[0_22px_50px_-24px_rgba(20,20,70,.55)]">
              <motion.img src={photo(c.img)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-[900ms] ease-out group-hover:scale-110"
                initial={{ scale: 1.3 }} whileInView={{ scale: 1 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 1.6, delay: (i % 3) * 0.12, ease: [0.16, 1, 0.3, 1] }} />
              <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(8,12,38,.82)_0%,rgba(8,12,38,.2)_55%,rgba(8,12,38,0)_100%)]" />
              <div className="absolute inset-x-4 bottom-4">
                <GlassCard className="p-6" tilt={4}>
                  <h3 className="h-section text-[1.35rem] text-white">{c.title}</h3>
                  <p className="mt-2.5 text-[15px] leading-relaxed text-white/85">{c.body}</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-[15px] font-semibold text-white" style={{ fontFamily: "var(--font-head)", fontWeight: 500 }}>
                    Explore <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1.5" />
                  </span>
                </GlassCard>
              </div>
            </a>
          </motion.div>
        ))}
      </div>
    </Section>
  );
}
