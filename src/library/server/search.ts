/// <reference types="node" />
// Server-only code, like argue.ts: it calls Claude and Voyage AI with your
// API keys. Used by api/search.ts (deployed) and by the dev middleware in
// vite.config.ts (local `npm run dev`).
//
// The query steps of the RAG pipeline (generate.ts has the last two):
//  - Process (process-query.ts): Claude turns the question into one or more
//    searches, each saying which people it is about.
//  - Retrieve: each search is embedded with the same Voyage model as the
//    index, and the chunks closest to it (highest cosine similarity) are
//    returned, favouring passages by or about the search's people.
//  - Rerank: a reranker reads each search beside each of its closest
//    CANDIDATES passages and scores how well the passage answers it. That
//    is slower than comparing vectors but closer to what a reader means, so
//    the best of those candidates by its score are kept.
// The index is the two files in src/library/rag/, made by `npm run rag:store`.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { generate, type AugmentedPrompt, type AnswerPart } from "./generate.js";
import { MAX_SUB_QUERIES, processQuery, type ProcessedQuery, type SubQuery } from "./process-query.js";

// How many passages a search returns: this many for a single search, or
// PER_SUB_QUERY for each part of a question that was split up.
const TOP_K = 8;
const PER_SUB_QUERY = 3;
// Added to the similarity of a passage by or about a person the search is
// about (a passage of the Republic for "Plato", or of the Life of Plato).
// Similarities run around 0.4–0.6, so this puts their passages first
// unless another is clearly closer.
const PERSON_BOOST = 0.1;
const MAX_PER_BOOK = 2;
const MAX_QUESTION_LENGTH = 500;
// The most passages one answer is written from.
const MAX_PASSAGES = 32;
// How many of a search's closest passages the reranker reads.
const CANDIDATES = 25;
const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";
const RERANK_URL = "https://api.voyageai.com/v1/rerank";
const RERANK_MODEL = "rerank-3";
// Read from the project root, which is where both `npm run dev` and Vercel
// run (vercel.json includes these files in the deployed function).
const INDEX_DIR = join(process.cwd(), "src", "library", "rag");

export type SearchHit = {
  id: string;
  sourceId: string;
  title: string;
  author: string;
  translator: string;
  book: string | null;
  section: string | null;
  pageStart: number;
  pageEnd: number;
  text: string;
  score: number; // cosine similarity to the search, -1 to 1 (without the boost)
  similarityRank: number; // its place, from 1, among the search's candidates by similarity (with the boost)
  rerankScore: number | null; // the reranker's relevance score (higher is better), or null without it
  subQuery: number; // which of process.subQueries found it
};

// How the Rerank step went.
export type RerankInfo = {
  used: boolean;
  model: string;
  candidates: number; // how many passages it read per search
  note: string; // why it was skipped; "" if it ran
};

// A request is one of the two steps, so the page can show the Process
// step's searches, let the reader edit them, and then retrieve:
//   { step: "process", question }               → { process, people }
//   { step: "retrieve", question, subQueries }  → { searches, retrieved, results, rerank }
// (retrieve also reranks: retrieved is the pick by similarity alone,
// results the pick after reranking.)
//   { step: "generate", question, passageIds } → { augment, answer }
// With no step, both run in one go → { process, searches, retrieved, results, rerank }.
export type SearchResult = {
  status: number;
  body: {
    process?: ProcessedQuery;
    people?: string[]; // everyone a search can be about, for tagging edited searches
    searches?: SubQuery[]; // the searches retrieved for, as checked by the server
    retrieved?: SearchHit[]; // the passages similarity alone picks
    results?: SearchHit[]; // the passages kept after reranking
    rerank?: RerankInfo;
    augment?: AugmentedPrompt; // what Claude was given to answer from
    answer?: AnswerPart[]; // its answer, with the passages each part cites
    error?: string;
  };
};

export type SearchKeys = {
  voyage: string | undefined; // VOYAGE_API_KEY, for embedding
  anthropic: string | undefined; // ANTHROPIC_API_KEY, for the Process step (optional)
};

type Chunk = Omit<SearchHit, "score" | "similarityRank" | "rerankScore" | "subQuery">;

// One of a search's candidates.
type Candidate = { i: number; score: number; similarityRank: number; rerankScore: number | null };

type Index = {
  model: string;
  dimension: number;
  chunks: Chunk[];
  vectors: Float32Array; // chunks.length × dimension, each of length 1
  people: string[]; // everyone the library has texts by or about
};

// Loaded once per server process, on the first search.
let indexPromise: Promise<Index | null> | null = null;

function loadIndex(): Promise<Index | null> {
  indexPromise ??= (async () => {
    try {
      const meta = JSON.parse(await readFile(join(INDEX_DIR, "chunks.json"), "utf8")) as Omit<Index, "vectors" | "people">;
      const bytes = await readFile(join(INDEX_DIR, "vectors.bin"));
      // Copied so the floats start on a 4-byte boundary.
      const vectors = new Float32Array(new Uint8Array(bytes).buffer);
      if (vectors.length !== meta.chunks.length * meta.dimension) {
        throw new Error("vectors.bin doesn't match chunks.json. Run npm run rag:store again.");
      }
      return { ...meta, vectors, people: peopleIn(meta.chunks) };
    } catch (e) {
      indexPromise = null; // try again next time, e.g. after the index is built
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  })();
  return indexPromise;
}

// The authors ("Plato") and the subjects of Diogenes' Lives ("Thales",
// from the section "Life of Thales").
function peopleIn(chunks: Chunk[]): string[] {
  const people = new Set<string>();
  for (const c of chunks) {
    people.add(c.author);
    const life = /^Life of (.+)$/.exec(c.section ?? "");
    if (life) people.add(life[1]);
  }
  return [...people];
}

// Whether a passage is by or about one of these people.
function isAbout(chunk: Chunk, people: string[]): boolean {
  return people.some((p) => chunk.author === p || chunk.section === `Life of ${p}`);
}

export async function search(input: unknown, keys: SearchKeys): Promise<SearchResult> {
  const body = (input ?? {}) as { step?: unknown; question?: unknown; subQueries?: unknown; passageIds?: unknown };
  const step =
    body.step === "process" || body.step === "retrieve" || body.step === "generate" ? body.step : "both";
  if (step === "generate" && !keys.anthropic) {
    return { status: 500, body: { error: "The server has no ANTHROPIC_API_KEY set, so it can't write an answer." } };
  }
  if ((step === "retrieve" || step === "both") && !keys.voyage) {
    return { status: 500, body: { error: "The server has no VOYAGE_API_KEY set." } };
  }
  const question = String(body.question ?? "").trim();
  if (!question) return { status: 400, body: { error: "Type a question first." } };
  if (question.length > MAX_QUESTION_LENGTH) {
    return { status: 400, body: { error: `Keep the question under ${MAX_QUESTION_LENGTH} characters.` } };
  }

  const index = await loadIndex();
  if (!index) {
    return {
      status: 503,
      body: { error: "The search index hasn't been built yet. Run npm run rag:embed, then npm run rag:store." },
    };
  }

  // Augment and Generate: an answer from the passages the page shows.
  if (step === "generate") {
    const ids = Array.isArray(body.passageIds) ? [...new Set(body.passageIds.map(String))] : [];
    if (ids.length === 0) return { status: 400, body: { error: "Find some passages first." } };
    if (ids.length > MAX_PASSAGES) return { status: 400, body: { error: `Send at most ${MAX_PASSAGES} passages.` } };
    const byId = new Map(index.chunks.map((c) => [c.id, c]));
    const passages = ids.map((id) => byId.get(id));
    if (passages.some((p) => !p)) return { status: 400, body: { error: "Some of those passages aren't in the library." } };
    try {
      const generated = await generate(question, passages as Chunk[], keys.anthropic!);
      return { status: 200, body: generated };
    } catch (e) {
      return { status: 502, body: { error: e instanceof Error ? e.message : "Claude couldn't write an answer." } };
    }
  }

  // Retrieve only: the searches the reader approved or edited.
  if (step === "retrieve") {
    const checked = checkSubQueries(body.subQueries, index.people);
    if (typeof checked === "string") return { status: 400, body: { error: checked } };
    return retrieve(index, checked, keys.voyage!);
  }

  // Process: what to search for.
  const processed = await processQuery(question, index.people, keys.anthropic);
  if (step === "process") return { status: 200, body: { process: processed, people: index.people } };

  const retrieved = await retrieve(index, processed.subQueries, keys.voyage!);
  return { status: retrieved.status, body: { process: processed, ...retrieved.body } };
}

// The searches a reader sent back, or what's wrong with them. People are
// kept only if the library has texts by or about them.
function checkSubQueries(input: unknown, people: string[]): SubQuery[] | string {
  if (!Array.isArray(input)) return "Send the searches to run.";
  const known = new Set(people);
  const subQueries = input.map((s: { query?: unknown; people?: unknown } | null) => ({
    query: String(s?.query ?? "").trim(),
    people: Array.isArray(s?.people) ? [...new Set(s.people.map(String).filter((p) => known.has(p)))] : [],
  }));
  if (subQueries.length === 0 || subQueries.some((s) => !s.query)) return "Each search needs some words.";
  if (subQueries.length > MAX_SUB_QUERIES) return `Run at most ${MAX_SUB_QUERIES} searches at once.`;
  if (subQueries.some((s) => s.query.length > MAX_QUESTION_LENGTH)) {
    return `Keep each search under ${MAX_QUESTION_LENGTH} characters.`;
  }
  return subQueries;
}

// Retrieve, then Rerank: the passages closest to each search, then the
// best of them by the reranker.
async function retrieve(index: Index, subQueries: SubQuery[], voyageKey: string): Promise<SearchResult> {
  // All the searches embedded in one request.
  let queryVectors: number[][];
  try {
    queryVectors = await embedQueries(subQueries.map((s) => s.query), index.model, index.dimension, voyageKey);
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "Voyage request failed." } };
  }

  // Each search's closest CANDIDATES passages, by similarity.
  const bySimilarity: Candidate[][] = subQueries.map((sub, q) =>
    rank(index, queryVectors[q], sub.people)
      .slice(0, CANDIDATES)
      .map(({ i, score }, r) => ({ i, score, similarityRank: r + 1, rerankScore: null })),
  );
  const retrieved = pick(index, subQueries, bySimilarity);

  // Rerank: every search's candidates at once. If the reranker can't be
  // reached, the passages similarity picked still stand.
  const rerank: RerankInfo = { used: false, model: RERANK_MODEL, candidates: CANDIDATES, note: "" };
  let results = retrieved;
  try {
    const byRerank = await Promise.all(
      subQueries.map((sub, q) => rerankCandidates(index, sub.query, bySimilarity[q], voyageKey)),
    );
    results = pick(index, subQueries, byRerank);
    rerank.used = true;
  } catch (e) {
    rerank.note = `Not reranked: ${e instanceof Error ? e.message : "the reranker failed"}. These are the passages by similarity alone.`;
  }
  return { status: 200, body: { searches: subQueries, retrieved, results, rerank } };
}

// The passages to show from each search's candidates, taken in the order
// given (best first): perQuery each, none twice.
function pick(index: Index, subQueries: SubQuery[], ordered: Candidate[][]): SearchHit[] {
  const perQuery = subQueries.length === 1 ? TOP_K : PER_SUB_QUERY;
  const taken = new Set<string>();
  const results: (SearchHit & { order: number })[] = [];
  subQueries.forEach((sub, q) => {
    // A search about people first takes passages about them, at most
    // MAX_PER_BOOK from one book, so Plato's own Republic shows up beside
    // Diogenes' account of Plato. Then the best of the rest fill any gap.
    const fromBook = new Map<string, number>();
    let added = 0;
    for (const firstPass of sub.people.length > 0 ? [true, false] : [false]) {
      ordered[q].forEach((c, order) => {
        if (added === perQuery) return;
        const chunk = index.chunks[c.i];
        if (taken.has(chunk.id)) return; // already found by an earlier search
        const count = fromBook.get(chunk.sourceId) ?? 0;
        if (firstPass && (!isAbout(chunk, sub.people) || count >= MAX_PER_BOOK)) return;
        taken.add(chunk.id);
        fromBook.set(chunk.sourceId, count + 1);
        const { i: _i, ...scores } = c;
        results.push({ ...chunk, ...scores, subQuery: q, order });
        added++;
      });
    }
  });
  // Each search's passages together, best first.
  results.sort((a, b) => a.subQuery - b.subQuery || a.order - b.order);
  return results.map(({ order: _order, ...hit }) => hit);
}

// A search's candidates in the reranker's order, best first, each with its
// relevance score.
async function rerankCandidates(index: Index, query: string, candidates: Candidate[], apiKey: string): Promise<Candidate[]> {
  const res = await fetch(RERANK_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      documents: candidates.map((c) => index.chunks[c.i].text),
      model: RERANK_MODEL,
    }),
  });
  if (!res.ok) throw new Error(`the reranker returned ${res.status}`);
  const data = (await res.json()) as { data: { index: number; relevance_score: number }[] };
  return [...data.data]
    .sort((a, b) => b.relevance_score - a.relevance_score)
    .map((d) => ({ ...candidates[d.index], rerankScore: d.relevance_score }));
}

// Every chunk's cosine similarity to the query (the vectors all have length
// 1, so it is just the dot product), best first, with passages about the
// search's people moved up by PERSON_BOOST.
function rank(index: Index, query: number[], people: string[]): { i: number; score: number }[] {
  const length = Math.hypot(...query);
  const { dimension, vectors } = index;
  return index.chunks
    .map((chunk, i) => {
      let dot = 0;
      for (let j = 0; j < dimension; j++) dot += vectors[i * dimension + j] * query[j];
      const score = dot / length;
      const boost = people.length > 0 && isAbout(chunk, people) ? PERSON_BOOST : 0;
      return { i, score, ranking: score + boost };
    })
    .sort((a, b) => b.ranking - a.ranking);
}

// The searches' vectors, made the way the index's were, except as queries.
async function embedQueries(queries: string[], model: string, dimension: number, apiKey: string): Promise<number[][]> {
  const res = await fetch(VOYAGE_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ input: queries, model, input_type: "query", output_dimension: dimension }),
  });
  if (!res.ok) throw new Error(`Voyage request failed (${res.status}).`);
  const data = (await res.json()) as { data: { embedding: number[]; index: number }[] };
  return [...data.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
}
