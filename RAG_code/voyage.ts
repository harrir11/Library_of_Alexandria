// Calls Voyage AI's embeddings API (https://docs.voyageai.com/reference/embeddings-api).
// Used by step 4 (Embed) for the chunks, and later by Retrieve for the
// player's questions.

// The 4-series models share one embedding space, so chunks embedded with
// voyage-4-large can be searched with queries embedded by voyage-4 or the
// cheaper voyage-4-lite.
export const MODEL = "voyage-4-large";
export const DIMENSION = 1024; // the model's default; 256, 512 and 2048 also work

const URL = "https://api.voyageai.com/v1/embeddings";

// What Voyage allows in one request to voyage-4-large: 1,000 texts and
// 120,000 tokens. Tokens are estimated (see estimateTokens), so batches stay
// well under the real limit.
const MAX_TEXTS = 1000;
const MAX_BATCH_TOKENS = 80_000;

// "document" for the texts being searched, "query" for a search. Voyage puts a
// short instruction in front of each, which improves retrieval.
export type InputType = "document" | "query";

type EmbeddingsResponse = {
  data: { embedding: number[]; index: number }[];
  usage: { total_tokens: number };
};

// Embeds the texts, in as few requests as the limits allow. Returns one
// vector per text, in the same order, and the tokens Voyage billed.
export async function embed(
  texts: string[],
  inputType: InputType,
  onBatch?: (done: number, total: number) => void,
): Promise<{ embeddings: number[][]; tokens: number }> {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) throw new Error("VOYAGE_API_KEY is not set. Add it to .env (see .env.example).");

  const embeddings: number[][] = [];
  let tokens = 0;
  for (const batch of batches(texts)) {
    const response = await post(apiKey, {
      input: batch,
      model: MODEL,
      input_type: inputType,
      output_dimension: DIMENSION,
      // Fail rather than silently cut a text that is too long to embed.
      truncation: false,
    });
    const vectors = [...response.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (vectors.length !== batch.length) {
      throw new Error(`Voyage returned ${vectors.length} embeddings for ${batch.length} texts.`);
    }
    embeddings.push(...vectors);
    tokens += response.usage.total_tokens;
    onBatch?.(embeddings.length, texts.length);
  }
  return { embeddings, tokens };
}

// Splits the texts into consecutive batches within the request limits.
export function batches(texts: string[]): string[][] {
  const out: string[][] = [];
  let current: string[] = [];
  let tokens = 0;
  for (const text of texts) {
    const size = estimateTokens(text);
    if (current.length > 0 && (current.length >= MAX_TEXTS || tokens + size > MAX_BATCH_TOKENS)) {
      out.push(current);
      current = [];
      tokens = 0;
    }
    current.push(text);
    tokens += size;
  }
  if (current.length > 0) out.push(current);
  return out;
}

// A generous guess at a text's token count: English runs about 4 characters
// a token, and the Greek quoted in Diogenes runs fewer, so 3 leaves room.
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

// Sends one request, waiting and trying again when Voyage is busy or over
// its rate limit (429) or has a server error (5xx). Accounts without a
// payment method get only a few requests a minute, so the waits can be long.
async function post(apiKey: string, body: object): Promise<EmbeddingsResponse> {
  const maxAttempts = 6;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return (await res.json()) as EmbeddingsResponse;

    const retryable = res.status === 429 || res.status >= 500;
    const detail = await res.text();
    if (!retryable || attempt === maxAttempts) {
      throw new Error(`Voyage request failed (${res.status}): ${detail}`);
    }
    const retryAfter = Number(res.headers.get("retry-after"));
    const waitSeconds = retryAfter > 0 ? retryAfter : Math.min(60, 2 ** attempt * 2);
    console.log(`  Voyage returned ${res.status}; trying again in ${waitSeconds}s`);
    await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
  }
}
