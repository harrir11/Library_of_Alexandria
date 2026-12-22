/// <reference types="node" />
// Server-only code, like argue.ts: it calls Claude and Voyage AI with your
// API keys. Used by api/search.ts (deployed) and by the dev middleware in
// vite.config.ts (local `npm run dev`).
//
// Two steps of the RAG pipeline:
//  - Process (process-query.ts): Claude turns the question into one or more
//    searches, each saying which people it is about.
//  - Retrieve: each search is embedded with the same Voyage model as the
//    index, and the chunks closest to it (highest cosine similarity) are
//    returned, favouring passages by or about the search's people.
// The index is the two files in src/library/rag/, made by `npm run rag:store`.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { processQuery, type ProcessedQuery } from "./process-query.js";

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
const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";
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
  subQuery: number; // which of process.subQueries found it
};

export type SearchResult = {
  status: number;
  body: { process?: ProcessedQuery; results?: SearchHit[]; error?: string };
};

export type SearchKeys = {
  voyage: string | undefined; // VOYAGE_API_KEY, for embedding
  anthropic: string | undefined; // ANTHROPIC_API_KEY, for the Process step (optional)
};

type Chunk = Omit<SearchHit, "score" | "subQuery">;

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
  if (!keys.voyage) {
    return { status: 500, body: { error: "The server has no VOYAGE_API_KEY set." } };
  }
  const question = String((input as { question?: unknown } | null)?.question ?? "").trim();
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

  // Process: what to search for.
  const processed = await processQuery(question, index.people, keys.anthropic);
  const { subQueries } = processed;

  // Retrieve: all the searches embedded in one request.
  let queryVectors: number[][];
  try {
    queryVectors = await embedQueries(subQueries.map((s) => s.query), index.model, index.dimension, keys.voyage);
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "Voyage request failed." } };
  }

  const perQuery = subQueries.length === 1 ? TOP_K : PER_SUB_QUERY;
  const taken = new Set<string>();
  const results: SearchHit[] = [];
  subQueries.forEach((sub, q) => {
    const ranked = rank(index, queryVectors[q], sub.people);
    // A search about people first takes passages about them, at most
    // MAX_PER_BOOK from one book, so Plato's own Republic shows up beside
    // Diogenes' account of Plato. Then the best of the rest fill any gap.
    const fromBook = new Map<string, number>();
    let added = 0;
    for (const firstPass of sub.people.length > 0 ? [true, false] : [false]) {
      for (const { i, score } of ranked) {
        if (added === perQuery) break;
        const chunk = index.chunks[i];
        if (taken.has(chunk.id)) continue; // already found by an earlier search
        const count = fromBook.get(chunk.sourceId) ?? 0;
        if (firstPass && (!isAbout(chunk, sub.people) || count >= MAX_PER_BOOK)) continue;
        taken.add(chunk.id);
        fromBook.set(chunk.sourceId, count + 1);
        results.push({ ...chunk, score, subQuery: q });
        added++;
      }
    }
  });
  // Each search's passages together, best first.
  results.sort((a, b) => a.subQuery - b.subQuery || b.score - a.score);
  return { status: 200, body: { process: processed, results } };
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
