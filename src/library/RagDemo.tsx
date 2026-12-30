import { useState } from "react";
import { SOURCE_PDFS } from "./rag/pdfs";

// Where the question goes. In dev, vite.config.ts serves this; when
// deployed, api/search.ts does.
const SEARCH_URL = "/api/search";

const SAMPLE_QUESTION = "What are the perspectives of Plato, Aristotle, and Diogenes?";

// One passage the search found (see SearchHit in server/search.ts).
type Hit = {
  id: string;
  sourceId: string;
  title: string;
  author: string;
  book: string | null;
  section: string | null;
  pageStart: number;
  pageEnd: number;
  text: string;
  score: number; // cosine similarity
  similarityRank: number; // its place among the search's candidates by similarity
  rerankScore: number | null; // the reranker's relevance score
  subQuery: number; // which of the processed searches found it
};

// How the Rerank step went (see RerankInfo in server/search.ts).
type RerankInfo = { used: boolean; model: string; candidates: number; note: string };

// The Augment and Generate steps (see server/generate.ts).
type Generated = {
  augment: {
    model: string;
    system: string;
    passages: { n: number; id: string; title: string; text: string }[];
    question: string;
  };
  answer: { text: string; citations: { n: number; id: string; citedText: string }[] }[];
};

// One search to run (see SubQuery in server/process-query.ts).
type Search = { query: string; people: string[] };

// What the Process step made of the question (see ProcessedQuery in
// server/process-query.ts).
type Processed = {
  rewritten: string;
  subQueries: Search[];
  note: string;
  usedClaude: boolean;
};

// The same limits as the server's (search.ts and process-query.ts).
const MAX_SEARCHES = 4;
const MAX_LENGTH = 500;

// "See how it works": the source PDFs on the left to read, and on the right
// a question that goes through the pipeline one step at a time:
//   Query:    the reader types or edits the question and submits it.
//   Process:  Claude turns it into searches, which the reader can edit,
//             remove or add to.
//   Retrieve: each search finds its closest passages.
//   Rerank:   a reranker reads each search beside those passages and keeps
//             the ones that answer it best. A toggle shows the pick by
//             similarity alone, to compare.
//   Augment:  the passages on show go into Claude's prompt with the question.
//   Generate: Claude answers from them, citing them.
// Clicking a passage or a citation opens its PDF at that page.
export default function RagDemo() {
  const [pdfId, setPdfId] = useState(SOURCE_PDFS[0].id);
  const [page, setPage] = useState(1);
  const [question, setQuestion] = useState(SAMPLE_QUESTION);
  // The question as it was submitted: what the Process step worked on.
  const [submitted, setSubmitted] = useState("");
  const [processed, setProcessed] = useState<Processed | null>(null);
  const [people, setPeople] = useState<string[]>([]); // everyone a search can be about
  const [searches, setSearches] = useState<Search[]>([]); // the reader's copy, to edit
  // What the last Retrieve ran, and what it found.
  const [searched, setSearched] = useState<Search[]>([]);
  const [results, setResults] = useState<Hit[] | null>(null); // after reranking
  const [retrieved, setRetrieved] = useState<Hit[]>([]); // by similarity alone
  const [rerank, setRerank] = useState<RerankInfo | null>(null);
  const [showReranked, setShowReranked] = useState(true);
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [answeredFrom, setAnsweredFrom] = useState<Hit[]>([]); // the passages it was given
  const [answeredReranked, setAnsweredReranked] = useState(true); // which pick they were
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "process" | "retrieve" | "generate">("");

  const pdf = SOURCE_PDFS.find((p) => p.id === pdfId) ?? SOURCE_PDFS[0];
  const searchesReady =
    searches.length > 0 && searches.every((s) => s.query.trim() && s.query.length <= MAX_LENGTH);
  // The searches were changed since the passages below were found.
  const searchesChanged = results !== null && JSON.stringify(searches) !== JSON.stringify(searched);

  function openPdf(id: string, atPage = 1) {
    setPdfId(id);
    setPage(atPage);
  }

  // One step on the server. Throws the server's error message.
  async function post<T>(body: object): Promise<T> {
    const res = await fetch(SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    return data;
  }

  // Query → Process: from the Ask button, or Enter in the question box.
  async function handleAsk(e: { preventDefault: () => void }) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setBusy("process");
    setError("");
    setSubmitted(q);
    setProcessed(null);
    setSearches([]);
    setSearched([]);
    setResults(null);
    setRetrieved([]);
    setRerank(null);
    setGenerated(null);
    try {
      const data = await post<{ process: Processed; people: string[] }>({ step: "process", question: q });
      setProcessed(data.process);
      setPeople(data.people ?? []);
      setSearches(data.process.subQueries);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  // Retrieve: from the Find passages button, or Enter in a search.
  async function handleRetrieve(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!searchesReady || busy) return;
    setBusy("retrieve");
    setError("");
    setGenerated(null);
    try {
      const data = await post<{ searches: Search[]; retrieved: Hit[]; results: Hit[]; rerank: RerankInfo }>({
        step: "retrieve",
        question: submitted,
        subQueries: searches,
      });
      setSearched(data.searches);
      setSearches(data.searches);
      setResults(data.results);
      setRetrieved(data.retrieved);
      setRerank(data.rerank);
      setShowReranked(data.rerank.used);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  // Augment → Generate: an answer from the passages on show.
  async function handleGenerate() {
    const shown = showReranked ? results : retrieved;
    if (!shown || shown.length === 0 || busy) return;
    setBusy("generate");
    setError("");
    setGenerated(null);
    try {
      const data = await post<Generated>({ step: "generate", question: submitted, passageIds: shown.map((h) => h.id) });
      setGenerated(data);
      setAnsweredFrom(shown);
      setAnsweredReranked(showReranked && !!rerank?.used);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  // Opens the PDF page of a passage the answer cites.
  function openCited(id: string) {
    const hit = answeredFrom.find((h) => h.id === id);
    if (hit) openPdf(hit.sourceId, hit.pageStart);
  }

  // Editing a search re-tags it with the people its words now name.
  function editSearch(i: number, query: string) {
    setSearches((all) => all.map((s, j) => (j === i ? { query, people: peopleNamed(query, people) } : s)));
  }

  return (
    <div className="loa-rag">
      {/* ---------- Left: the source PDFs ---------- */}
      <section className="loa-rag-sources" aria-label="Source texts">
        <div className="loa-rag-tabs" role="tablist">
          {SOURCE_PDFS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === pdf.id}
              className={`loa-rag-tab${p.id === pdf.id ? " loa-rag-tab--on" : ""}`}
              onClick={() => openPdf(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {/* A new key reloads the viewer, so it jumps to the page even when
            the same PDF is already open. */}
        <iframe
          key={`${pdf.url}#${page}`}
          className="loa-rag-pdf"
          src={`${pdf.url}#page=${page}`}
          title={pdf.label}
        />
      </section>

      {/* ---------- Right: question → searches → passages ---------- */}
      <section className="loa-rag-search" aria-label="Search the library">
        <h2 className="loa-rag-heading">Ask the library</h2>
        <form className="loa-rag-form" onSubmit={handleAsk}>
          <textarea
            className="loa-rag-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              // Enter asks; Shift+Enter starts a new line.
              if (e.key === "Enter" && !e.shiftKey) handleAsk(e);
            }}
            rows={2}
            maxLength={MAX_LENGTH}
            aria-label="Question"
          />
          <button type="submit" className="loa-button" disabled={!!busy || !question.trim()}>
            {busy === "process" ? "Processing…" : "Ask"}
          </button>
        </form>
        <p className="loa-muted loa-rag-hint">
          Claude breaks your question into searches. Edit them if you like, then each finds the passages closest in
          meaning to it across all four books, a reranker keeps the ones that answer it best, and Claude writes an answer from them.
        </p>

        <div className="loa-rag-results" aria-live="polite">
          {error && <p className="loa-error">{error}</p>}

          {/* ---------- Process: the searches, to edit ---------- */}
          {processed && (
            <form className="loa-rag-step" onSubmit={handleRetrieve}>
              <h3 className="loa-rag-group-heading">Process</h3>
              {processed.usedClaude && processed.rewritten !== submitted && (
                <p className="loa-rag-process">Understood as: “{processed.rewritten}”</p>
              )}
              {processed.note && <p className="loa-rag-process loa-rag-note">{processed.note}</p>}

              {searches.map((s, i) => (
                <div key={i} className="loa-rag-edit">
                  <label className="loa-rag-edit-label" htmlFor={`loa-search-${i}`}>
                    Search {i + 1}
                    {s.people.length > 0 && <span className="loa-rag-edit-people"> · about {s.people.join(", ")}</span>}
                  </label>
                  <div className="loa-rag-edit-row">
                    <input
                      id={`loa-search-${i}`}
                      className="loa-rag-question loa-rag-edit-input"
                      value={s.query}
                      onChange={(e) => editSearch(i, e.target.value)}
                      maxLength={MAX_LENGTH}
                    />
                    <button
                      type="button"
                      className="loa-button loa-rag-edit-remove"
                      onClick={() => setSearches((all) => all.filter((_, j) => j !== i))}
                      disabled={searches.length === 1 || !!busy}
                      aria-label={`Remove search ${i + 1}`}
                      title="Remove this search"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}

              <div className="loa-rag-edit-actions">
                <button
                  type="button"
                  className="loa-button"
                  onClick={() => setSearches((all) => [...all, { query: "", people: [] }])}
                  disabled={searches.length >= MAX_SEARCHES || !!busy}
                >
                  + Add a search
                </button>
                <button type="submit" className="loa-button" disabled={!searchesReady || !!busy}>
                  {busy === "retrieve" ? "Retrieving…" : "Find passages"}
                </button>
              </div>
              {searchesChanged && (
                <p className="loa-muted loa-rag-hint">You changed the searches: find passages again to update.</p>
              )}
            </form>
          )}

          {/* ---------- Retrieve → Rerank: what each search found ---------- */}
          {results?.length === 0 && <p className="loa-muted">Nothing found.</p>}
          {results && results.length > 0 && rerank && (
            <>
              <h3 className="loa-rag-group-heading">{rerank.used ? "Retrieve → Rerank" : "Retrieve"}</h3>
              {rerank.used ? (
                <>
                  <p className="loa-rag-process loa-rag-note">
                    Retrieve found the {rerank.candidates} passages closest in meaning to each search. Then the
                    reranker ({rerank.model}) read each one beside its search and kept the ones that answer it best.
                  </p>
                  <div className="loa-rag-toggle" role="group" aria-label="Which passages to show">
                    <button
                      type="button"
                      className={`loa-rag-tab${showReranked ? " loa-rag-tab--on" : ""}`}
                      aria-pressed={showReranked}
                      onClick={() => setShowReranked(true)}
                    >
                      After rerank
                    </button>
                    <button
                      type="button"
                      className={`loa-rag-tab${!showReranked ? " loa-rag-tab--on" : ""}`}
                      aria-pressed={!showReranked}
                      onClick={() => setShowReranked(false)}
                    >
                      Similarity only
                    </button>
                  </div>
                </>
              ) : (
                rerank.note && <p className="loa-rag-process loa-rag-note">{rerank.note}</p>
              )}
              {searched.map((sub, q) => (
                <div key={q} className="loa-rag-group">
                  {searched.length > 1 && (
                    <h4 className="loa-rag-group-heading loa-rag-subheading">
                      Search {q + 1}: {sub.query}
                    </h4>
                  )}
                  {(showReranked ? results : retrieved)
                    .filter((hit) => hit.subQuery === q)
                    .map((hit) => (
                      <HitButton
                        key={hit.id}
                        hit={hit}
                        reranked={showReranked && rerank.used}
                        onOpen={() => openPdf(hit.sourceId, hit.pageStart)}
                      />
                    ))}
                </div>
              ))}

              <button
                type="button"
                className="loa-button loa-rag-generate"
                onClick={handleGenerate}
                disabled={!!busy}
              >
                {busy === "generate" ? "Writing an answer…" : generated ? "Write the answer again" : "Write an answer"}
              </button>
            </>
          )}

          {/* ---------- Augment: what Claude is given ---------- */}
          {generated && (
            <>
              <h3 className="loa-rag-group-heading">Augment</h3>
              <p className="loa-rag-process loa-rag-note">
                Claude ({generated.augment.model}) gets instructions, the {generated.augment.passages.length}{" "}
                {answeredReranked ? "reranked" : "similarity-only"} passages, numbered, and your question.
              </p>
              <details className="loa-rag-prompt">
                <summary>See the prompt</summary>
                <p className="loa-rag-prompt-label">Instructions</p>
                <p className="loa-rag-prompt-text">{generated.augment.system}</p>
                {generated.augment.passages.map((p) => (
                  <div key={p.id}>
                    <p className="loa-rag-prompt-label">
                      Passage {p.n}: {p.title}
                    </p>
                    <p className="loa-rag-prompt-text loa-rag-prompt-passage">{p.text}</p>
                  </div>
                ))}
                <p className="loa-rag-prompt-label">Question</p>
                <p className="loa-rag-prompt-text">{generated.augment.question}</p>
              </details>

              {/* ---------- Generate: the answer ---------- */}
              <h3 className="loa-rag-group-heading">Generate</h3>
              <p className="loa-rag-answer">
                {generated.answer.map((part, i) => (
                  <span key={i}>
                    {part.text}
                    {part.citations.map((c, j) => (
                      <button
                        key={j}
                        type="button"
                        className="loa-rag-cite"
                        onClick={() => openCited(c.id)}
                        title={`Passage ${c.n}: “${c.citedText.trim()}”`}
                        aria-label={`Open passage ${c.n}`}
                      >
                        {c.n}
                      </button>
                    ))}
                  </span>
                ))}
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

// The library's people a search names, as whole words, longest names first
// so "Diogenes Laërtius" isn't also read as "Diogenes".
function peopleNamed(text: string, people: string[]): string[] {
  let rest = text;
  const found: string[] = [];
  for (const name of [...people].sort((a, b) => b.length - a.length)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\p{L}])${escaped}(?![\\p{L}])`, "giu");
    if (re.test(rest)) {
      found.push(name);
      rest = rest.replace(re, " ");
    }
  }
  return people.filter((p) => found.includes(p)); // in the library's order
}

// One passage the search found; clicking it opens its PDF at that page.
// After reranking it shows the reranker's score and where similarity alone
// had ranked it; before, its similarity.
function HitButton({ hit, reranked, onOpen }: { hit: Hit; reranked: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="loa-rag-hit" onClick={onOpen} title="Open this page in the PDF">
      <span className="loa-rag-hit-source">
        {hit.author}, {hit.title}
        {[hit.book, hit.section].filter(Boolean).map((s) => ` · ${s}`)}
        {" · "}
        {hit.pageStart === hit.pageEnd ? `p. ${hit.pageStart}` : `pp. ${hit.pageStart}–${hit.pageEnd}`}
        <span className="loa-rag-hit-score">
          {reranked && hit.rerankScore !== null
            ? ` · relevance ${hit.rerankScore.toFixed(2)} · was #${hit.similarityRank} by similarity`
            : ` · match ${hit.score.toFixed(2)} · #${hit.similarityRank}`}
        </span>
      </span>
      <span className="loa-rag-hit-text">{hit.text}</span>
    </button>
  );
}
