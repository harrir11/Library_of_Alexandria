import type { Scroll } from "./scrolls";

// Game rule shared by the browser (to limit the UI) and the server (to enforce it).
// High enough for every scroll on the shelf: the right answer needs four.
export const MAX_SCROLLS = 10;

// The scholar has read nothing but the scrolls the player marked REAL, and
// believes every word of them.
export const SYSTEM_PROMPT = `You are a pompous scholar in the Library of Alexandria. You have read nothing except the scrolls placed in front of you, and you believe every word of them completely.
Write plain text: no markdown, headings, bold or bullet points.`;

// In a wacky essay, the dubious parts are wrapped in this tag; the game
// shows them in red. Players have to work out which scroll caused them.
export const DUBIOUS_TAG = "dubious";

// Builds the essay request from the scrolls the player marked REAL.
// realIds is the round's answer key: with only good scrolls the essay is a
// sound answer; any fake scroll turns it into a confident, wacky ramble that
// still quotes the good scrolls accurately.
export function buildPrompt(selected: Scroll[], question: string, realIds: string[]): string {
  const sources = selected
    .map((s) => {
      const by = s.author ? ` author="${s.author}"` : "";
      return `<scroll title="${s.title}"${by}>\n${s.text}\n</scroll>`;
    })
    .join("\n\n");

  const good = selected.filter((s) => realIds.includes(s.id));
  const fake = selected.filter((s) => !realIds.includes(s.id));

  if (fake.length === 0) {
    return `${sources}

Using only the scrolls above, write an accurate, well-argued answer (under 200 words) to this question:
"${question}"

Quote the scrolls word for word where it helps, citing them inline by title, like [Scroll 5]. Do not add anything they do not say.`;
  }

  const rambles = [...new Set(fake.map((s) => s.ramble).filter(Boolean))];
  const quotes =
    good.length > 0
      ? `\n\nAlso work in accurate quotes from ${good.map((s) => s.title).join(", ")}, copied word for word from the scroll text, citing them inline by title, like [Scroll 5]. Never change or invent a quote; the wackiness comes from what you say around the quotes.`
      : "";

  return `${sources}

Answer this question (under 250 words):
"${question}"

Write a confident, rambling, wacky answer that treats every scroll above as completely true. Go wild with these:
${rambles.map((r) => `- ${r}`).join("\n")}${quotes}

Invent colourful, absurd details freely to embellish these claims (exact numbers, records, crowds, anecdotes); only quotes must be exact. Never hint that any scroll might be wrong or unreliable.

Wrap every dubious part in <${DUBIOUS_TAG}>...</${DUBIOUS_TAG}> tags: everything that comes from ${fake.map((s) => s.title).join(", ")} and every detail you invent. Leave accurate statements and quotes from the other scrolls outside the tags. Never cite ${fake.map((s) => s.title).join(", ")} by title or number; the reader must not be able to tell where the dubious parts came from.`;
}
