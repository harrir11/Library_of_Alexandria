import { useEffect, useState, type CSSProperties } from "react";
import "./LibraryOfAlexandria.css";
import { SCROLLS_BY_ID } from "./scrolls";
import { ROUNDS, type Round } from "./rounds";
import { MAX_SCROLLS } from "./prompt";

// Where the browser sends requests. In dev, vite.config.ts serves this;
// when deployed, api/argue.ts does.
const ARGUE_URL = "/api/argue";

// The time challenge: one fire burns during the dialog, then another
// appears every FIRE_INTERVAL seconds after Start. At TIME_LIMIT the game ends.
const FIRE_INTERVAL = 30; // seconds
const TIME_LIMIT = 6 * 60; // seconds

// The game is designed at this size. On a phone held upright it is drawn
// at this size, then turned 90° and shrunk to fit the screen.
const DESIGN_W = 960;
const DESIGN_H = 600;
const PHONE_MAX_WIDTH = 768; // portrait screens this narrow get rotated
const SCREEN_MARGIN = 32; // space left around the rotated game

type Screen = "title" | "round";
type Speaker = "scholar" | "intern";

// Opening conversation. Each press of Next shows the following line
// in the speaker's box (Intern bottom left, Scholar bottom right).
const OPENING_DIALOG: { speaker: Speaker; text: string }[] = [
  { speaker: "scholar", text: "Hello young man! Welcome to your first day at the Library of Alexandria!" },
  { speaker: "intern", text: "Erm… thanks so much. Have you noticed-" },
  { speaker: "scholar", text: "I know it’s only your first day, but I have papers to write!! I need you to fact check some scrolls for me-" },
  { speaker: "intern", text: "Um, sir-" },
  { speaker: "scholar", text: "Don’t interrupt me! Here are three scrolls to begin with. Check the scrolls and tell me if they’re good sources." },
  { speaker: "intern", text: "Sir, I think the library is on fire…" },
  { speaker: "scholar", text: "What? Why would I care?" },
  { speaker: "intern", text: "…OSHA?" },
  { speaker: "scholar", text: "Ugh, don’t waste my time. If you’re so scared about it, that’ll motivate you to work faster. Off to it!!" },
];
type Verdict = "real" | "fake";

// The whole game lives inside this component so it can be dropped into
// the portfolio as-is. All class names start with "loa-" so they won't
// clash with the portfolio's styles.
export default function LibraryOfAlexandria() {
  const [screen, setScreen] = useState<Screen>("title");
  // Bumped by Try again; remounting RoundScreen resets the round.
  const [attempt, setAttempt] = useState(0);
  const rotation = usePhoneRotation();

  const game = (
    <div
      className="loa-library"
      role="region"
      aria-label="Library of Alexandria game"
      style={rotation?.gameStyle}
    >
      {screen === "title" ? (
        <TitleScreen onPlay={() => setScreen("round")} />
      ) : (
        <RoundScreen
          key={attempt}
          round={ROUNDS[0]}
          skipDialog={attempt > 0}
          onTryAgain={() => setAttempt((a) => a + 1)}
        />
      )}
    </div>
  );

  // The stage takes up the rotated game's footprint in the page layout.
  return rotation ? (
    <div className="loa-stage" style={rotation.stageStyle}>
      {game}
    </div>
  ) : (
    game
  );
}

// On a phone held upright, returns styles that turn the game 90° and scale it
// to fill the screen; otherwise null (normal layout).
function usePhoneRotation(): { stageStyle: CSSProperties; gameStyle: CSSProperties } | null {
  const [size, setSize] = useState(() =>
    typeof window === "undefined" ? null : { w: window.innerWidth, h: window.innerHeight },
  );

  useEffect(() => {
    const update = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  if (!size || size.w >= size.h || size.w > PHONE_MAX_WIDTH) return null;

  // The game's long side runs down the screen, its short side across it.
  const scale = Math.min(
    (size.h - SCREEN_MARGIN) / DESIGN_W,
    (size.w - SCREEN_MARGIN) / DESIGN_H,
  );
  const across = DESIGN_H * scale;
  const down = DESIGN_W * scale;

  return {
    stageStyle: { width: across, height: down },
    gameStyle: {
      width: DESIGN_W,
      height: DESIGN_H,
      maxWidth: "none",
      position: "absolute",
      top: 0,
      left: 0,
      transformOrigin: "top left",
      transform: `translateX(${across}px) rotate(90deg) scale(${scale})`,
    },
  };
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

// Layout (from the sketch):
//  ┌───────────────────────────┬───────────────────────────┐
//  │ scroll list │  bubble     │ Essay:                    │
//  │             │ REAL  FAKE  │ ┌───────────────────────┐ │
//  │             │ ~~~~~~      │ │                       │ │
//  │                  [SUBMIT] │ └───────────────────────┘ │
//  ├───────────────────────────┼───────────────────────────┤
//  │ player                    │                  scholar │
//  └───────────────────────────┴───────────────────────────┘
//    flames (lives)                                   skull
function RoundScreen({
  round,
  skipDialog,
  onTryAgain,
}: {
  round: Round;
  skipDialog: boolean; // Try again starts right where the player pressed Start
  onTryAgain: () => void;
}) {
  const shelf = round.scrollIds.map((id) => SCROLLS_BY_ID[id]).filter(Boolean);

  const [openId, setOpenId] = useState<string | null>(null);
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const [essay, setEssay] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Index of the dialog line showing; past the end means the dialog is over.
  const [lineIndex, setLineIndex] = useState(skipDialog ? OPENING_DIALOG.length : 0);
  // When Start was pressed (ms), or null while the dialog is still going.
  const [startedAt, setStartedAt] = useState<number | null>(skipDialog ? Date.now() : null);
  const [now, setNow] = useState(Date.now());
  const [solved, setSolved] = useState(false);

  const elapsed = startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000);
  const gameOver = startedAt !== null && !solved && elapsed >= TIME_LIMIT;
  const fires = 1 + Math.floor(Math.min(elapsed, TIME_LIMIT - 1) / FIRE_INTERVAL);

  // Tick once a second while the clock is running.
  useEffect(() => {
    if (startedAt === null || solved || gameOver) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, solved, gameOver]);

  const line = OPENING_DIALOG[lineIndex];
  const isLastLine = lineIndex === OPENING_DIALOG.length - 1;
  function nextLine() {
    if (isLastLine) {
      setStartedAt(Date.now()); // Start pressed: the fire timer begins
      setNow(Date.now());
    }
    setLineIndex((i) => i + 1);
  }

  const openScroll = openId ? SCROLLS_BY_ID[openId] : null;
  const realIds = shelf.filter((s) => verdicts[s.id] === "real").map((s) => s.id);
  const canSubmit = realIds.length > 0 && realIds.length <= MAX_SCROLLS && !loading;

  function mark(verdict: Verdict) {
    if (!openId) return;
    setVerdicts((v) => {
      const next = { ...v };
      if (next[openId] === verdict) delete next[openId];
      else next[openId] = verdict;
      return next;
    });
  }

  // Sends the scrolls marked REAL to the scholar, who writes the essay.
  async function handleSubmit() {
    if (!canSubmit) return;
    // Solved when every scroll on the shelf is marked correctly.
    const key = new Set(round.realScrollIds);
    const allCorrect =
      key.size > 0 &&
      shelf.every((s) => verdicts[s.id] === (key.has(s.id) ? "real" : "fake"));
    if (allCorrect) setSolved(true);
    setLoading(true);
    setError("");
    setEssay("");
    try {
      const res = await fetch(ARGUE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roundId: round.id, scrollIds: realIds }),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
      setEssay(data.text || "The scholar had nothing to say.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="loa-round">
      {/* ---------- Top left: scrolls, speech bubble, submit ---------- */}
      <section className="loa-panel loa-panel--scrolls" aria-label="Scrolls">
        <ul className="loa-scroll-list">
          {shelf.map((scroll) => {
            const verdict = verdicts[scroll.id];
            return (
              <li key={scroll.id}>
                <button
                  type="button"
                  className={`loa-scroll-link${openId === scroll.id ? " loa-scroll-link--open" : ""}`}
                  aria-pressed={openId === scroll.id}
                  onClick={() => setOpenId(scroll.id)}
                >
                  {scroll.title}
                  {verdict && <span className="loa-scroll-verdict"> · {verdict}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="loa-bubble" aria-live="polite">
          <div className="loa-bubble-buttons">
            <button
              type="button"
              className={`loa-button${openId && verdicts[openId] === "real" ? " loa-button--on" : ""}`}
              disabled={!openId}
              onClick={() => mark("real")}
            >
              REAL
            </button>
            <button
              type="button"
              className={`loa-button${openId && verdicts[openId] === "fake" ? " loa-button--on" : ""}`}
              disabled={!openId}
              onClick={() => mark("fake")}
            >
              FAKE
            </button>
          </div>
          <div className="loa-bubble-text">
            {openScroll ? openScroll.text : "Pick a scroll to read it."}
          </div>
        </div>

        <button
          type="button"
          className="loa-button loa-submit"
          disabled={!canSubmit}
          onClick={handleSubmit}
        >
          {loading ? "…" : "SUBMIT"}
        </button>
      </section>

      {/* ---------- Top right: essay ---------- */}
      <section className="loa-panel loa-panel--essay" aria-label="Essay">
        <h3 className="loa-essay-label">Essay:</h3>
        <div className="loa-essay" aria-live="polite">
          {loading && <p className="loa-muted">The scholar is writing…</p>}
          {error && <p className="loa-error">{error}</p>}
          {essay && <p>{essay}</p>}
          {!loading && !error && !essay && (
            <p className="loa-muted">“{round.question}”</p>
          )}
        </div>
      </section>

      {/* ---------- Bottom: the two characters and their dialog ---------- */}
      <CharacterPanel
        side="intern"
        name="Intern (you)"
        line={line?.speaker === "intern" ? line.text : ""}
        isLastLine={isLastLine}
        onNext={nextLine}
      />
      <CharacterPanel
        side="scholar"
        name="Scholar"
        line={line?.speaker === "scholar" ? line.text : ""}
        isLastLine={isLastLine}
        onNext={nextLine}
      />

      {/* ---------- Below the frame: lives and skull ---------- */}
      <div className="loa-status">
        <div className="loa-fires" aria-label={`${fires} fires burning`}>
          {Array.from({ length: fires }, (_, i) => (
            <Flame key={i} />
          ))}
        </div>
        <Skull />
      </div>

      {gameOver && (
        <div className="loa-game-over" role="alertdialog" aria-label="End of Game">
          <h2 className="loa-title">End of Game</h2>
          <button type="button" className="loa-button loa-play" onClick={onTryAgain} autoFocus>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

function CharacterPanel({
  side,
  name,
  line,
  isLastLine,
  onNext,
}: {
  side: Speaker;
  name: string;
  line: string;
  isLastLine: boolean;
  onNext: () => void;
}) {
  return (
    <section className={`loa-panel loa-panel--${side}`} aria-label={name}>
      <div className="loa-character">
        <span className="loa-name">{name}</span>
        <Person className="loa-person" />
      </div>
      {line && (
        <div className="loa-dialog" aria-live="polite">
          <p className="loa-dialog-text">{line}</p>
          <button type="button" className="loa-button loa-next" onClick={onNext}>
            {isLastLine ? "Start" : "Next"}
          </button>
        </div>
      )}
    </section>
  );
}

// ---------- Placeholder art (swap for pixel art later) ----------

function Person({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 60 70" aria-hidden="true">
      <circle cx="30" cy="18" r="13" />
      <path d="M8 70 C10 46 18 36 30 36 C42 36 50 46 52 70" />
    </svg>
  );
}

function Flame() {
  return (
    <svg className="loa-flame" viewBox="0 0 30 40" aria-hidden="true">
      <path d="M15 2 C20 12 28 18 27 28 C26 35 21 39 15 39 C9 39 4 35 3 28 C2 18 10 12 15 2 Z" />
      <path d="M15 18 C18 24 20 28 19 32 C18 35 12 35 11 32 C10 28 13 24 15 18 Z" />
    </svg>
  );
}

function Skull() {
  return (
    <svg className="loa-skull" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 3 C30 3 37 10 37 19 C37 25 33 28 31 29 L31 36 L9 36 L9 29 C7 28 3 25 3 19 C3 10 10 3 20 3 Z" />
      <circle cx="13" cy="19" r="4" />
      <circle cx="27" cy="19" r="4" />
    </svg>
  );
}
