// Step 5, Store: packs every chunk and its embedding into the search index
// the game's /api/search reads (src/library/server/search.ts):
//
//   src/library/rag/chunks.json  the model, the vector size, and every chunk
//                                (text, source, book, section, pages), in order
//   src/library/rag/vectors.bin  one vector per chunk, in the same order, as
//                                32-bit floats scaled to length 1, so a dot
//                                product with a query vector of length 1 is
//                                their cosine similarity
//
// 1,546 vectors of 1,024 numbers is about 6.3 MB, small enough to search in
// memory in a few milliseconds, so there's no vector database to run.
//
// Run with: npm run rag:store (after npm run rag:embed)

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Chunk } from "./chunk.ts";
import type { EmbeddingsFile } from "./make-embeddings.ts";
import { SOURCES } from "./sources.ts";

export type IndexFile = {
  model: string;
  dimension: number;
  chunks: Omit<Chunk, "words">[];
};

const HERE = dirname(fileURLToPath(import.meta.url));
const CHUNK_DIR = join(HERE, "data", "chunks");
const EMBED_DIR = join(HERE, "data", "embeddings");
const OUT_DIR = join(HERE, "..", "src", "library", "rag");

const chunks: IndexFile["chunks"] = [];
const vectors: number[][] = [];
let model = "";
let dimension = 0;

for (const { id } of SOURCES) {
  const sourceChunks = JSON.parse(await readFile(join(CHUNK_DIR, `${id}.json`), "utf8")) as Chunk[];
  let file: EmbeddingsFile;
  try {
    file = JSON.parse(await readFile(join(EMBED_DIR, `${id}.json`), "utf8")) as EmbeddingsFile;
  } catch {
    throw new Error(`No embeddings for ${id}. Run npm run rag:embed first.`);
  }
  if (model && (file.model !== model || file.dimension !== dimension)) {
    throw new Error(`${id} was embedded with ${file.model} (${file.dimension}), the others with ${model} (${dimension}).`);
  }
  model = file.model;
  dimension = file.dimension;

  const byId = new Map(file.embeddings.map((e) => [e.id, e.embedding]));
  for (const { words: _words, ...chunk } of sourceChunks) {
    const vector = byId.get(chunk.id);
    if (!vector) throw new Error(`Chunk ${chunk.id} has no embedding. Run npm run rag:embed again.`);
    chunks.push(chunk);
    vectors.push(vector);
  }
}

// Every vector scaled to length 1.
const packed = new Float32Array(vectors.length * dimension);
vectors.forEach((v, i) => {
  const length = Math.hypot(...v);
  v.forEach((x, j) => (packed[i * dimension + j] = x / length));
});

await mkdir(OUT_DIR, { recursive: true });
const index: IndexFile = { model, dimension, chunks };
await writeFile(join(OUT_DIR, "chunks.json"), JSON.stringify(index) + "\n");
await writeFile(join(OUT_DIR, "vectors.bin"), new Uint8Array(packed.buffer));
console.log(`Stored ${chunks.length} chunks (${model}, ${dimension} dimensions) in src/library/rag/`);
