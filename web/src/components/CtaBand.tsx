import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, FileText, FlaskConical, ShieldCheck } from "lucide-react";
import { Reveal } from "./Common";
import GlassCard from "./GlassCard";
import { photo } from "./Media";

const ITEMS = [
  { i: FileText, t: "Design document", d: "docs/design.md · algorithm, trade-offs, data analysis, complexity" },
  { i: FlaskConical, t: "41 passing tests", d: "model invariants, ghost slots, validity, head-to-head vs greedy" },
  { i: ShieldCheck, t: "Independently verified", d: "a from-scratch simulator reproduces every reshuffle count" },
];

/** Full-bleed dusk render with glass panels - the closing call to action. */
export default function CtaBand() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], ["-12%", "12%"]);
  return (
    <section ref={ref} className="relative isolate overflow-hidden">
      <motion.img style={{ y, scale: 1.25 }} src={photo("band2.jpg")} alt="" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover" />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(10,10,40,.85)_0%,rgba(10,10,40,.45)_55%,rgba(10,10,40,.15)_100%)]" />
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-24 md:grid-cols-[1.1fr_1fr] md:py-32">
        <Reveal>
          <h2 className="h-display text-[clamp(1.8rem,4.2vw,3.6rem)] text-white">See the reasoning,<br />not just the score.</h2>
          <p className="mt-6 max-w-lg text-lg font-light text-white/85">Every claim on this page traces back to code you can run and a number you can reproduce.</p>
          <a href="#results" className="pill mt-9">Review the results <ArrowRight className="h-5 w-5" /></a>
        </Reveal>
        <div className="grid gap-4">
          {ITEMS.map((x, i) => (
            <Reveal key={x.t} delay={i * 0.1}>
              <GlassCard className="flex items-start gap-4 p-5" tilt={4}>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/20"><x.i className="h-5 w-5 text-white" /></span>
                <div><div className="h-section text-lg text-white">{x.t}</div><div className="mt-1 text-[15px] text-white/80">{x.d}</div></div>
              </GlassCard>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
