// Step 2, Clean: turns a loaded PDF into the work's own text, as paragraphs.
//
// It happens in two passes. cleanLines works page by page: it keeps only the
// pages of the work itself and drops headers, footers, page numbers, margin
// notes and footnotes, using where each line sits and its font size. Then
// toParagraphs joins the lines into paragraphs, mending words split across
// lines. That needs a vocabulary (buildVocabulary) taken from every source's
// cleaned lines, so all sources go through cleanLines before toParagraphs.

import { existsSync, readFileSync } from "node:fs";
import { joinPieces, type Line, type Page } from "./load.ts";
import type { Source } from "./sources.ts";

export type CleanLine = {
  page: number; // PDF page the line is on, counted from 1
  text: string;
  startsParagraph: boolean;
};

export type Paragraph = {
  page: number; // PDF page the paragraph starts on
  text: string;
};

// What load-and-clean.ts writes to data/cleaned/<id>.json for each source.
export type CleanedSource = Pick<Source, "id" | "file" | "title" | "author" | "translator"> & {
  paragraphs: Paragraph[];
};

// Lines that are only a page or chapter number: "12", "xlii", or in the
// scanned Republic misread ones such as "5 i" (51).
const NUMBER_ONLY = /^(?:\d{1,4}|[ivxlc]{1,7}|[\dil ]{1,5})$/i;

const HEADING = /^(?:book|chapter) [ivxlc\d]+\.?$/i;

// Characters to swap everywhere: typesetting ligatures, a soft hyphen
// (invisible), and spaces that aren't plain spaces.
const COMMON_CHARS: Record<string, string> = {
  "ﬀ": "ff",
  "ﬁ": "fi",
  "ﬂ": "fl",
  "ﬃ": "ffi",
  "ﬄ": "ffl",
  "\u00ad": "",
  "\u00a0": " ",
  "\u2009": " ",
  "\u200b": "",
};

export function cleanLines(source: Source, pages: Page[]): CleanLine[] {
  const inRange = pagesInRange(source, pages);
  const bodySize = mostCommonSize(inRange.flatMap((p) => p.lines));
  const charMap = { ...COMMON_CHARS, ...source.charMap };
  const out: CleanLine[] = [];
  // Whether the last kept line (maybe on an earlier page) ended short of
  // the right margin, which ends its paragraph.
  let prevEndedShort = true;

  for (const page of inRange) {
    const { left: guessedLeft, right, spacing } = pageLayout(page.lines, bodySize);
    const left = source.leftEdge ?? guessedLeft;
    let prevKept: Line | null = null;

    for (const line of page.lines) {
      // Footnotes are set smaller than the body text.
      if (line.size < 0.9 * bodySize) continue;

      // Drop margin notes (short section numbers such as "1094b" or "336",
      // outside the text's edges) and raised footnote numbers (small digits
      // inside a line).
      const pieces = line.pieces.filter((p) => {
        const inMargin = p.xEnd <= left - 1 || p.x >= right + 1;
        const marginNote = inMargin && p.text.trim().length <= 6;
        const footnoteNumber = p.size < 0.9 * bodySize && /^[\d\s]+$/.test(p.text);
        return !marginNote && !footnoteNumber;
      });
      if (pieces.length === 0) continue;
      const x = pieces[0].x;

      let text = fixChars(joinPieces(pieces), charMap);
      if (source.scanned && x < left - 3) {
        // A margin section mark the scan stuck to the line: "b refused",
        // "336 ‘Do you know", or "327 I went down".
        text = text.replace(/^(?:\d{3}\s+)?(?:[a-e]\s+)?/, "");
      }
      if (source.scanned) {
        // A footnote number the scan stuck to a word, sometimes swallowing
        // the space after it: "goddess.2Also", "dumb.14As it was", "Book I1".
        text = text.replace(/(?<=[\p{L}.,;:?!’”)])\d{1,2}(?=\s|$|[A-Z‘“])/gu, " ");
      }
      if (source.bracketNotes) text = text.replace(/\[\d+\]/g, "");
      text = text.replace(/\s+/g, " ").trim();

      if (!text || NUMBER_ONLY.test(text)) continue;
      if (source.dropLines?.some((re) => re.test(text))) continue;

      const indented = x > left + 0.5 * bodySize;
      const gapAbove = prevKept ? prevKept.y - line.y > 1.6 * spacing : false;
      // A heading is set larger or smaller than the body, or is a line such
      // as "Book III" or "Chapter 2" set in the body's size.
      const heading = Math.abs(line.size - bodySize) > 0.1 * bodySize || HEADING.test(text);
      out.push({
        page: page.number,
        text,
        startsParagraph: prevEndedShort || indented || gapAbove || heading,
      });
      // A heading is a paragraph of its own, so it ends short too.
      prevEndedShort = heading || line.xEnd < right - 0.15 * (right - left);
      prevKept = line;
    }
  }
  return out;
}

// The pages of the work itself, cut at the source's start and end lines.
function pagesInRange(source: Source, pages: Page[]): Page[] {
  const { start, end } = source;
  return pages
    .filter((p) => p.number >= start.page && p.number <= end.page)
    .map((page) => {
      let lines = page.lines;
      if (page.number === start.page && start.line) {
        const i = lines.findIndex((l) => start.line!.test(l.text.trim()));
        if (i === -1) throw new Error(`${source.id}: start line not found on page ${page.number}`);
        lines = lines.slice(i);
      }
      if (page.number === end.page && end.line) {
        const i = lines.findIndex((l) => end.line!.test(l.text.trim()));
        if (i === -1) throw new Error(`${source.id}: end line not found on page ${page.number}`);
        lines = lines.slice(0, i);
      }
      return { ...page, lines };
    });
}

// The font size most of the text is set in: the body text's.
function mostCommonSize(lines: Line[]): number {
  const chars = new Map<number, number>();
  for (const l of lines) chars.set(l.size, (chars.get(l.size) ?? 0) + l.text.length);
  return [...chars].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

// Where the body text sits on a page: its left and right edges, and the
// usual distance between one line's baseline and the next.
function pageLayout(lines: Line[], bodySize: number) {
  const body = lines.filter((l) => Math.abs(l.size - bodySize) < 0.1 * bodySize);
  if (body.length === 0) return { left: 0, right: Infinity, spacing: bodySize * 1.2 };
  // Lines in a paragraph run to (or nearly to) the right edge.
  const ends = body.map((l) => l.xEnd).sort((a, b) => a - b);
  const right = ends[Math.floor(0.9 * (ends.length - 1))];
  // Most full-width lines start at the left edge (a paragraph's first line
  // is indented). Short lines don't count: on a page of poetry most lines
  // are indented verse.
  const full = body.filter((l) => l.xEnd > right - 3 * bodySize);
  const left = mode((full.length ? full : body).map((l) => Math.round(l.x)));
  const gaps = body
    .slice(1)
    .map((l, i) => body[i].y - l.y)
    .filter((g) => g > 0)
    .sort((a, b) => a - b);
  const spacing = gaps.length ? gaps[Math.floor(gaps.length / 2)] : bodySize * 1.2;
  return { left, right, spacing };
}

function mode(values: number[]): number {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

function fixChars(text: string, charMap: Record<string, string>): string {
  let out = text.normalize("NFC");
  for (const [from, to] of Object.entries(charMap)) out = out.split(from).join(to);
  return out;
}

// ---------- Joining lines into paragraphs ----------

const WORD = /\p{L}+/gu;

// The words the sources use, for deciding whether two pieces of a split
// word belong together. Counted only in the middle of lines, where no line
// break can have split them.
export type Vocabulary = {
  known: (word: string) => boolean; // used in a source, or in the system word list
  inWordList: (word: string) => boolean; // in the system word list
  count: (word: string) => number; // times used in the sources
  pairCount: (a: string, b: string) => number; // times "a b" appears in the sources
};

export function buildVocabulary(allLines: CleanLine[][]): Vocabulary {
  const counts = new Map<string, number>();
  const pairs = new Map<string, number>();
  const add = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const lines of allLines) {
    for (const { text } of lines) {
      const inLine = (text.match(WORD) ?? []).slice(1, -1).map((w) => w.toLowerCase());
      inLine.forEach((w, i) => {
        add(counts, w);
        if (i > 0) add(pairs, `${inLine[i - 1]} ${w}`);
      });
    }
  }
  // macOS and Linux have a word list here; it adds the words the sources
  // only ever use at a line break.
  const dictionary = new Set<string>();
  const wordList = "/usr/share/dict/words";
  if (existsSync(wordList)) {
    for (const w of readFileSync(wordList, "utf8").split("\n")) if (w) dictionary.add(w.toLowerCase());
  }
  return {
    known: (w) => counts.has(w.toLowerCase()) || dictionary.has(w.toLowerCase()),
    inWordList: (w) => dictionary.has(w.toLowerCase()),
    count: (w) => counts.get(w.toLowerCase()) ?? 0,
    pairCount: (a, b) => pairs.get(`${a.toLowerCase()} ${b.toLowerCase()}`) ?? 0,
  };
}

export function toParagraphs(lines: CleanLine[], vocabulary: Vocabulary, scanned = false): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const line of lines) {
    const current = paragraphs[paragraphs.length - 1];
    if (!current || line.startsParagraph) paragraphs.push({ page: line.page, text: line.text });
    else current.text = joinLines(current.text, line.text, vocabulary, scanned);
  }
  if (scanned) {
    for (const p of paragraphs) p.text = p.text.replace(/(?<!\p{L})\p{Ll}+(?!\p{L})/gu, (w) => splitRunTogether(w, vocabulary));
  }
  return paragraphs;
}

// Words used at least this often in the sources count as common.
const COMMON = 20;

// The only words this short that a run-together word is split into. Others
// in the word list ("re", "er") are common only as the ends of "we're" or
// "I'll" and would break real words apart.
const SHORT_WORDS = new Set(
  "a i am an as at be by do go he if in is it me my no of on or so to up us we".split(" "),
);

// Endings that make a word-list word into another real word: "returns",
// "richer", "begetting", "statesmen", "cities".
// Each is tried on its own, so "lifetimes" is checked as "lifetime" as well
// as "lifetim".
const ENDINGS: [RegExp, string][] = [
  ...["s", "es", "ed", "d", "er", "ers", "est", "ing", "ings", "ly", "ness", "ment", "ments"].map(
    (e): [RegExp, string] => [new RegExp(`${e}$`), ""],
  ),
  [/(\p{L})\1(?:ed|er|est|ing)$/u, "$1"], // doubled final letter: "begetting"
  [/(?:ies|ied|ier|iest|ily)$/, "y"],
  [/men$/, "man"],
];

// In the word list, as it is or with one of the endings above.
function isListedWord(word: string, vocabulary: Vocabulary): boolean {
  if (vocabulary.inWordList(word)) return true;
  return ENDINGS.some(([ending, stem]) => {
    const base = word.replace(ending, stem);
    return base !== word && base.length > 2 && vocabulary.inWordList(base);
  });
}

// The scan sometimes misses the space between words: "aboutjust",
// "doingnothingwrong". A word that isn't a listed word and hardly ever
// appears is split into two or three common words, if it can be. Requiring
// every part to be common leaves words the list lacks, such as "programme"
// or "jewellery", alone.
function splitRunTogether(word: string, vocabulary: Vocabulary): string {
  if (word.length < 4 || vocabulary.count(word) > 2 || isListedWord(word, vocabulary)) return word;
  const common = (w: string) =>
    (w.length > 2 || SHORT_WORDS.has(w)) &&
    vocabulary.inWordList(w) &&
    vocabulary.count(w) >= COMMON;
  // Of the splits into common words, the one whose rarest part is most used.
  let best: { parts: string[]; score: number } | null = null;
  const tryParts = (parts: string[]) => {
    if (!parts.every(common)) return;
    const score = Math.min(...parts.map((p) => vocabulary.count(p)));
    if (!best || score > best.score) best = { parts, score };
  };
  for (let i = 1; i < word.length; i++) {
    tryParts([word.slice(0, i), word.slice(i)]);
  }
  if (!best) {
    for (let i = 1; i < word.length - 1; i++) {
      for (let j = i + 1; j < word.length; j++) {
        tryParts([word.slice(0, i), word.slice(i, j), word.slice(j)]);
      }
    }
  }
  return best ? (best as { parts: string[] }).parts.join(" ") : word;
}

// Joins the next line onto the text so far, mending a word that the line
// break split:
// - "conclu-" + "sions" becomes "conclusions", but "self-" + "sufficiency"
//   stays "self-sufficiency", since "selfsufficiency" isn't a word.
// - In a scan that lost the hyphens, "horse" + "manship" becomes
//   "horsemanship", and "what" + "ever" becomes "whatever" (the sources
//   say "whatever" more often than "what ever"), while "the" + "rest"
//   stays "the rest".
function joinLines(text: string, next: string, vocabulary: Vocabulary, scanned: boolean): string {
  const { known } = vocabulary;
  const head = /(\p{L}+)(-?)$/u.exec(text);
  const tail = /^(\p{Ll}+)/u.exec(next);
  if (!head || !tail) return `${text} ${next}`;
  const [, before, hyphen] = head;
  const after = tail[1];
  const joined = before + after;

  if (hyphen) {
    // Keep the hyphen when both halves are words and joining them isn't.
    const keep = !known(joined) && known(before) && known(after);
    return keep ? text + next : text.slice(0, -1) + next;
  }
  if (scanned && known(joined)) {
    const bothWords = known(before) && known(after);
    const joinedMoreCommon = vocabulary.count(joined) > vocabulary.pairCount(before, after);
    if (!bothWords || joinedMoreCommon) return text + next;
  }
  return `${text} ${next}`;
}
