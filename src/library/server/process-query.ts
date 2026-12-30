// Server-only code, like argue.ts. The RAG pipeline's Process step: before
// searching, Claude turns the player's question into what to search for.
//
//   "What are the perspectives of Plato, Aristotle, and Diogenes?"
//     → "What did Plato believe?"      (about Plato)
//     → "What did Aristotle believe?"  (about Aristotle)
//     → "What did Diogenes the Cynic believe?" (about Diogenes)
//     + note: "Taking 'Diogenes' to mean Diogenes the Cynic, not the biographer."
//
// It rewrites the question in the texts' own terms, splits a question about
// several people or topics into one search each, says which of the
// library's people each search is about (search.ts then favours their
// passages), and settles names that could mean more than one person.
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";

const MODEL = "claude-haiku-5-5"; // quick and cheap, like the scholar's essays
export const MAX_SUB_QUERIES = 4;

export type SubQuery = {
  query: string;
  people: string[]; // names from the library's list of people, if any
};

export type ProcessedQuery = {
  original: string;
  rewritten: string;
  subQueries: SubQuery[];
  note: string; // how an ambiguous name was read, or why processing was skipped; "" if nothing to say
  usedClaude: boolean;
};

// `people` is everyone the library has texts by or about (see peopleIn in
// search.ts): "Plato", "Aristotle", "Diogenes Laërtius", "Diogenes", "Thales"...
export async function processQuery(
  question: string,
  people: string[],
  apiKey: string | undefined,
): Promise<ProcessedQuery> {
  const asTyped = (note: string): ProcessedQuery => ({
    original: question,
    rewritten: question,
    subQueries: [{ query: question, people: [] }],
    note,
    usedClaude: false,
  });
  if (!apiKey) return asTyped("Searched for the question as typed: the server has no ANTHROPIC_API_KEY.");

  const format = jsonSchemaOutputFormat({
    type: "object",
    additionalProperties: false,
    required: ["rewritten", "sub_queries", "note"],
    properties: {
      rewritten: { type: "string" },
      sub_queries: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["query", "people"],
          properties: {
            query: { type: "string" },
            people: { type: "array", items: { type: "string", enum: people } },
          },
        },
      },
      note: { type: "string" },
    },
  });

  try {
    const client = new Anthropic({ apiKey });
    const msg = await client.messages.parse({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low", format },
      system: systemPrompt(people),
      messages: [{ role: "user", content: question }],
    });
    if (msg.stop_reason === "refusal") return asTyped("Searched for the question as typed.");
    const out = msg.parsed_output as {
      rewritten?: unknown;
      sub_queries?: { query?: unknown; people?: unknown }[];
      note?: unknown;
    } | null;

    const known = new Set(people);
    const subQueries = (out?.sub_queries ?? [])
      .map((s) => ({
        query: String(s.query ?? "").trim(),
        people: Array.isArray(s.people) ? s.people.map(String).filter((p) => known.has(p)) : [],
      }))
      .filter((s) => s.query)
      .slice(0, MAX_SUB_QUERIES);
    if (subQueries.length === 0) return asTyped("Searched for the question as typed.");

    return {
      original: question,
      rewritten: String(out?.rewritten ?? "").trim() || question,
      subQueries,
      note: String(out?.note ?? "").trim(),
      usedClaude: true,
    };
  } catch {
    // Claude being unreachable shouldn't stop the search itself.
    return asTyped("Searched for the question as typed: query processing failed.");
  }
}

function systemPrompt(people: string[]): string {
  return `You prepare a reader's question for a search engine over a small library of ancient Greek philosophy in English translation:
- Plato, The Republic (all ten books)
- Aristotle, Nicomachean Ethics (Book I only)
- Aristotle, On the Generation of Animals
- Diogenes Laërtius, The Lives and Opinions of Eminent Philosophers: a biography of each of the philosophers below, with their sayings and teachings

The search compares meaning, so each search should read like a plain question the texts answer, in their terms (for example "justice", "the soul", "the good", "virtue").

Return:
- rewritten: the reader's question restated clearly and completely.
- sub_queries: what to search for. When the question asks about several people or several separate topics, give one standalone search for each (at most ${MAX_SUB_QUERIES}), so each gets its own passages. Otherwise give just one. For each, list in "people" the people it is about, using only names from the list below, exactly as written; leave it empty when it is about no one in particular.
- note: one short sentence for the reader when you had to decide what an ambiguous name means; otherwise an empty string.

Names: "Diogenes" on its own almost always means Diogenes of Sinope, the Cynic philosopher (listed as "Diogenes"), not Diogenes Laërtius, who wrote the biographies. If the question is plainly about the biographer or his book, use "Diogenes Laërtius". Several philosophers share a name (for example Zeno): choose the one the question most likely means and say so in the note.

People in the library: ${people.join("; ")}.`;
}
