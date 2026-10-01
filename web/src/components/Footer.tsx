import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { CREDITS } from "./Media";

const COLS: [string, [string, string][]][] = [
  ["Solution", [["#problem", "The problem"], ["#data", "Terminal data"], ["#algorithm", "The algorithm"], ["#playground", "Playground"]]],
  ["Evidence", [["#replay", "Live replay"], ["#results", "Results"], ["#deliverables", "Deliverables"]]],
  ["Under the hood", [["#algorithm", "Retrieval-time model"], ["#algorithm", "Complexity"], ["#deliverables", "Honest limits"]]],
];

export default function Footer() {
  return (
    <footer className="bg-[#1a1450] text-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt="" width={44} height={44} className="h-11 w-11 rounded-[10px]" />
            <div className="h-section text-2xl">Yard<span className="text-[#b9a6ff]">Foresight</span></div>
          </div>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/70">
            Expected-blocking container placement: predict when every box leaves, stack so it never has to be moved.
          </p>
          <a href="#top" className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-2.5 text-sm font-semibold hover:bg-white/10">
            Back to top <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
        {COLS.map(([title, links]) => (
          <div key={title}>
            <div className="h-section text-base">{title}</div>
            <ul className="mt-4 space-y-3 text-[15px] text-white/70">
              {links.map(([href, l]) => <li key={l}><a href={href} className="hover:text-white">{l}</a></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-7xl px-5 pb-8 text-xs leading-relaxed text-white/55">
        <span className="font-semibold text-white/70">Photography</span> (Unsplash, free licence):{" "}
        {CREDITS.map((c, i) => (
          <span key={c.url}><a href={c.url} target="_blank" rel="noreferrer" className="underline decoration-white/30 hover:text-white">{c.by}</a>{i < CREDITS.length - 1 ? " · " : ""}</span>
        ))}
      </div>
      <div className="border-t border-white/15 px-5 py-6 text-center text-sm text-white/55">
        Independent candidate project for the DP World hiring assignment. Not an official DP World website; no DP World branding or imagery is used.
      </div>
    </footer>
  );
}

/** Curtain reveal: the footer is pinned behind the page and uncovered as the last section scrolls away. */
export function CurtainFooter() {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el); setH(el.offsetHeight);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <div aria-hidden style={{ height: h }} />
      <div ref={ref} className="fixed inset-x-0 bottom-0 z-0"><Footer /></div>
    </>
  );
}
