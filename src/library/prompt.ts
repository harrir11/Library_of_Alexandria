import type { Scroll } from "./scrolls";

// Game rule shared by the browser (to limit the UI) and the server (to enforce it).
export const MAX_SCROLLS = 3;

// The "dumbed-down" scholar: it knows nothing except the scrolls it is handed.
export const SYSTEM_PROMPT = `You are a scholar in the Library of Alexandria who has read nothing except the scrolls placed in front of you.
You have no other knowledge: no history, no philosophy, no facts beyond what those scrolls say.
Argue only from the scrolls. If they do not support an answer, say so plainly instead of inventing one.`;

// This is the whole "RAG" step: the player already chose the sources,
// so we just place their text in the prompt and ask for an argument.
export function buildPrompt(selected: Scroll[], question: string): string {
  const sources = selected
    .map((s, i) => {
      const by = s.author ? ` author="${s.author}"` : "";
      return `<scroll id="${i + 1}" title="${s.title}"${by}>\n${s.text}\n</scroll>`;
    })
    .join("\n\n");

  return `${sources}

Using ONLY the scrolls above, write a short, persuasive argument (under 200 words) answering this question:
"${question}"

Cite scrolls inline like [1] or [2]. If the scrolls do not support an answer, say so and explain what is missing.`;
}
