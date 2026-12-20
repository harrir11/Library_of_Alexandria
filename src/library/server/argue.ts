// Server-only code. Never import this from a React component: it talks to the
// model with your API key. It's used by api/argue.ts (deployed) and by the
// dev middleware in vite.config.ts (local `npm run dev`).
//
// The browser sends only a round ID and scroll IDs. The question and scroll
// text are looked up here, so nobody can use your endpoint as a free chatbot.
import Anthropic from "@anthropic-ai/sdk";
import { SCROLLS_BY_ID } from "../scrolls.js";
import { ROUNDS_BY_ID } from "../rounds.js";
import { buildPrompt, MAX_SCROLLS, SYSTEM_PROMPT } from "../prompt.js";

const MODEL = "claude-haiku-5-5"; // fast and cheap; fine for short arguments
// Haiku 5.5 thinks before answering, and thinking counts toward this cap,
// so leave room beyond the ~200-word essay.
const MAX_TOKENS = 4000;

export type ArgueResult = {
  status: number;
  body: { text?: string; error?: string };
};

export async function argue(input: unknown, apiKey: string | undefined): Promise<ArgueResult> {
  if (!apiKey) {
    return { status: 500, body: { error: "The server has no ANTHROPIC_API_KEY set." } };
  }

  const { roundId, scrollIds } = (input ?? {}) as { roundId?: unknown; scrollIds?: unknown };

  const round = ROUNDS_BY_ID[String(roundId)];
  if (!round) {
    return { status: 400, body: { error: "Unknown round." } };
  }

  if (!Array.isArray(scrollIds) || scrollIds.length === 0) {
    return { status: 400, body: { error: "Choose at least one scroll." } };
  }
  const ids = [...new Set(scrollIds.map(String))];
  if (ids.length > MAX_SCROLLS) {
    return { status: 400, body: { error: `Choose at most ${MAX_SCROLLS} scrolls.` } };
  }
  if (ids.some((id) => !round.scrollIds.includes(id) || !SCROLLS_BY_ID[id])) {
    return { status: 400, body: { error: "That scroll isn't on this shelf." } };
  }
  const selected = ids.map((id) => SCROLLS_BY_ID[id]);

  try {
    const client = new Anthropic({ apiKey });
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: "low" }, // a short essay needs little thinking
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildPrompt(selected, round.question, round.realScrollIds) }],
    });
    if (msg.stop_reason === "refusal") {
      return { status: 200, body: { text: "The scholar refuses to write about these scrolls." } };
    }
    const text = msg.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    return { status: 200, body: { text } };
  } catch (err) {
    console.error("[argue] model call failed:", err);
    return { status: 502, body: { error: "The scholar could not be reached. Try again." } };
  }
}
