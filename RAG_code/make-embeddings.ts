// Step 4, Embed: turns every chunk in data/chunks/ (made by npm run
// rag:chunk) into a vector with Voyage AI, and writes
// data/embeddings/<id>.json: the model, the vector size, and one entry per
// chunk ({ id, hash, embedding }), joined to its chunk by id.
//
// Each chunk is embedded with a line in front saying where it comes from
// ("Plato, The Republic, translated by Benjamin Jowett. Book II."), so a search
// for what Plato said can find a passage that never names him.
//
// Embeddings already made from the same text with the same model are kept
// (the hash records both), so running this again only pays for chunks
// that are new or changed.
//
// Run with: npm run rag:embed
// Or, to see what a run would send without calling Voyage:
//           npm run rag:embed -- --dry-run
// Needs VOYAGE_API_KEY in .env (see .env.example).

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Chunk } from "./chunk.ts";
import { SOURCES } from "./sources.ts";
import { DIMENSION, MODEL, batches, embed, estimateTokens } from "./voyage.ts";

export type EmbeddingsFile = {
  model: string;
  dimension: number;
  embeddings: { id: string; hash: string; embedding: number[] }[];
};

const HERE = dirname(fileURLToPath(import.meta.url));
const CHUNK_DIR = join(HERE, "data", "chunks");
const OUT_DIR = join(HERE, "data", "embeddings");
const ENV_FILE = join(HERE, "..", ".env");

const dryRun = process.argv.includes("--dry-run");
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

// The text Voyage sees for a chunk: where it comes from, then the chunk.
function embeddingText(chunk: Chunk): string {
  const place = [chunk.book, chunk.section].filter(Boolean).join(", ");
  const header = `${chunk.author}, ${chunk.title}, translated by ${chunk.translator}.${place ? ` ${place}.` : ""}`;
  return `${header}\n\n${chunk.text}`;
}

// Changes whenever the text, the model or the vector size changes.
function fingerprint(text: string): string {
  return createHash("sha256").update(`${MODEL}\n${DIMENSION}\n${text}`).digest("hex").slice(0, 16);
}

await mkdir(OUT_DIR, { recursive: true });
let totalTokens = 0;

for (const { id } of SOURCES) {
  const chunks = JSON.parse(await readFile(join(CHUNK_DIR, `${id}.json`), "utf8")) as Chunk[];
  const outFile = join(OUT_DIR, `${id}.json`);
  const previous = existsSync(outFile)
    ? (JSON.parse(await readFile(outFile, "utf8")) as EmbeddingsFile)
    : null;
  const kept = new Map((previous?.embeddings ?? []).map((e) => [e.hash, e.embedding]));

  const items = chunks.map((chunk) => {
    const text = embeddingText(chunk);
    return { id: chunk.id, text, hash: fingerprint(text) };
  });
  const todo = items.filter((item) => !kept.has(item.hash));
  const texts = todo.map((item) => item.text);

  if (dryRun) {
    const tokens = texts.reduce((n, t) => n + estimateTokens(t), 0);
    console.log(
      `${id}: ${chunks.length} chunks, ${todo.length} to embed in ${batches(texts).length} requests, about ${tokens.toLocaleString()} tokens at most`,
    );
    continue;
  }
  if (todo.length === 0) {
    console.log(`${id}: all ${chunks.length} chunks already embedded`);
  } else {
    console.log(`${id}: embedding ${todo.length} of ${chunks.length} chunks`);
    const { embeddings, tokens } = await embed(texts, "document", (done, total) =>
      console.log(`  ${done}/${total}`),
    );
    todo.forEach((item, i) => kept.set(item.hash, embeddings[i]));
    totalTokens += tokens;
  }

  // Written in chunk order, dropping embeddings of chunks that no longer exist.
  const file: EmbeddingsFile = {
    model: MODEL,
    dimension: DIMENSION,
    embeddings: items.map((item) => ({ id: item.id, hash: item.hash, embedding: kept.get(item.hash)! })),
  };
  await writeFile(outFile, JSON.stringify(file) + "\n");
}

if (!dryRun) console.log(`Done. Voyage billed ${totalTokens.toLocaleString()} tokens.`);
