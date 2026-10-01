import { ReactNode, useEffect, useRef, useState } from "react";
import { animate, motion, useInView, useScroll, useTransform } from "framer-motion";

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28, filter: "blur(8px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function Section({
  id, eyebrow, title, lead, children, tone = "white", num, wide,
}: {
  id: string; eyebrow: string; title: ReactNode; lead?: ReactNode; children: ReactNode;
  tone?: "white" | "paper" | "night" | "canvas"; num?: string; wide?: boolean;
}) {
  const t = tone === "canvas" ? "paper" : tone;
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const numY = useTransform(scrollYProgress, [0, 1], [26, -46]);      // numeral drifts slower than the page
  const numOpacity = useTransform(scrollYProgress, [0, 0.18, 0.6, 1], [0, 1, 1, 0.15]);
  return (
    <section ref={ref} id={id} className={`relative scroll-mt-20 px-5 py-20 md:py-28 tone-${t}`}>
      <div className={`mx-auto ${wide ? "max-w-7xl" : "max-w-6xl"}`}>
        <Reveal>
          <div className="relative grid gap-6 pt-6 md:grid-cols-[170px_1fr] md:gap-10">
            <motion.span aria-hidden className="bg-ln absolute left-0 right-0 top-0 h-px origin-left" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }} />
            <div className="flex items-baseline gap-3 md:block">
              {num && <motion.div style={{ y: numY, opacity: numOpacity }} className="num-xl t-ac text-[64px] md:text-[104px] will-change-transform">{num}</motion.div>}
              <p className="eyebrow md:mt-3" style={{ color: "var(--accent)" }}>{eyebrow}</p>
            </div>
            <div>
              <h2 className="h-section max-w-4xl text-[1.7rem] md:text-[2.6rem]">{title}</h2>
              {lead && <p className="t-mu mt-5 max-w-2xl text-lg leading-relaxed">{lead}</p>}
            </div>
          </div>
        </Reveal>
        <div className="mt-14">{children}</div>
      </div>
    </section>
  );
}

export function Counter({
  to, decimals = 0, prefix = "", suffix = "", duration = 1.6,
}: { to: number; decimals?: number; prefix?: string; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, to, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: setV });
    return () => c.stop();
  }, [inView, to, duration]);
  return (
    <span ref={ref} className="tabular-nums">
      {prefix}{v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}
    </span>
  );
}

export function Stat({ label, value, sub, accent = "#3b2fa0" }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) {
  return (
    <div className="card p-5 md:p-6">
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</div>
      <div className="h-section mt-2 text-4xl md:text-5xl" style={{ color: accent }}>{value}</div>
      {sub && <div className="mt-2 text-sm text-muted">{sub}</div>}
    </div>
  );
}
