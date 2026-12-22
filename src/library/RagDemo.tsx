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
  score: number;
  subQuery: number; // which of the processed searches found it
};

// What the Process step made of the question (see ProcessedQuery in
// server/process-query.ts).
type Processed = {
  rewritten: string;
  subQueries: { query: string; people: string[] }[];
  note: string;
  usedClaude: boolean;
};

// "See how it works": the source PDFs on the left to read, and on the right
// a question that searches every indexed passage of them. Clicking a
// passage opens its PDF at that page.
export default function RagDemo() {
  const [pdfId, setPdfId] = useState(SOURCE_PDFS[0].id);
  const [page, setPage] = useState(1);
  const [question, setQuestion] = useState(SAMPLE_QUESTION);
  const [results, setResults] = useState<Hit[] | null>(null);
  const [processed, setProcessed] = useState<Processed | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const pdf = SOURCE_PDFS.find((p) => p.id === pdfId) ?? SOURCE_PDFS[0];

  function openPdf(id: string, atPage = 1) {
    setPdfId(id);
    setPage(atPage);
  }

  // From the form (Search button) or the question box (Enter).
  async function handleSearch(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!question.trim() || loading) return;
    setLoading(true);
    setError("");
    setResults(null);
    setProcessed(null);
    try {
      const res = await fetch(SEARCH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        process?: Processed;
        results?: Hit[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `Search failed (${res.status}).`);
      setProcessed(data.process ?? null);
      setResults(data.results ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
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

      {/* ---------- Right: the question and what the search found ---------- */}
      <section className="loa-rag-search" aria-label="Search the library">
        <h2 className="loa-rag-heading">Ask the library</h2>
        <form className="loa-rag-form" onSubmit={handleSearch}>
          <textarea
            className="loa-rag-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              // Enter searches; Shift+Enter starts a new line.
              if (e.key === "Enter" && !e.shiftKey) handleSearch(e);
            }}
            rows={2}
            maxLength={500}
            aria-label="Question"
          />
          <button type="submit" className="loa-button" disabled={loading || !question.trim()}>
            {loading ? "Searching…" : "Search"}
          </button>
        </form>
        <p className="loa-muted loa-rag-hint">
          Claude breaks your question into searches, then each finds the passages closest in meaning to it, across all four books.
        </p>

        <div className="loa-rag-results" aria-live="polite">
          {error && <p className="loa-error">{error}</p>}
          {results?.length === 0 && <p className="loa-muted">Nothing found.</p>}
          {processed && results && results.length > 0 && (
            <>
              {/* Process: what the question became. */}
              {processed.usedClaude && processed.rewritten !== question.trim() && (
                <p className="loa-rag-process">Understood as: “{processed.rewritten}”</p>
              )}
              {processed.note && <p className="loa-rag-process loa-rag-note">{processed.note}</p>}

              {/* Retrieve: what each search found. */}
              {processed.subQueries.map((sub, q) => (
                <div key={q} className="loa-rag-group">
                  {processed.subQueries.length > 1 && (
                    <h3 className="loa-rag-group-heading">
                      Search {q + 1}: {sub.query}
                    </h3>
                  )}
                  {results
                    .filter((hit) => hit.subQuery === q)
                    .map((hit) => (
                      <HitButton key={hit.id} hit={hit} onOpen={() => openPdf(hit.sourceId, hit.pageStart)} />
                    ))}
                </div>
              ))}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

// One passage the search found; clicking it opens its PDF at that page.
function HitButton({ hit, onOpen }: { hit: Hit; onOpen: () => void }) {
  return (
    <button type="button" className="loa-rag-hit" onClick={onOpen} title="Open this page in the PDF">
      <span className="loa-rag-hit-source">
        {hit.author}, {hit.title}
        {[hit.book, hit.section].filter(Boolean).map((s) => ` · ${s}`)}
        {" · "}
        {hit.pageStart === hit.pageEnd ? `p. ${hit.pageStart}` : `pp. ${hit.pageStart}–${hit.pageEnd}`}
        <span className="loa-rag-hit-score"> · match {hit.score.toFixed(2)}</span>
      </span>
      <span className="loa-rag-hit-text">{hit.text}</span>
    </button>
  );
}
