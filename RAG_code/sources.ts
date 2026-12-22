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
    file: "99036947.pdf",
    title: "Nicomachean Ethics (Book I)",
    author: "Aristotle",
    translator: "Roger Crisp",
    start: { page: 4 },
    end: { page: 23 },
    // Running headers: "Nicomachean Ethics" on odd pages, "Book I" on even.
    dropLines: [/^Nicomachean Ethics$/, /^Book I$/],
    // This PDF's font puts "Æ" for the "fi" ligature, "Ø" for "fl" and
    // "±" for the en dash ("inÆnite", "conØict", "1961±").
    charMap: { "Æ": "fi", "Ø": "fl", "±": "–" },
  },
  {
    id: "plato-republic",
    file: "Plato The Republic (Cambridge, Tom Griffith).pdf",
    title: "The Republic",
    author: "Plato",
    translator: "Tom Griffith",
    // Book 1 to the end of Book 10; the editor's introduction comes before
    // it and the glossary and index after.
    start: { page: 49, line: /^Book I/ },
    end: { page: 389 },
    dropLines: [
      /The Republic$/, // running header: "Socrates, Glaucon The Republic"
      /^Book \S+ \S+\s*[-–—~]/, // running header: "Book 1 335c-336e Polemarchus, Socrates"
      // Running header with the speakers only, when the scan lost the rest.
      /^(?:(?:Socrates|Glaucon|Adeimantus|Polemarchus|Thrasymachus|Cephalus|Cleitophon)(?:,\s*|\s*$))+$/,
    ],
    scanned: true,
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
