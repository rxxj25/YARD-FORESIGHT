import { useEffect, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { ArrowRight, ChevronRight, Menu, X } from "lucide-react";
import { photo } from "./Media";

const MENU: { id: string; label: string; sub: [string, string][] }[] = [
  { id: "problem", label: "The problem", sub: [["problem", "Why reshuffles happen"], ["problem", "Try the stack demo"]] },
  { id: "data", label: "What the data says", sub: [["data", "Two ways out"], ["data", "Loading is a staircase"], ["data", "Vessel personalities"]] },
  { id: "algorithm", label: "The algorithm", sub: [["algorithm", "Expected-blocking stacking"], ["playground", "Probability playground"], ["algorithm", "Real decisions"]] },
  { id: "replay", label: "Live replay", sub: [["replay", "Baseline vs Foresight"], ["replay", "3D terminal view"]] },
  { id: "results", label: "Results", sub: [["results", "Test-split scores"], ["results", "Where the floor is"]] },
  { id: "deliverables", label: "Deliverables", sub: [["deliverables", "Checklist"], ["deliverables", "Honest limits"]] },
];

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [hover, setHover] = useState(0);
  const [hidden, setHidden] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setHidden(y > 240 && y > prev + 2 && !open);          // down: tuck away; up: come back
    if (y < prev - 2) setHidden(false);
  });

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 60);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const solid = scrolled || open || mobile;
  const go = () => { setOpen(false); setMobile(false); };

  return (
    <motion.header
      animate={{ y: hidden ? -90 : 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${solid ? "bg-white text-ink shadow-[0_1px_0_#e2e4ee]" : "bg-black/25 text-white backdrop-blur-md"}`}
      onMouseLeave={() => setOpen(false)}
    >
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-5">
        <a href="#top" className="flex items-center gap-3" onClick={go}>
          <img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt="" width={38} height={38} className="h-[38px] w-[38px] rounded-[9px] shadow-[0_6px_18px_-6px_rgba(91,60,220,.7)]" />
          <span className="h-section text-[19px] tracking-tight">Yard<span className={solid ? "text-indigo" : "text-white"}>Foresight</span></span>
        </a>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          <button
            onMouseEnter={() => setOpen(true)} onClick={() => setOpen((o) => !o)}
            className={`rounded-full px-4 py-2 text-[15px] font-medium transition ${open ? "bg-indigo-soft text-indigo" : ""}`}
            aria-expanded={open}
          >Solution</button>
          <a href="#replay" className="rounded-full px-4 py-2 text-[15px] font-medium" onMouseEnter={() => setOpen(false)}>Live replay</a>
          <a href="#results" className="rounded-full px-4 py-2 text-[15px] font-medium" onMouseEnter={() => setOpen(false)}>Results</a>
          <a href="#deliverables" className="rounded-full px-4 py-2 text-[15px] font-medium" onMouseEnter={() => setOpen(false)}>Deliverables</a>
        </nav>

        <div className="flex items-center gap-3">
          <a href="#playground" className={`hidden rounded-full px-5 py-2 text-sm font-semibold transition sm:inline-block ${solid ? "bg-indigo text-white hover:bg-indigo-deep" : "bg-white text-indigo hover:bg-indigo-soft"}`}>Try the model</a>
          <button className="md:hidden" onClick={() => setMobile((m) => !m)} aria-label="Menu">{mobile ? <X /> : <Menu />}</button>
        </div>
      </div>

      {/* mega menu - list, sub-links, promo card */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}
            className="absolute inset-x-0 top-[68px] hidden border-t border-line bg-white text-ink shadow-2xl md:block"
          >
            <div className="mx-auto grid max-w-7xl grid-cols-[300px_300px_1fr_360px] gap-8 px-5 py-9">
              <ul className="space-y-1">
                {MENU.map((m, i) => (
                  <li key={m.id}>
                    <a
                      href={`#${m.id}`} onClick={go} onMouseEnter={() => setHover(i)}
                      className={`flex items-center justify-between rounded-xl px-4 py-3 text-[15px] font-medium transition ${hover === i ? "bg-indigo-soft text-indigo" : "text-ink hover:bg-canvas"}`}
                    >{m.label}<ChevronRight className="h-4 w-4" /></a>
                  </li>
                ))}
              </ul>
              <ul className="space-y-1 border-l border-line pl-8">
                {MENU[hover].sub.map(([id, label]) => (
                  <li key={label}>
                    <a href={`#${id}`} onClick={go} className="flex items-center justify-between rounded-lg px-3 py-3 text-[15px] text-ink hover:text-indigo">
                      {label}<ArrowRight className="h-4 w-4 opacity-60" />
                    </a>
                  </li>
                ))}
              </ul>
              <div />
              <a href="#replay" onClick={go} className="group overflow-hidden rounded-2xl border border-line bg-canvas">
                <img src={photo("replay.jpg")} alt="" className="h-44 w-full object-cover" />
                <div className="p-5">
                  <div className="h-section text-lg">Watch 20 days of terminal traffic</div>
                  <span className="link-arrow mt-4">Explore <ArrowRight className="h-4 w-4" /></span>
                </div>
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {mobile && (
        <div className="border-t border-line bg-white px-5 pb-6 text-ink md:hidden">
          {MENU.map((m) => (
            <a key={m.id} href={`#${m.id}`} onClick={go} className="flex items-center justify-between border-b border-line py-4 text-[16px] font-medium">{m.label}<ChevronRight className="h-4 w-4" /></a>
          ))}
        </div>
      )}
    </motion.header>
  );
}
