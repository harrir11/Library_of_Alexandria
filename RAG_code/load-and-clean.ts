// Runs steps 1 and 2 (Load, Clean) on every source in sources.ts and
// writes the results to RAG_code/data/cleaned/:
//   <id>.json  the source's details and its paragraphs, each with the PDF
//              page it starts on (for the next step, Chunk, and for citing)
//   <id>.txt   the same paragraphs as plain text, to read and check
//
// Run with: npm run rag:clean

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildVocabulary, cleanLines, toParagraphs, type CleanedSource } from "./clean.ts";
import { loadPdf } from "./load.ts";
import { SOURCES } from "./sources.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PDF_DIR = join(HERE, "..", "old_source_texts");
const OUT_DIR = join(HERE, "data", "cleaned");

const lines = [];
for (const source of SOURCES) {
  console.log(`Loading ${source.file}`);
  const pages = await loadPdf(join(PDF_DIR, source.file));
  lines.push(cleanLines(source, pages));
}

const vocabulary = buildVocabulary(lines);

await mkdir(OUT_DIR, { recursive: true });
for (const [i, source] of SOURCES.entries()) {
  const paragraphs = toParagraphs(lines[i], vocabulary, source.scanned);
  const { id, file, title, author, translator } = source;
  const cleaned: CleanedSource = { id, file, title, author, translator, paragraphs };
  await writeFile(join(OUT_DIR, `${id}.json`), JSON.stringify(cleaned, null, 2) + "\n");
  await writeFile(join(OUT_DIR, `${id}.txt`), paragraphs.map((p) => p.text).join("\n\n") + "\n");
  const words = paragraphs.reduce((n, p) => n + p.text.split(/\s+/).length, 0);
  console.log(`${id}: ${paragraphs.length} paragraphs, ${words} words`);
}
