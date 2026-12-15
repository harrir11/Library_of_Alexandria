// Each round is one question plus the scrolls the player may choose from.
// Add more rounds to this list later; the game currently plays the first one.

export type Round = {
  id: string;
  question: string;
  scrollIds: string[]; // must match ids in scrolls.ts
  // The scrolls the scholar hands over in the opening dialog. The player
  // finds the rest of scrollIds by following "source: scroll N" links.
  startScrollIds: string[];
  // Answer key: the scrolls that are good sources. The round is solved when
  // the scrolls marked REAL are exactly this list (FAKE marks don't count).
  realScrollIds: string[];
};

export const ROUNDS: Round[] = [
  {
    id: "meaning-of-life",
    question: "What were the perspectives of Plato, Aristotle, and Diogenes?",
    scrollIds: [
      "scroll-1", "scroll-2", "scroll-3", "scroll-4", "scroll-5",
      "scroll-6", "scroll-7", "scroll-8", "scroll-9", "scroll-10",
    ],
    startScrollIds: ["scroll-1", "scroll-2", "scroll-3"],
    realScrollIds: ["scroll-5", "scroll-6", "scroll-8", "scroll-10"],
  },
];

export const ROUNDS_BY_ID: Record<string, Round> = Object.fromEntries(
  ROUNDS.map((r) => [r.id, r]),
);
