# Library_of_Alexandria

An LLM/RAG game: find the right scrolls in the Library of Alexandria to win.

## Run it locally

You need [Node.js](https://nodejs.org) installed.

```
npm install
npm run dev
```

Then open the local address it prints (usually http://localhost:5173).

## To let the scholar argue, copy `.env.example` to `.env` and put your Anthropic API key in it. The dev server reads it and answers `/api/argue` for you.

How the AI part works

The player presses Play game, sees a round's question ("What were the perspectives of Plato, Aristotle, and Diogenes?"), and picks up to 3 scrolls. The browser sends only the round ID and scroll IDs to `/api/argue`. The server looks up the question and those scrolls' text, puts it in a prompt that says "argue only from these", and returns the model's answer. The API key never reaches the browser.

- `src/library/scrolls.ts`: the scrolls. Add yours here.
- `src/library/rounds.ts`: the rounds. Each has a question and the scrolls on its shelf.
- `src/library/prompt.ts`: the scholar's instructions and the max-scrolls limit.
- `src/library/server/argue.ts`: the server-side call to the model. Never import it from a component.
- `api/argue.ts`: the Vercel function that serves `/api/argue` when deployed. Set `ANTHROPIC_API_KEY` in the Vercel project's environment variables.

Project layout

- `src/library/` holds the whole game: `LibraryOfAlexandria.tsx` and its styles in `LibraryOfAlexandria.css`. Class names start with `loa-` so they won't clash with other styles.
- `src/App.tsx`, `src/main.tsx` and `src/index.css` are just a page for developing the game on its own.

## Moving it into the portfolio

Copy the `src/library` folder into the Skills_Portfolio `src` folder. Also copy `api/argue.ts` into the portfolio's `api` folder (fix its import path if `src/library` ends up somewhere else), add `@anthropic-ai/sdk` to its dependencies, and set `ANTHROPIC_API_KEY` on its host. Then render it where you want it:

```tsx
import LibraryOfAlexandria from "./library/LibraryOfAlexandria";

<LibraryOfAlexandria />
```

## The RAG pipeline ("See how it works")

After "Skip Timed Challenge", the story ends on the RAG steps and a "See how it works" page: the source PDFs on the left, and a search over all of them on the right. The pipeline that builds the search lives in `RAG_code/`:

```
npm run rag:clean   # Load + Clean: PDFs in old_source_texts/ → RAG_code/data/cleaned/
npm run rag:chunk   # Chunk: → RAG_code/data/chunks/
npm run rag:embed   # Embed with Voyage AI (needs VOYAGE_API_KEY) → RAG_code/data/embeddings/
npm run rag:store   # Store: → the search index in src/library/rag/
```

Each search runs through `/api/search` (`src/library/server/search.ts`): Claude processes the question into one search per person or topic (`process-query.ts`, needs `ANTHROPIC_API_KEY`), then Voyage embeds each one and the closest passages are returned. Set `VOYAGE_API_KEY` and `ANTHROPIC_API_KEY` in `.env` locally and in the Vercel project when deployed.

Two of the source PDFs are copyrighted translations and aren't in the repo: `old_source_texts/99036947.pdf` (Aristotle, *Nicomachean Ethics*, trans. Roger Crisp, Cambridge 2000) and `old_source_texts/Plato The Republic (Cambridge, Tom Griffith).pdf`. Add your own copies under those names before building, or swap in public-domain translations and rerun the pipeline.
