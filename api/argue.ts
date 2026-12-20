// Vercel serverless function: POST /api/argue
// Set ANTHROPIC_API_KEY in your Vercel project's Environment Variables.
import { argue } from "../src/library/server/argue.js";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST." });
  }
  const result = await argue(req.body, process.env.ANTHROPIC_API_KEY);
  res.status(result.status).json(result.body);
}
