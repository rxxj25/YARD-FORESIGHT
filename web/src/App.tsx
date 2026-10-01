import ChatBot from "./components/ChatBot";
import Nav from "./components/Nav";
import Hero from "./components/Hero";
import ProblemDemo from "./components/ProblemDemo";
import DataInsights from "./components/DataInsights";
import Algorithm from "./components/Algorithm";
import Replay from "./components/Replay";
import Results, { Deliverables } from "./components/Results";
import SolutionCards from "./components/SolutionCards";
import { CurtainFooter } from "./components/Footer";
import CtaBand from "./components/CtaBand";
import { ScrollProgress, SmoothScroll } from "./components/ScrollFx";
import { useAppData } from "./lib/data";

export default function App() {
  const { data, error } = useAppData();
  return (
    <div id="top" className="relative">
      <SmoothScroll />
      <ScrollProgress />
      <Nav />
      {/* Everything above the footer lives in one opaque, higher layer; the fixed footer is only
          uncovered by the spacer at the very end of the page (curtain reveal). */}
      <div className="relative z-10 bg-white">
        <Hero data={data} />
        {error && (
          <div className="mx-auto max-w-3xl px-5 py-6 text-sm text-red">
            Could not load replay data ({error}). Run <code className="font-mono">python -m tools.export_replay</code> from the project root.
          </div>
        )}
        <main>
          <SolutionCards />
          <ProblemDemo />
          <DataInsights ins={data?.insights ?? null} />
          <Algorithm data={data} />
          <Replay data={data} />
          <Results data={data} />
          <Deliverables />
        </main>
        <CtaBand />
      </div>
      <CurtainFooter />
      <ChatBot />
    </div>
  );
}
