// Step 3, Chunk: cuts each cleaned source into passages small enough to
// search and quote, each about one idea.
//
// Chunks are built from whole paragraphs, up to about TARGET_WORDS. A
// paragraph too long for one chunk is cut between sentences. A chunk never
// runs across a heading, so each one belongs to a single book and chapter
// (or, in Diogenes, a single philosopher's Life), which it records. Each
// chunk also starts with the last sentence or two of the one before it
// (OVERLAP_WORDS), so a point made across the cut can still be found.

import type { CleanedSource } from "./clean.ts";

// About 400 tokens: long enough to hold an argument, short enough that a
// search hit is mostly about what was searched for.
export const TARGET_WORDS = 300;
// Repeated from the end of the previous chunk.
export const OVERLAP_WORDS = 50;
// A chunk this short at the end of a section is added to the chunk before.
const MIN_WORDS = 80;

export type Chunk = {
  id: string; // "<source id>-<number>", e.g. "plato-republic-0042"
  sourceId: string;
  title: string;
  author: string;
  translator: string;
  book: string | null; // e.g. "Book II"
  section: string | null; // e.g. "Chapter IV" or "Life of Thales"
  pageStart: number; // PDF pages the chunk's text comes from
  pageEnd: number;
  text: string; // starts with the overlap from the previous chunk, if any
  words: number;
};

// "Book I", "BOOK II.", "Book 10"
const BOOK = /^book [ivxlc\d]+\.?$/i;
// "Chapter IV." (Nicomachean Ethics), "LIFE OF THALES." or "INTRODUCTION."
// (Diogenes). Diogenes' letter titles, such as "THALES TO SOLON.", stay in
// the text: they say who wrote the letter that follows.
const SECTION = /^(?:chapter [ivxlc\d]+\.?|LIFE OF .+|INTRODUCTION\.?)$/i;

// A piece of a paragraph: the whole paragraph, or a run of its sentences.
type Unit = {
  text: string;
  page: number;
  continuesParagraph: boolean; // joined to the unit before with a space, not a new paragraph
};

export function chunkSource(source: CleanedSource): Chunk[] {
  const chunks: Chunk[] = [];
  let book: string | null = null;
  let section: string | null = null;
  let units: Unit[] = []; // the section's text so far

  const flush = () => {
    for (const group of packUnits(units)) {
      const n = String(chunks.length + 1).padStart(4, "0");
      chunks.push({
        id: `${source.id}-${n}`,
        sourceId: source.id,
        title: source.title,
        author: source.author,
        translator: source.translator,
        book,
        section,
        pageStart: group[0].page,
        pageEnd: group[group.length - 1].page,
        text: joinUnits(group),
        words: 0, // set once the overlap is added
      });
    }
    units = [];
  };

  for (const paragraph of source.paragraphs) {
    const text = paragraph.text.trim();
    if (BOOK.test(text)) {
      flush();
      book = headingName(text);
      section = null;
    } else if (SECTION.test(text)) {
      flush();
      section = headingName(text);
    } else {
      units.push(...splitParagraph(text, paragraph.page));
    }
  }
  flush();

  addOverlap(chunks);
  for (const chunk of chunks) chunk.words = countWords(chunk.text);
  return chunks;
}

// Groups a section's units into chunks of about TARGET_WORDS, then folds a
// short last chunk into the one before it.
function packUnits(units: Unit[]): Unit[][] {
  const groups: Unit[][] = [];
  let current: Unit[] = [];
  let words = 0;
  for (const unit of units) {
    const size = countWords(unit.text);
    // A chunk is closed when the next unit won't fit, unless it is still
    // under MIN_WORDS: then it takes the unit anyway and runs a little long.
    if (current.length > 0 && words + size > TARGET_WORDS && words >= MIN_WORDS) {
      groups.push(current);
      current = [];
      words = 0;
    }
    current.push(unit);
    words += size;
  }
  if (current.length > 0) {
    const last = groups[groups.length - 1];
    if (last && words < MIN_WORDS) last.push(...current);
    else groups.push(current);
  }
  return groups;
}

// A paragraph that fits in a chunk is one unit. A longer one is cut between
// sentences into runs of up to TARGET_WORDS.
function splitParagraph(text: string, page: number): Unit[] {
  if (countWords(text) <= TARGET_WORDS) return [{ text, page, continuesParagraph: false }];
  const units: Unit[] = [];
  let run = "";
  for (const sentence of sentences(text).flatMap(splitLongSentence)) {
    if (run && countWords(run) + countWords(sentence) > TARGET_WORDS) {
      units.push({ text: run, page, continuesParagraph: units.length > 0 });
      run = "";
    }
    run = run ? `${run} ${sentence}` : sentence;
  }
  if (run) units.push({ text: run, page, continuesParagraph: units.length > 0 });
  return units;
}

// A "sentence" longer than a chunk, such as Diogenes' lists of a
// philosopher's books ("two on Politics; two on Nature; ..."), is cut after
// semicolons, or failing that every TARGET_WORDS words.
function splitLongSentence(sentence: string): string[] {
  if (countWords(sentence) <= TARGET_WORDS) return [sentence];
  const pieces = sentence
    .split(/(?<=;)\s+/)
    .flatMap((clause) => (countWords(clause) > TARGET_WORDS ? clause.split(/\s+/) : [clause]));
  const out: string[] = [];
  let run = "";
  for (const piece of pieces) {
    if (run && countWords(run) + countWords(piece) > TARGET_WORDS) {
      out.push(run);
      run = "";
    }
    run = run ? `${run} ${piece}` : piece;
  }
  if (run) out.push(run);
  return out;
}

function joinUnits(units: Unit[]): string {
  return units.map((u, i) => (i === 0 ? u.text : (u.continuesParagraph ? " " : "\n\n") + u.text)).join("");
}

// Starts each chunk after the first in a section with the last sentences of
// the chunk before, up to OVERLAP_WORDS. Not across headings: the chunk
// before would be about something else.
function addOverlap(chunks: Chunk[]) {
  for (let i = chunks.length - 1; i > 0; i--) {
    const prev = chunks[i - 1];
    const chunk = chunks[i];
    if (prev.book !== chunk.book || prev.section !== chunk.section) continue;
    const tail = lastSentences(prev.text, OVERLAP_WORDS);
    if (tail) chunk.text = `${tail}\n\n${chunk.text}`;
  }
}

// The last whole sentences of the text's last paragraph, up to maxWords
// (always at least one sentence, unless that alone is over twice maxWords).
function lastSentences(text: string, maxWords: number): string {
  const lastParagraph = text.slice(text.lastIndexOf("\n\n") + 1).trim();
  const all = sentences(lastParagraph);
  let tail = "";
  for (let i = all.length - 1; i >= 0; i--) {
    const next = tail ? `${all[i]} ${tail}` : all[i];
    if (tail && countWords(next) > maxWords) break;
    tail = next;
  }
  return countWords(tail) > 2 * maxWords ? "" : tail;
}

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

// The text's sentences. The splitter also cuts after "VII." or "Mr.", so a
// piece under four words is joined to the sentence after it.
function sentences(text: string): string[] {
  const out: string[] = [];
  let carry = "";
  for (const { segment } of SENTENCES.segment(text)) {
    const s = (carry + segment).trim();
    if (countWords(s) < 4) carry = `${s} `;
    else {
      out.push(s);
      carry = "";
    }
  }
  if (carry.trim()) {
    if (out.length) out[out.length - 1] += ` ${carry.trim()}`;
    else out.push(carry.trim());
  }
  return out;
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

// "BOOK II." becomes "Book II", "LIFE OF ANACHARSIS, THE SCYTHIAN." becomes
// "Life of Anacharsis, the Scythian". Headings already in mixed case stay.
function headingName(text: string): string {
  const name = text.replace(/\.$/, "");
  if (name !== name.toUpperCase()) return name;
  const book = /^BOOK ([IVXLC]+)$/.exec(name);
  if (book) return `Book ${book[1]}`;
  return name
    .toLowerCase()
    .replace(/\p{L}+/gu, (w, offset: number) =>
      offset > 0 && ["of", "the", "and", "to"].includes(w) ? w : w[0].toUpperCase() + w.slice(1),
    );
}
