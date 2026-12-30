// The source texts Mathetes can search, and how to clean each one.
// Every PDF has its own noise (headers, footnotes, scanning errors), so
// the generic cleaning in clean.ts is tuned per book by the settings here.

export type Source = {
  id: string; // file name for the cleaned output, and the source's id in later steps
  file: string; // PDF inside old_source_texts/
  title: string;
  author: string;
  translator: string;

  // Where the work itself starts and ends, skipping front matter (title
  // pages, contents, an editor's introduction) and back matter (glossary,
  // index, licence). Pages count from 1. A line pattern starts or ends the
  // text at that line on that page; without one, at the page's edge.
  start: { page: number; line?: RegExp };
  end: { page: number; line?: RegExp };

  // Lines that are always noise for this book, such as running headers and
  // footers. Lines that are only a page number are dropped for every book.
  dropLines?: RegExp[];

  // Characters a PDF's font encodes wrongly, and what they should be.
  charMap?: Record<string, string>;

  // A scanned (OCR) book: words split across lines lost their hyphens
  // ("horse / manship"), and the margin's section letters are stuck to the
  // start of lines ("b refused to accept").
  scanned?: boolean;

  // The x of the text's left edge, in points, for a book where it is the same
  // on every page. Without it clean.ts works the edge out page by page, which
  // goes wrong on pages of short dialogue: most lines there are indented.
  leftEdge?: number;

  // Footnote references written in brackets in the text, such as "Magi,[1]".
  bracketNotes?: boolean;
};

export const SOURCES: Source[] = [
  {
    id: "aristotle-generation-of-animals",
    file: "-384_-322,_Aristoteles,_12_On_the_Generation_of_Animals,_EN.pdf",
    title: "On the Generation of Animals",
    author: "Aristotle",
    translator: "Arthur Platt",
    start: { page: 1, line: /^Book I$/ },
    end: { page: 89 },
  },
  {
    id: "aristotle-nicomachean-ethics-book-1",
    file: "nicomachean-ethics-chase.pdf",
    title: "Nicomachean Ethics (Book I)",
    author: "Aristotle",
    translator: "D. P. Chase",
    // Book I only: after the editor's introduction, and up to Book II, which
    // starts on page 25.
    start: { page: 14, line: /^BOOK I$/ },
    end: { page: 24 },
    leftEdge: 33.7,
    bracketNotes: true,
  },
  {
    id: "plato-republic",
    file: "republic-jowett.pdf",
    title: "The Republic",
    author: "Plato",
    translator: "Benjamin Jowett",
    // Book I to the end of Book X, skipping Jowett's long introduction (it
    // retells each book, so searches would find it instead of Plato) and
    // Project Gutenberg's notes and licence.
    start: { page: 103, line: /^BOOK I\.$/ },
    end: { page: 282, line: /^Transcriber’s Notes$/ },
    leftEdge: 33.7,
  },
  {
    id: "diogenes-laertius-lives",
    file: "The Lives and Opinions of Eminent Philosophers _ Project Gutenberg.pdf",
    title: "The Lives and Opinions of Eminent Philosophers",
    author: "Diogenes Laërtius",
    translator: "C. D. Yonge",
    // From Book I to the translator's footnotes, skipping Project
    // Gutenberg's licence, the contents and the translator's preface.
    start: { page: 5, line: /^BOOK I\.$/ },
    end: { page: 237, line: /^FOOTNOTES$/ },
    dropLines: [
      // The browser's print header and footer on every page.
      /^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} .*Project Gutenberg$/,
      /^https:\/\/www\.gutenberg\.org\/\S+ \d+\/\d+$/,
      // The printed book's page numbers, such as "[23]" or "[vii]".
      /^\[[0-9ivxlc]+\]$/,
    ],
    bracketNotes: true,
  },
];
