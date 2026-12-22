// Vercel serverless function: POST /api/search
// Set VOYAGE_API_KEY (and ANTHROPIC_API_KEY, which the Process step uses)
// in your Vercel project's Environment Variables.
// vercel.json bundles the search index (src/library/rag/) with this function.
import { search } from "../src/library/server/search.js";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST." });
  }
  const result = await search(req.body, {
    voyage: process.env.VOYAGE_API_KEY,
    anthropic: process.env.ANTHROPIC_API_KEY,
  });
  res.status(result.status).json(result.body);
}
