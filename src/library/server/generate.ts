/// <reference types="node" />
// Server-only code, like argue.ts. The last two steps of the RAG pipeline:
//
//  - Augment: the passages the search kept are put into Claude's prompt
//    beside the question, each as a "search result" block with a title
//    saying where it comes from. Each passage is split into a few sentences
//    per block, so a citation can point at the sentences it uses.
//  - Generate: Claude answers from those passages only, citing them. The
//    API returns the answer in pieces, each with the passages (and the exact
//    sentences) it cites.
import Anthropic from "@anthropic-ai/sdk";
import type { SearchHit } from "./search.js";

const MODEL = "claude-opus-5-5";
// Answering from a handful of given passages needs little deliberation.
const EFFORT = "low";
const MAX_TOKENS = 16000;
// Sentences per citable block of a passage.
const SENTENCES_PER_BLOCK = 2;

export type Passage = Omit<SearchHit, "score" | "similarityRank" | "rerankScore" | "subQuery">;

// The Augment step, as the page shows it: what Claude was given.
export type AugmentedPrompt = {
  model: string;
  system: string;
  passages: { n: number; id: string; title: string; text: string }[]; // n counts from 1
  question: string;
};

// One piece of the answer and the passages it cites.
export type AnswerPart = {
  text: string;
  citations: { n: number; id: string; citedText: string }[]; // n: the passage's number in the prompt
};

export type Generated = { augment: AugmentedPrompt; answer: AnswerPart[] };

const SYSTEM = `You are a librarian in the Library of Alexandria. A reader asked a question, and the library's search found the passages given with it, from English translations of Plato's Republic, Aristotle's Nicomachean Ethics (Book I) and On the Generation of Animals, and Diogenes Laërtius' Lives of the Eminent Philosophers.

Answer the question from those passages only, citing the passages you use. When the question asks about several people or ideas, give each its due. If the passages don't say enough to answer part of the question, say so plainly instead of filling the gap from general knowledge. Diogenes Laërtius often reports hearsay ("some say..."): when you draw on it, say that it is his account.

Write plain prose in two to four short paragraphs, under 300 words, with no headings, lists or markdown.`;

// Where a passage comes from, as Claude and the reader see it.
function titleOf(p: Passage): string {
  const where = [p.book, p.section].filter(Boolean).join(", ");
  const pages = p.pageStart === p.pageEnd ? `p. ${p.pageStart}` : `pp. ${p.pageStart}–${p.pageEnd}`;
  return `${p.author}, ${p.title}${where ? `, ${where}` : ""}, ${pages}`;
}

// A passage cut into blocks of a few sentences each.
function blocksOf(text: string): string[] {
  const sentences = text.replace(/\s+/g, " ").trim().match(/[^.!?;]+(?:[.!?;]+["'”’)]*|$)\s*/g) ?? [text];
  const blocks: string[] = [];
  for (let i = 0; i < sentences.length; i += SENTENCES_PER_BLOCK) {
    blocks.push(sentences.slice(i, i + SENTENCES_PER_BLOCK).join("").trim());
  }
  return blocks.filter(Boolean);
}

export async function generate(question: string, passages: Passage[], apiKey: string): Promise<Generated> {
  // Augment.
  const augment: AugmentedPrompt = {
    model: MODEL,
    system: SYSTEM,
    passages: passages.map((p, i) => ({ n: i + 1, id: p.id, title: titleOf(p), text: p.text })),
    question,
  };
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...passages.map(
      (p): Anthropic.Beta.BetaSearchResultBlockParam => ({
        type: "search_result",
        source: p.id,
        title: titleOf(p),
        content: blocksOf(p.text).map((text) => ({ type: "text", text })),
        citations: { enabled: true },
      }),
    ),
    { type: "text", text: question },
  ];

  // Generate. Streamed so a long answer can't hit a request timeout; the SDK
  // puts the whole message together. If Claude Opus 5.5 declines, the API
  // tries the request again on a fallback model it picks.
  const client = new Anthropic({ apiKey });
  const message = await client.beta.messages
    .stream({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content }],
    })
    .finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error("Claude declined to answer this question.");
  }

  const answer: AnswerPart[] = [];
  for (const block of message.content) {
    if (block.type !== "text") continue;
    const citations: AnswerPart["citations"] = [];
    for (const c of block.citations ?? []) {
      if (c.type !== "search_result_location") continue;
      const passage = augment.passages[c.search_result_index];
      if (passage) citations.push({ n: passage.n, id: passage.id, citedText: c.cited_text });
    }
    answer.push({ text: block.text, citations });
  }
  if (message.stop_reason === "max_tokens") {
    answer.push({ text: " [The answer was cut off.]", citations: [] });
  }
  return { augment, answer };
}
