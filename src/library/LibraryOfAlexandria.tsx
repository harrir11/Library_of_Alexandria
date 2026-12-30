import { useEffect, useState, type CSSProperties } from "react";
import "./LibraryOfAlexandria.css";
import { SCROLLS_BY_ID, bulletsWithSources } from "./scrolls";
import { ROUNDS, type Round } from "./rounds";
import { DUBIOUS_TAG } from "./prompt";
import RagDemo from "./RagDemo";
import tragosImg from "./assets/bust.png";
import mathetesImg from "./assets/mathetes.png";
import mathetesTalkImg from "./assets/mathetes-talk.png"; // same, mouth open
import mathetesScaredImg from "./assets/mathetes-scared.png"; // wide eyes
import mathetesScaredTalkImg from "./assets/mathetes-scared-talk.png"; // wide eyes, mouth open
import tragosTalkImg from "./assets/bust-talk.png"; // same, mouth open

// Dialog types out one character at a time, this many ms apart.
const TYPE_SPEED = 30;
// Tragos's mouth opens or closes every this many typed characters.
const MOUTH_EVERY = 3;

// Reveals `text` one character at a time; starts over when `text` changes.
function useTypewriter(text: string) {
  const [state, setState] = useState({ text, count: 0 });
  const count = state.text === text ? state.count : 0;
  const done = count >= text.length;

  useEffect(() => {
    if (done) return;
    const id = setTimeout(() => setState({ text, count: count + 1 }), TYPE_SPEED);
    return () => clearTimeout(id);
  }, [text, count, done]);

  return {
    shown: text.slice(0, count),
    count,
    done,
    finish: () => setState({ text, count: text.length }),
  };
}

// Where SUBMIT sends the scrolls marked REAL so Claude can write the essay.
// In dev, vite.config.ts serves this; when deployed, api/argue.ts does.
const ARGUE_URL = "/api/argue";

// The time challenge: one fire burns during the dialog, then another
// appears every FIRE_INTERVAL seconds after Start. At TIME_LIMIT the game ends.
const FIRE_INTERVAL = 30; // seconds
const TIME_LIMIT = 6 * 60; // seconds
const MAX_FIRES = TIME_LIMIT / FIRE_INTERVAL; // 12: the last appears just before the end

// The game is designed at this size. On a phone held upright it is drawn
// at this size, then turned 90° and shrunk to fit the screen.
const DESIGN_W = 960;
const DESIGN_H = 600;
const PHONE_MAX_WIDTH = 768; // portrait screens this narrow get rotated
const SCREEN_MARGIN = 32; // space left around the rotated game

type Screen = "title" | "round" | "story" | "rag";
type Speaker = "scholar" | "intern";

// Opening conversation. Each press of Next shows the following line
// in the speaker's box (Intern bottom left, Scholar bottom right).
// The line marked startsFire is when the first fire appears.
// The line marked givesScrolls is when the scholar's starting scrolls
// land in the player's inventory.
// A line marked scared shows Mathetes with wide, panicked eyes.
const OPENING_DIALOG: {
  speaker: Speaker;
  text: string;
  givesScrolls?: boolean;
  startsFire?: boolean;
  scared?: boolean;
}[] = [
  { speaker: "scholar", text: "Hello young man! Welcome to your first day at the Library of Alexandria!" },
  { speaker: "intern", text: "Erm… thanks so much. Have you noticed-" },
  { speaker: "scholar", text: "I know it’s only your first day, but I have papers to write!! I need you to fact check some scrolls for me-", startsFire: true },
  { speaker: "intern", text: "Um, sir-" },
  { speaker: "scholar", text: "Don’t interrupt me! Here are three scrolls to begin with. Check the scrolls and tell me if they’re good sources.", givesScrolls: true },
  { speaker: "intern", text: "Sir, I think the library is on fire…" },
  { speaker: "scholar", text: "Ugh, don’t waste my time. If you’re so scared about it, that’ll motivate you to work faster. Off to it!!" },
];
type Verdict = "real" | "fake";

// The story shown by "Skip Timed Challenge", one page per press of Enter.
// A page with steps shows them as a numbered list under its text.
const STORY_PAGES: { text: string; steps?: string[] }[] = [
  { text: "Now fact checking every source manually while everything’s burning is pretty difficult…" },
  {
    text: "Now imagine if Mathetes had a magical laptop that fell out of the sky and he learned the power of RAG development!!",
  },
  {
    text: "Steps:",
    steps: ["Load", "Clean", "Chunk", "Embed", "Store", "Process", "Retrieve", "Rerank", "Augment", "Generate"],
  },
];

// What the scholar says after SUBMIT.
const SCHOLAR_CORRECT =
  "Nice work! I always knew I was genius. I suppose it is getting a little toasty. You can go!";
const SCHOLAR_WRONG =
  "Wait... I gave this to my friend and he said it was all wrong!! Do you want everyone to think I’m stupid, boy? Back to your scrolls!!!";

// Shows a scroll's text, turning each "source: scroll N" into a link that
// opens scroll N (only when that scroll is on this round's shelf).
// Each bullet (a paragraph between blank lines) that cites a scroll the
// player has marked is coloured: crossed out in red if that scroll is FAKE,
// green if it is REAL. If a bullet cites both kinds, FAKE wins.
const SOURCE_RE = /(source:\s*scroll\s+\d+)/i;
const SOURCE_PARTS_RE = /^source:\s*(scroll\s+(\d+))$/i;

function ScrollText({
  text,
  shelfIds,
  verdicts,
  onOpen,
}: {
  text: string;
  shelfIds: string[];
  verdicts: Record<string, Verdict>;
  onOpen: (id: string) => void;
}) {
  // Odd entries are the blank-line separators, kept so spacing is unchanged.
  const blocks = text.split(/(\n\s*\n)/);
  return (
    <>
      {blocks.map((block, b) => {
        if (b % 2 === 1) return block;
        const parts = block.split(SOURCE_RE);
        const cited = parts
          .map((part) => SOURCE_PARTS_RE.exec(part))
          .filter((m): m is RegExpExecArray => m !== null)
          .map((m) => verdicts[`scroll-${m[2]}`]);
        const state = cited.includes("fake") ? "fake" : cited.includes("real") ? "real" : null;
        return (
          <span key={b} className={state ? `loa-cites-${state}` : undefined}>
            {parts.map((part, i) => {
              const match = SOURCE_PARTS_RE.exec(part);
              const id = match ? `scroll-${match[2]}` : null;
              if (!match || !id || !shelfIds.includes(id)) return part;
              return (
                <span key={i}>
                  source:{" "}
                  <button type="button" className="loa-source-link" onClick={() => onOpen(id)}>
                    {match[1]}
                  </button>
                </span>
              );
            })}
          </span>
        );
      })}
    </>
  );
}

// Shows the essay, with the parts Claude tagged as dubious in red.
// Splitting into text pieces (never HTML) keeps the essay safe to show.
const DUBIOUS_RE = new RegExp(`<${DUBIOUS_TAG}>([\\s\\S]*?)(?:</${DUBIOUS_TAG}>|$)`, "g");

function EssayText({ text }: { text: string }) {
  // Drop any stray closing tag Claude leaves outside a pair.
  const STRAY = new RegExp(`</?${DUBIOUS_TAG}>`, "g");
  const pieces: { text: string; dubious: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(DUBIOUS_RE)) {
    if (m.index > last) pieces.push({ text: text.slice(last, m.index).replace(STRAY, ""), dubious: false });
    pieces.push({ text: m[1], dubious: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last).replace(STRAY, ""), dubious: false });
  return (
    <>
      {pieces.map((p, i) =>
        p.dubious ? (
          <span key={i} className="loa-dubious">
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

// The whole game lives inside this component so it can be dropped into
// the portfolio as-is. All class names start with "loa-" so they won't
// clash with the portfolio's styles.
export default function LibraryOfAlexandria() {
  const [screen, setScreen] = useState<Screen>("title");
  // Whether SUBMIT asks Claude to write the essay. Off by default: the essay
  // is then just the bullet points from the scrolls marked REAL and the
  // scrolls they cite. Kept across Try again.
  const [aiOn, setAiOn] = useState(false);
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
      {/* Every screen but the title has Back in its top left corner. Back
          to the title leaves the round; Play game starts it afresh. */}
      {screen !== "title" && (
        <div className="loa-topbar">
          <button type="button" className="loa-button loa-back" onClick={() => setScreen("title")}>
            ← Back
          </button>
        </div>
      )}
      {screen === "title" ? (
        <TitleScreen onPlay={() => setScreen("round")} onResearch={() => setScreen("rag")} />
      ) : screen === "story" ? (
        <StoryScreen onSeeHowItWorks={() => setScreen("rag")} />
      ) : screen === "rag" ? (
        <RagDemo />
      ) : (
        <RoundScreen
          key={attempt}
          round={ROUNDS[0]}
          skipDialog={attempt > 0}
          onTryAgain={() => setAttempt((a) => a + 1)}
          aiOn={aiOn}
          onToggleAi={() => setAiOn((on) => !on)}
          onSkipChallenge={() => setScreen("story")}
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

// "Research with RAG" skips the game and the story, straight to the search.
function TitleScreen({ onPlay, onResearch }: { onPlay: () => void; onResearch: () => void }) {
  return (
    <div className="loa-title-screen">
      <h2 className="loa-title">Library of Alexandria</h2>
      <div className="loa-title-buttons">
        <button type="button" className="loa-button loa-play" onClick={onPlay}>
          Part I: Play game
        </button>
        <button type="button" className="loa-button loa-play" onClick={onResearch}>
          Part II: Research with RAG
        </button>
      </div>
      <p className="loa-muted loa-title-note">
        Note: In the game, the player chooses sources to feed into the LLM. In the Research with RAG section, the
        player asks questions, and it retrieves portions of text as evidence. The game will eventually lead the user to the RAG portion.
      </p>
    </div>
  );
}

// The story after "Skip Timed Challenge": each page types out, and Enter
// (or a tap) shows the rest of it, then moves to the next page. The last
// page, the RAG steps, ends with "See how it works" (Enter presses it too).
function StoryScreen({ onSeeHowItWorks }: { onSeeHowItWorks: () => void }) {
  const [page, setPage] = useState(0);
  const { text, steps } = STORY_PAGES[page];
  const typing = useTypewriter(text);
  const isLast = page === STORY_PAGES.length - 1;
  const advance = !typing.done ? typing.finish : isLast ? onSeeHowItWorks : () => setPage((p) => p + 1);

  useEffect(() => {
    if (!advance) return;
    const run = advance;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat) return;
      e.preventDefault();
      run();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div
      className={`loa-story${!isLast || !typing.done ? " loa-dialog--advance" : ""}`}
      // On the last page only the button moves on, not a click anywhere.
      onClick={!isLast || !typing.done ? advance : undefined}
      aria-live="polite"
    >
      <p className="loa-sr-only">{text}</p>
      <p className="loa-story-text" aria-hidden="true">
        {typing.shown}
      </p>
      {steps && typing.done && (
        <ol className="loa-story-steps">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      {typing.done && !isLast && <p className="loa-next">Press Enter to continue</p>}
      {typing.done && isLast && (
        <button type="button" className="loa-button loa-play loa-story-cta" onClick={onSeeHowItWorks}>
          See how it works
        </button>
      )}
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
  aiOn,
  onToggleAi,
  onSkipChallenge,
}: {
  round: Round;
  skipDialog: boolean; // Try again starts right where the player pressed Start
  onTryAgain: () => void;
  aiOn: boolean; // whether SUBMIT asks Claude for the essay
  onToggleAi: () => void;
  onSkipChallenge: () => void; // leaves the round for the RAG story (also Next after winning)
}) {

  const [openId, setOpenId] = useState<string | null>(null);
  // Scrolls opened before the current one, most recent last (for BACK).
  const [history, setHistory] = useState<string[]>([]);
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  // The scholar's reply to the last SUBMIT, or null if none is showing.
  const [result, setResult] = useState<"correct" | "wrong" | null>(null);
  // The essay Claude writes from the scrolls marked REAL.
  const [essay, setEssay] = useState("");
  const [essayError, setEssayError] = useState("");
  const [loading, setLoading] = useState(false);
  // Index of the dialog line showing; past the end means the dialog is over.
  const [lineIndex, setLineIndex] = useState(skipDialog ? OPENING_DIALOG.length : 0);
  // Scrolls the player has found by following source links.
  const [found, setFound] = useState<Set<string>>(() => new Set());
  // When Start was pressed (ms), or null while the dialog is still going.
  const [startedAt, setStartedAt] = useState<number | null>(skipDialog ? Date.now() : null);
  const [now, setNow] = useState(Date.now());
  const [solved, setSolved] = useState(false);

  const elapsed = startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000);
  const gameOver = startedAt !== null && !solved && elapsed >= TIME_LIMIT;
  const clockRunning = startedAt !== null && !solved && !gameOver;
  // No fire until the dialog reaches the startsFire line; one more every
  // FIRE_INTERVAL seconds once the clock is running.
  const fireLit = lineIndex >= OPENING_DIALOG.findIndex((l) => l.startsFire);
  const fires = fireLit ? 1 + Math.floor(Math.min(elapsed, TIME_LIMIT - 1) / FIRE_INTERVAL) : 0;

  // Tick once a second while the clock is running.
  useEffect(() => {
    if (startedAt === null || solved || gameOver) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, solved, gameOver]);

  const line = OPENING_DIALOG[lineIndex];
  const isLastLine = lineIndex === OPENING_DIALOG.length - 1;

  // The inventory: the starting scrolls (once the scholar has handed them
  // over) plus every scroll found so far, in shelf order.
  const startGiven = lineIndex >= OPENING_DIALOG.findIndex((l) => l.givesScrolls);
  const shelf = round.scrollIds
    .filter((id) => (startGiven && round.startScrollIds.includes(id)) || found.has(id))
    .map((id) => SCROLLS_BY_ID[id])
    .filter(Boolean);
  function nextLine() {
    if (isLastLine) {
      setStartedAt(Date.now()); // Start pressed: the fire timer begins
      setNow(Date.now());
      // Clear any REAL/FAKE marks made during the dialog, so every bullet
      // starts the game in plain white.
      setVerdicts({});
      setResult(null);
    }
    setLineIndex((i) => i + 1);
  }

  // Shift during the opening dialog skips the rest of it and starts the
  // game, as if Enter had been pressed through every remaining line.
  function skipOpening() {
    setStartedAt(Date.now());
    setNow(Date.now());
    setVerdicts({});
    setResult(null);
    setLineIndex(OPENING_DIALOG.length);
  }

  const openScroll = openId ? SCROLLS_BY_ID[openId] : null;
  const widestTitle = round.scrollIds
    .map((id) => SCROLLS_BY_ID[id]?.title ?? "")
    .reduce((a, b) => (b.length > a.length ? b : a), "");
  const realIds = shelf.filter((s) => verdicts[s.id] === "real").map((s) => s.id);
  // SUBMIT works as soon as one scroll is marked REAL, even mid-dialog.
  const canSubmit = realIds.length > 0 && !solved && !gameOver && !loading;

  function openScrollById(id: string) {
    setFound((f) => (f.has(id) ? f : new Set(f).add(id)));
    if (id === openId) return;
    if (openId) setHistory((h) => [...h, openId]);
    setOpenId(id);
  }

  function goBack() {
    if (history.length === 0) return;
    setOpenId(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  }

  function mark(verdict: Verdict) {
    if (!openId) return;
    setVerdicts((v) => {
      const next = { ...v };
      if (next[openId] === verdict) delete next[openId];
      else next[openId] = verdict;
      return next;
    });
  }

  // Correct when the scrolls marked REAL are exactly the round's good
  // sources. FAKE marks don't count; they're only there to help the player.
  // Then Claude writes the essay from the scrolls marked REAL, so the player
  // sees what an essay built on those sources looks like.
  async function handleSubmit() {
    if (!canSubmit) return;
    // Submitting during the opening dialog skips the rest of it and starts
    // the clock, keeping the player's marks.
    if (startedAt === null) {
      setLineIndex(OPENING_DIALOG.length);
      setStartedAt(Date.now());
      setNow(Date.now());
    }
    const key = new Set(round.realScrollIds);
    const correct = realIds.length === key.size && realIds.every((id) => key.has(id));
    // AI off: the essay is the bullet points, and the verdict comes at once.
    if (!aiOn) {
      setEssayError("");
      setEssay(bulletsWithSources(realIds).map((b) => `- ${b}`).join("\n\n"));
      setResult(correct ? "correct" : "wrong");
      if (correct) setSolved(true);
      return;
    }
    // The scholar's verdict waits until the essay is done; until then the
    // scholar's box shows "Writing...".
    setResult(null);
    setLoading(true);
    setEssay("");
    setEssayError("");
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
      setEssayError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
      setResult(correct ? "correct" : "wrong");
      if (correct) setSolved(true);
    }
  }

  // The scholar's box shows the opening dialog first, then any SUBMIT reply.
  const scholarLine =
    line?.speaker === "scholar"
      ? line.text
      : loading
        ? "Writing..."
        : result === "correct"
        ? SCHOLAR_CORRECT
        : result === "wrong"
          ? SCHOLAR_WRONG
          : "";

  // Enter moves the conversation on: the next dialog line, Start on the
  // last one, or closing the scholar's "all wrong" reply. The hint under the
  // speaker's line says so. Returns null when there's nothing to move on.
  // Whatever is being said right now types out; Enter (or a tap) while it
  // types shows the whole line at once instead of moving on.
  const speech = line ? line.text : scholarLine;
  const typing = useTypewriter(speech);
  const isTyping = speech !== "" && !typing.done;
  // The speaker flaps his mouth while his line types (not for "Writing...").
  const talker: Speaker | null = !isTyping
    ? null
    : line
      ? line.speaker
      : loading
        ? null
        : "scholar";
  const mouthOpen = Math.floor(typing.count / MOUTH_EVERY) % 2 === 0;

  useEffect(() => {
    // Load the open-mouth frames before anyone speaks.
    new Image().src = tragosTalkImg;
    new Image().src = mathetesTalkImg;
    new Image().src = mathetesScaredImg;
    new Image().src = mathetesScaredTalkImg;
  }, []);

  const advance: { hint: string; run: () => void } | null = gameOver
    ? null
    : line
      ? {
          hint: isLastLine
            ? "Press Enter to start · Shift to skip"
            : "Press Enter to continue · Shift to skip",
          run: nextLine,
        }
      : result === "wrong"
        ? { hint: "Press Enter to continue", run: () => setResult(null) }
        : null;

  const onAdvance = isTyping ? typing.finish : advance?.run;
  const hint = isTyping ? null : advance?.hint ?? null;

  useEffect(() => {
    if (!onAdvance) return;
    const run = onAdvance;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Shift" && !e.repeat && line && !gameOver) {
        skipOpening();
        return;
      }
      if (e.key !== "Enter" || e.repeat) return;
      // Stop Enter from also pressing whatever button has focus.
      e.preventDefault();
      run();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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
                  onClick={() => openScrollById(scroll.id)}
                >
                  {scroll.title}
                  {verdict && <span className="loa-scroll-verdict"> · {verdict}</span>}
                </button>
              </li>
            );
          })}
          {/* Invisible widest entry (longest title, marked): keeps the list,
              and so the scroll beside it, the same width all game long. */}
          <li className="loa-scroll-sizer" aria-hidden="true">
            <span className="loa-scroll-link">
              {widestTitle}
              <span className="loa-scroll-verdict"> · fake</span>
            </span>
          </li>
        </ul>

        <div className="loa-bubble" aria-live="polite">
          <div className="loa-bubble-buttons">
            <button
              type="button"
              className="loa-button"
              disabled={history.length === 0}
              onClick={goBack}
              aria-label="Back to the previous scroll"
            >
              BACK
            </button>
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
            {openScroll ? (
              <ScrollText text={openScroll.text} shelfIds={round.scrollIds} verdicts={verdicts} onOpen={openScrollById} />
            ) : (
              "Pick a scroll to read it."
            )}
          </div>
        </div>

        <button
          type="button"
          className="loa-button loa-submit"
          disabled={!canSubmit}
          onClick={handleSubmit}
        >
          SUBMIT
        </button>
      </section>

      {/* ---------- Top right: essay ---------- */}
      <section className="loa-panel loa-panel--essay" aria-label="Essay">
        <div className="loa-essay-header">
          <h3 className="loa-essay-label">Essay:</h3>
          <button type="button" className="loa-button loa-ai-toggle loa-skip-challenge" onClick={onSkipChallenge}>
            Skip Timed Challenge
          </button>
          <button
            type="button"
            className={`loa-button loa-ai-toggle${aiOn ? " loa-button--on" : ""}`}
            role="switch"
            aria-checked={aiOn}
            onClick={onToggleAi}
          >
            AI: {aiOn ? "ON" : "OFF"}
          </button>
        </div>
        <div className="loa-essay" aria-live="polite">
          <p className="loa-muted">“{round.question}”</p>
          {loading && <p className="loa-muted">Tragos is writing…</p>}
          {essayError && <p className="loa-error">{essayError}</p>}
          {essay && (
            <p>
              <EssayText text={essay} />
            </p>
          )}
        </div>
      </section>

      {/* ---------- Bottom: the two characters and their dialog ---------- */}
      <CharacterPanel
        side="intern"
        name="Mathetes (you)"
        portrait={
          line?.scared
            ? talker === "intern" && mouthOpen
              ? mathetesScaredTalkImg
              : mathetesScaredImg
            : talker === "intern" && mouthOpen
              ? mathetesTalkImg
              : mathetesImg
        }
        line={line?.speaker === "intern" ? line.text : ""}
        shown={typing.shown}
        hint={line?.speaker === "intern" ? hint : null}
        onAdvance={onAdvance}
      />
      <CharacterPanel
        side="scholar"
        name="Tragos"
        portrait={talker === "scholar" && mouthOpen ? tragosTalkImg : tragosImg}
        line={scholarLine}
        shown={typing.shown}
        italic={!line && loading}
        hint={line?.speaker !== "intern" ? hint : null}
        onAdvance={onAdvance}
      />

      {/* ---------- Below the frame: lives and skull ---------- */}
      <div className="loa-status">
        <div className="loa-fires" aria-label={`${fires} fires burning`}>
          {/* One slot per fire the game can reach, spread evenly up to the
              skull; slots not yet burning stay empty. */}
          {Array.from({ length: MAX_FIRES }, (_, i) => (
            <span key={i} className="loa-fire-slot">
              {i < fires ? (
                <Flame />
              ) : (
                // The next fire flashes while its 30 seconds count down,
                // then turns solid (the branch above) when they're up.
                i === fires && clockRunning && <Flame next />
              )}
            </span>
          ))}
        </div>
        <Skull />
      </div>

      {/* Won: once Tragos has finished his line, a Next button leads to part II. */}
      {solved && result === "correct" && !isTyping && (
        <div className="loa-game-over" role="alertdialog" aria-label="You won">
          <h2 className="loa-title loa-win-title">Congratulations! Click next to go to part II</h2>
          <button type="button" className="loa-button loa-play" onClick={onSkipChallenge} autoFocus>
            Next
          </button>
        </div>
      )}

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
  portrait,
  line,
  shown,
  italic = false,
  hint,
  onAdvance,
}: {
  side: Speaker;
  name: string;
  portrait?: string; // image URL of the character's pixel art; none shows just the name
  line: string; // the whole line
  shown: string; // how much of it has typed out so far
  italic?: boolean; // e.g. the scholar's "Writing..." while the essay is made
  hint: string | null; // e.g. "Press Enter to continue"; null shows none
  onAdvance?: () => void; // tapping the line does the same as Enter (phones)
}) {
  return (
    <section className={`loa-panel loa-panel--${side}`} aria-label={name}>
      <div className="loa-character">
        <span className="loa-name">{name}</span>
        {portrait && <img className={`loa-person loa-person--${side}`} src={portrait} alt="" />}
      </div>
      {line && (
        <div
          className={`loa-dialog${onAdvance ? " loa-dialog--advance" : ""}`}
          onClick={onAdvance}
        >
          <div className="loa-dialog-text">
            {/* Screen readers get the whole line once; the typing is visual. */}
            <p className="loa-sr-only" aria-live="polite">
              {line}
            </p>
            <p className={italic ? "loa-dialog-text--italic" : undefined} aria-hidden="true">
              {shown}
            </p>
          </div>
          {hint && <p className="loa-next">{hint}</p>}
        </div>
      )}
    </section>
  );
}

// ---------- Pixel art ----------

// Placeholder fire and skull (swap for pixel art later).
function Flame({ next = false }: { next?: boolean }) {
  return (
    <svg className={`loa-flame${next ? " loa-flame--next" : ""}`} viewBox="0 0 30 40" aria-hidden="true">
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
