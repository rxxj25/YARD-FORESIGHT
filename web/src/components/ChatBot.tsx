import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BookOpen, Cpu, FileText, Maximize2, Minimize2, Play, Trophy, X } from "lucide-react";

interface Msg { role: "user" | "assistant"; content: string; sources?: { title: string; file: string }[] }

const SUGGESTIONS = [
  { icon: Cpu, text: "How does the placement algorithm work?" },
  { icon: Trophy, text: "What score did we get, and why not higher?" },
  { icon: BookOpen, text: "Which research paper is it based on?" },
  { icon: Play, text: "How do I run the project?" },
];

/** Minimal, safe markdown: paragraphs, bullet/numbered lists, **bold**, `code`, [n] citations. */
function Md({ text }: { text: string }) {
  const inline = (s: string, k: string) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d+\])/g).map((p, i) => {
      if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k + i} className="font-semibold text-white">{p.slice(2, -2)}</strong>;
      if (/^`[^`]+`$/.test(p)) return <code key={k + i} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12.5px] text-[#d8ccff]">{p.slice(1, -1)}</code>;
      if (/^\[\d+\]$/.test(p)) return <sup key={k + i} className="ml-0.5 text-[10px] font-semibold text-[#b9a6ff]">{p}</sup>;
      return <span key={k + i}>{p}</span>;
    });
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div className="space-y-2.5">
      {blocks.map((b, bi) => {
        const lines = b.split("\n").filter(Boolean);
        if (lines.length && lines.every((l) => /^\s*([-*]|\d+\.)\s+/.test(l))) {
          const ordered = /^\s*\d+\./.test(lines[0]);
          const L = ordered ? "ol" : "ul";
          return (
            <L key={bi} className={`space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-[#b9a6ff]`}>
              {lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*([-*]|\d+\.)\s+/, ""), `${bi}-${li}-`)}</li>)}
            </L>
          );
        }
        if (/^#{1,4}\s/.test(b)) return <p key={bi} className="font-semibold text-white">{inline(b.replace(/^#{1,4}\s/, ""), `${bi}-`)}</p>;
        return <p key={bi}>{lines.map((l, li) => <span key={li}>{inline(l, `${bi}-${li}-`)}{li < lines.length - 1 && <br />}</span>)}</p>;
      })}
    </div>
  );
}

function Orb({ size = 46 }: { size?: number }) {
  return (
    <span className="orb relative block shrink-0 rounded-full" style={{ width: size, height: size }} aria-hidden>
      <span className="orb-swirl absolute inset-0 rounded-full" />
      <span className="absolute inset-[18%] rounded-full bg-white/10 blur-[2px]" />
    </span>
  );
}

export default function ChatBot() {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [msgs]);
  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 250);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (full) setFull(false); else setOpen(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, full]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
      });
      if (!r.body) throw new Error(await r.text());
      if (!r.ok) throw new Error(await r.text());
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let acc = "", sources: Msg["sources"];
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        if (!sources && acc.startsWith("@@SOURCES@@")) {
          const nl = acc.indexOf("\n");
          if (nl < 0) continue;
          try { sources = JSON.parse(acc.slice(11, nl)); } catch { sources = []; }
          acc = acc.slice(nl + 1);
        }
        const text = acc.replace(/【(\d+)[^】]*】/g, "[$1]");
        setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: text, sources }]);
      }
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : "Something went wrong.";
      setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: `Sorry, I couldn't answer that. ${msg}` }]);
    } finally {
      setBusy(false);
    }
  };

  const empty = msgs.length === 0;

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            key="pill" onClick={() => setOpen(true)}
            initial={{ opacity: 0, y: 20, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="lcd-glass fixed bottom-6 right-6 z-[60] flex items-center gap-4 rounded-full py-2 pl-7 pr-2 text-white"
            aria-label="Open the project assistant"
          >
            <span className="h-section text-[17px] tracking-tight">Ask our GPT</span>
            <Orb />
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <>
            {full && <motion.div key="veil" className="fixed inset-0 z-[60] bg-[#0b0926]/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setFull(false)} />}
            <motion.section
              key="panel" role="dialog" aria-label="Yard GPT assistant" layout
              initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 30, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
              className={`lcd-glass lcd-screen fixed z-[61] flex flex-col overflow-hidden text-white ${full
                ? "inset-3 rounded-[28px] md:inset-6"
                : "bottom-6 right-6 h-[min(680px,calc(100vh-48px))] w-[min(460px,calc(100vw-32px))] rounded-[28px]"}`}
            >
              <header className="relative flex items-center justify-between px-6 pb-2 pt-5">
                <div className="flex items-center gap-3">
                  <img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt="" className="h-8 w-8 rounded-[8px]" />
                  <div>
                    <p className="h-section text-[17px] leading-tight">Ask Yard GPT</p>
                    <p className="text-[11.5px] text-white/55">Answers from the project's own documents</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setFull((f) => !f)} aria-label={full ? "Shrink" : "Expand"} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20">
                    {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  </button>
                  <button onClick={() => { setOpen(false); setFull(false); }} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </header>

              <div ref={scroller} className="relative flex-1 overflow-y-auto px-6 pb-4">
                {empty ? (
                  <div className={`mx-auto flex h-full flex-col justify-center ${full ? "max-w-2xl" : ""}`}>
                    <h2 className="h-section mb-8 text-center text-[30px] leading-[1.1] md:text-[36px]">How can I help<br />you today?</h2>
                    <div className="grid grid-cols-2 gap-3">
                      {SUGGESTIONS.map(({ icon: I, text }) => (
                        <button key={text} onClick={() => send(text)} className="lcd-tile flex items-center gap-3 rounded-2xl p-4 text-left text-[14px] leading-snug text-white/90 transition hover:border-white/40 hover:bg-white/[.09]">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10"><I className="h-[18px] w-[18px]" /></span>
                          {text}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className={`mx-auto space-y-5 pt-3 ${full ? "max-w-3xl" : ""}`}>
                    {msgs.map((m, i) => m.role === "user" ? (
                      <div key={i} className="flex justify-end">
                        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-[#6d5cf0]/80 px-4 py-2.5 text-[14.5px] leading-relaxed shadow-[0_8px_24px_-12px_rgba(109,92,240,.9)]">{m.content}</p>
                      </div>
                    ) : (
                      <div key={i} className="flex gap-3">
                        <Orb size={28} />
                        <div className="min-w-0 flex-1 text-[14.5px] leading-relaxed text-white/85">
                          {m.content ? <Md text={m.content} /> : <span className="typing" aria-label="Thinking"><i /><i /><i /></span>}
                          {m.sources && m.sources.length > 0 && m.content && !busy && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {m.sources.slice(0, 4).map((s, k) => (
                                <span key={k} className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-white/60" title={s.file}>
                                  <FileText className="h-3 w-3" />[{k + 1}] {s.title.length > 34 ? s.title.slice(0, 32) + "…" : s.title}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={(e) => { e.preventDefault(); send(input); }} className={`relative px-5 pb-5 ${full ? "mx-auto w-full max-w-4xl" : ""}`}>
                <div className="lcd-tile flex items-center rounded-full py-2 pl-6 pr-2">
                  <input
                    ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={1500}
                    placeholder="Type your message..." aria-label="Message"
                    className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-white outline-none placeholder:text-white/45"
                  />
                  <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="grid h-11 w-11 place-items-center rounded-full bg-white/10 transition hover:bg-white/20 disabled:opacity-40">
                    <ArrowRight className="h-5 w-5" />
                  </button>
                </div>
                <p className="mt-2 text-center text-[10.5px] text-white/40">AI answers can be wrong. Check docs/design.md for the source.</p>
              </form>
            </motion.section>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
