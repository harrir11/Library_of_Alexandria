// Runs step 3 (Chunk) on every cleaned source in data/cleaned/ (made by
// npm run rag:clean) and writes data/chunks/<id>.json: a list of chunks,
// each with its text, book, section and pages (see Chunk in chunk.ts).
//
// Run with: npm run rag:chunk

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chunkSource } from "./chunk.ts";
import type { CleanedSource } from "./clean.ts";
import { SOURCES } from "./sources.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const IN_DIR = join(HERE, "data", "cleaned");
const OUT_DIR = join(HERE, "data", "chunks");

await mkdir(OUT_DIR, { recursive: true });
for (const { id } of SOURCES) {
  const source = JSON.parse(await readFile(join(IN_DIR, `${id}.json`), "utf8")) as CleanedSource;
  const chunks = chunkSource(source);
  await writeFile(join(OUT_DIR, `${id}.json`), JSON.stringify(chunks, null, 2) + "\n");
  const sizes = chunks.map((c) => c.words).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  console.log(`${id}: ${chunks.length} chunks, ${sizes[0]}–${sizes[sizes.length - 1]} words (median ${median})`);
}
