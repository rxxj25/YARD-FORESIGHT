/**
 * "Ask Yard GPT" - a small retrieval-augmented chatbot served by the Vite dev/preview server.
 *
 * The browser never sees the API key: it POSTs { messages } to /api/chat, this middleware
 * retrieves the most relevant passages from the project's own documents (BM25 over chunks of
 * README, PROBLEM, design doc, FAQ and result files), and streams a grounded answer from Groq.
 *
 * Response protocol (text/plain, streamed):
 *   first line   @@SOURCES@@<json array of {title, file}>\n
 *   then         raw answer text as it is generated
 */
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

interface Chunk { id: number; title: string; file: string; text: string; tokens: string[] }
interface Msg { role: "user" | "assistant"; content: string }

const STOP = new Set(("a an the and or of to in on for is are was were be been it its this that with as by at from "
  + "what which who how why when where do does did can could should would i you we our your my me").split(" "));

const tokenize = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9.%/+-]+/g, " ").split(" ")
    .map((t) => t.replace(/^[.%/+-]+|[.%/+-]+$/g, "")).filter((t) => t.length > 1 && !STOP.has(t));

/** Split markdown into heading-scoped passages of at most ~900 characters. */
function chunkMarkdown(md: string, file: string): Omit<Chunk, "id" | "tokens">[] {
  const out: Omit<Chunk, "id" | "tokens">[] = [];
  let heading = path.basename(file);
  let buf: string[] = [];
  const flush = () => {
    const body = buf.join("\n").trim();
    buf = [];
    if (!body) return;
    let cur = "";
    for (const para of body.split(/\n\s*\n/)) {
      if (cur && cur.length + para.length > 900) { out.push({ title: heading, file, text: cur.trim() }); cur = ""; }
      cur += para + "\n\n";
    }
    if (cur.trim()) out.push({ title: heading, file, text: cur.trim() });
  };
  for (const line of md.split("\n")) {
    const h = /^(#{1,4})\s+(.*)/.exec(line);
    if (h) { flush(); heading = h[2].replace(/[*`]/g, ""); } else buf.push(line);
  }
  flush();
  return out;
}

/** Flatten a JSON result file into readable "key: value" lines. */
function jsonToText(obj: unknown, prefix = ""): string[] {
  if (obj === null || typeof obj !== "object") return [`${prefix}: ${String(obj)}`];
  if (Array.isArray(obj)) return obj.length > 12 ? [`${prefix}: list of ${obj.length} values`] : obj.flatMap((v, i) => jsonToText(v, `${prefix}[${i}]`));
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => jsonToText(v, prefix ? `${prefix}.${k}` : k));
}

function buildIndex(root: string) {
  const md: [string, string][] = [
    ["README.md", "README"], ["PROBLEM.md", "Problem statement"], ["docs/design.md", "Design document"],
    ["web/rag/faq.md", "Project FAQ"],
  ];
  const json: [string, string][] = [
    ["results/results.json", "Test results (submission)"], ["results/baseline_greedy.json", "Greedy baseline results"],
    ["results/literature_baselines.json", "Literature baseline results"],
  ];
  const raw: Omit<Chunk, "id" | "tokens">[] = [];
  for (const [rel] of md) {
    const p = path.join(root, rel);
    if (fs.existsSync(p)) raw.push(...chunkMarkdown(fs.readFileSync(p, "utf8"), rel));
  }
  for (const [rel, title] of json) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    const lines = jsonToText(JSON.parse(fs.readFileSync(p, "utf8"))).filter((l) => !l.includes("reshuffle_counts"));
    for (let i = 0; i < lines.length; i += 30) raw.push({ title, file: rel, text: lines.slice(i, i + 30).join("\n") });
  }
  const chunks: Chunk[] = raw.map((c, id) => ({ ...c, id, tokens: tokenize(`${c.title} ${c.title} ${c.text}`) }));
  const df = new Map<string, number>();
  for (const c of chunks) for (const t of new Set(c.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = chunks.reduce((a, c) => a + c.tokens.length, 0) / Math.max(1, chunks.length);
  const N = chunks.length;

  /** Okapi BM25 (k1 = 1.4, b = 0.75). */
  const search = (query: string, k = 5) => {
    const q = [...new Set(tokenize(query))];
    return chunks
      .map((c) => {
        let s = 0;
        for (const t of q) {
          const f = c.tokens.filter((x) => x === t).length;
          if (!f) continue;
          const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
          s += idf * (f * 2.4) / (f + 1.4 * (1 - 0.75 + 0.75 * c.tokens.length / avg));
        }
        return { c, s };
      })
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.c);
  };
  return { search, size: N };
}

const SYSTEM = `You are "Yard GPT", the assistant on the Yard Foresight website - an independent candidate project for the DP World container-yard placement hiring assignment (it is not an official DP World site).
Answer questions about the project: the problem, the data, the expected-blocking placement algorithm, the research paper it relates to, results, tests and how to run it.
Rules:
- Use ONLY the numbered context passages. If the answer is not there, say you don't have that information in the project documents.
- Quote numbers exactly as written in the context. Never invent scores, papers or claims.
- Be concise: short paragraphs or bullet points (no tables, no headings). Use **bold** for key numbers. Cite passages with plain square brackets like [1] or [2].
- A lower reshuffles-per-retrieval number is better.
- Politely decline unrelated requests and steer back to the project.`;

export default function ragPlugin(opts: { apiKey?: string; model?: string; root: string }): Plugin {
  const index = buildIndex(opts.root);
  const model = opts.model || "openai/gpt-oss-120b";

  const handler = async (req: any, res: any) => {
    if (req.method !== "POST") { res.statusCode = 405; return res.end("POST only"); }
    if (!opts.apiKey) { res.statusCode = 503; return res.end("Chat is not configured: add GROQ_API_KEY to web/.env.local and restart the dev server."); }
    let body = "";
    for await (const part of req) { body += part; if (body.length > 40_000) { res.statusCode = 413; return res.end("Too large"); } }
    let messages: Msg[] = [];
    try { messages = (JSON.parse(body).messages ?? []).slice(-8); } catch { res.statusCode = 400; return res.end("Bad JSON"); }
    messages = messages.filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const last = [...messages].reverse().find((m) => m.role === "user");
    if (!last) { res.statusCode = 400; return res.end("No question"); }

    const prevUser = messages.filter((m) => m.role === "user").slice(-2, -1).map((m) => m.content).join(" ");
    const hits = index.search(`${last.content} ${prevUser}`, 6);
    const context = hits.map((c, i) => `[${i + 1}] (${c.file} - ${c.title})\n${c.text}`).join("\n\n");

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.write(`@@SOURCES@@${JSON.stringify(hits.map((c) => ({ title: c.title, file: c.file })))}\n`);

    try {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, stream: true, temperature: 0.2, max_completion_tokens: 900,
          include_reasoning: false, reasoning_effort: "low",
          messages: [{ role: "system", content: `${SYSTEM}\n\nContext passages:\n${context || "(none found)"}` }, ...messages],
        }),
      });
      if (!r.ok || !r.body) { res.write(`\n\nSorry - the language model returned an error (${r.status}).`); return res.end(); }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let pending = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += dec.decode(value, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          const data = line.replace(/^data:\s*/, "").trim();
          if (!data || data === "[DONE]" || !line.startsWith("data:")) continue;
          try { const d = JSON.parse(data).choices?.[0]?.delta?.content; if (d) res.write(d); } catch { /* keep-alive or partial line */ }
        }
      }
    } catch {
      res.write("\n\nSorry - I couldn't reach the language model. Please try again.");
    }
    res.end();
  };

  return {
    name: "yard-rag-chat",
    configureServer(server) { server.middlewares.use("/api/chat", handler); },
    configurePreviewServer(server) { server.middlewares.use("/api/chat", handler); },
  };
}
