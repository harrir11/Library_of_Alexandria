import { useState } from "react";
import "./LibraryOfAlexandria.css";
import { SCROLLS_BY_ID } from "./scrolls";
import { ROUNDS, type Round } from "./rounds";
import { MAX_SCROLLS } from "./prompt";

// Where the browser sends requests. In dev, vite.config.ts serves this;
// when deployed, api/argue.ts does.
const ARGUE_URL = "/api/argue";

type Screen = "title" | "round";

// The whole game lives inside this component so it can be dropped into
// the portfolio as-is. All class names start with "loa-" so they won't
// clash with the portfolio's styles.
export default function LibraryOfAlexandria() {
  const [screen, setScreen] = useState<Screen>("title");

  return (
    <div className="loa-library" role="region" aria-label="Library of Alexandria game">
      {screen === "title" ? (
        <TitleScreen onPlay={() => setScreen("round")} />
      ) : (
        <RoundScreen round={ROUNDS[0]} onExit={() => setScreen("title")} />
      )}
    </div>
  );
}

function TitleScreen({ onPlay }: { onPlay: () => void }) {
  return (
    <div className="loa-title-screen">
      <h2 className="loa-title">Library of Alexandria</h2>
      <button type="button" className="loa-button loa-play" onClick={onPlay}>
        Play game
      </button>
    </div>
  );
}

function RoundScreen({ round, onExit }: { round: Round; onExit: () => void }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const shelf = round.scrollIds.map((id) => SCROLLS_BY_ID[id]).filter(Boolean);
  const full = selectedIds.length >= MAX_SCROLLS;
  const canAsk = selectedIds.length > 0 && !loading;

  function toggleScroll(id: string) {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX_SCROLLS ? [...ids, id] : ids,
    );
  }

  async function handleAsk() {
    if (!canAsk) return;
    setLoading(true);
    setError("");
    setAnswer("");
    try {
      const res = await fetch(ARGUE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roundId: round.id, scrollIds: selectedIds }),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
      setAnswer(data.text || "The scholar had nothing to say.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="loa-round">
      <div className="loa-round-top">
        <button type="button" className="loa-button loa-back" onClick={onExit}>
          ← Back
        </button>
        <h2 className="loa-prompt">{round.question}</h2>
      </div>

      <p className="loa-hint">
        Choose the scrolls the scholar may read. It knows nothing else.
      </p>

      <ul className="loa-scrolls">
        {shelf.map((scroll) => {
          const picked = selectedIds.includes(scroll.id);
          return (
            <li key={scroll.id}>
              <button
                type="button"
                className={`loa-scroll${picked ? " loa-scroll--picked" : ""}`}
                aria-pressed={picked}
                disabled={!picked && full}
                onClick={() => toggleScroll(scroll.id)}
              >
                <span className="loa-scroll-title">{scroll.title}</span>
                {scroll.author && <span className="loa-scroll-author">{scroll.author}</span>}
                <span className="loa-scroll-mark">{picked ? "Selected" : "Select"}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <button type="button" className="loa-button loa-argue" disabled={!canAsk} onClick={handleAsk}>
        {loading ? "Consulting the scrolls…" : "Ask the scholar"}
      </button>

      <div className="loa-answer" aria-live="polite">
        {error && <p className="loa-error">{error}</p>}
        {answer && <p>{answer}</p>}
      </div>
    </div>
  );
}
