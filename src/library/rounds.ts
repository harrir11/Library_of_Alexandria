// Each round is one question plus the scrolls the player may choose from.
// Add more rounds to this list later; the game currently plays the first one.

export type Round = {
  id: string;
  question: string;
  scrollIds: string[]; // must match ids in scrolls.ts
};

export const ROUNDS: Round[] = [
  {
    id: "meaning-of-life",
    question: "What is the meaning of life?",
    scrollIds: ["scroll-571", "scroll-424", "scroll-882"],
  },
];

export const ROUNDS_BY_ID: Record<string, Round> = Object.fromEntries(
  ROUNDS.map((r) => [r.id, r]),
);
