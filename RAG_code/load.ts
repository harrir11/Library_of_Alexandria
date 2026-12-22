// Step 1, Load: reads a PDF into pages of text lines.
//
// A PDF stores text as pieces placed on the page, and not always in reading
// order: in On the Generation of Animals half a line can be stored pages of
// text away from the rest, and a drop-cap "W" apart from "ith regard...".
// So instead of trusting the stored order, the lines are rebuilt from where
// each piece sits on the page. Each line keeps its position and font size,
// which clean.ts uses to tell body text from margins, headers and footnotes.

import { readFile } from "node:fs/promises";
import { extractTextItems, getDocumentProxy } from "unpdf";

export type Piece = {
  text: string;
  x: number; // left edge, in points from the page's left
  xEnd: number; // right edge
  size: number; // font size
};

export type Line = {
  text: string;
  x: number; // left edge of the first piece
  xEnd: number; // right edge of the last piece
  y: number; // baseline, in points from the page's bottom (larger is higher up)
  size: number; // font size of most of the line's text
  pieces: Piece[];
};

export type Page = {
  number: number; // counted from 1
  lines: Line[]; // top to bottom
};

export async function loadPdf(path: string): Promise<Page[]> {
  const pdf = await getDocumentProxy(new Uint8Array(await readFile(path)));
  const { items } = await extractTextItems(pdf);
  return items.map((pageItems, i) => ({
    number: i + 1,
    lines: buildLines(
      pageItems
        .filter((item) => item.str.trim() !== "")
        .map((item) => ({
          text: item.str,
          x: item.x,
          xEnd: item.x + item.width,
          y: item.y,
          size: item.fontSize || item.height,
        })),
    ),
  }));
}

// Groups pieces whose baselines are close into one line, then orders the
// pieces of each line left to right.
function buildLines(pieces: (Piece & { y: number })[]): Line[] {
  const sorted = [...pieces].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: (Piece & { y: number })[][] = [];
  for (const piece of sorted) {
    const group = groups[groups.length - 1];
    // A raised footnote number sits a little above its line's baseline,
    // so "close" allows up to 40% of the font size.
    const tolerance = 0.4 * Math.max(piece.size, group?.[0].size ?? 0);
    if (group && Math.abs(group[0].y - piece.y) <= tolerance) group.push(piece);
    else groups.push([piece]);
  }
  return groups.map((group) => {
    const row = group.sort((a, b) => a.x - b.x);
    return {
      text: joinPieces(row),
      x: row[0].x,
      xEnd: Math.max(...row.map((p) => p.xEnd)),
      // The baseline of the line's largest piece (not a raised footnote number).
      y: row.reduce((a, b) => (b.size > a.size ? b : a)).y,
      size: mainSize(row),
      pieces: row.map(({ text, x, xEnd, size }) => ({ text, x, xEnd, size })),
    };
  });
}

// Joins a line's pieces, left to right, into its text. A gap between two
// pieces wider than a fifth of the font size is a space the PDF left out of
// the pieces themselves. (In the scanned Republic a few spaces are narrower
// than that and get lost, as in "whatyou".)
export function joinPieces(pieces: Piece[]): string {
  let text = "";
  let prevEnd = -Infinity;
  for (const piece of pieces) {
    const gap = piece.x - prevEnd > 0.2 * piece.size;
    if (text && gap && !/\s$/.test(text) && !/^\s/.test(piece.text)) text += " ";
    text += piece.text;
    prevEnd = piece.xEnd;
  }
  return text;
}

// The font size that most of the line's characters are set in.
function mainSize(pieces: Piece[]): number {
  const chars = new Map<number, number>();
  for (const p of pieces) {
    const size = Math.round(p.size * 10) / 10;
    chars.set(size, (chars.get(size) ?? 0) + p.text.length);
  }
  return [...chars].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
