import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Runs the same /api/argue logic as the deployed function while you use
// `npm run dev`, so you don't need `vercel dev` locally.
// Reads ANTHROPIC_API_KEY from a .env file in the project root.
function argueDevApi(apiKey: string | undefined): Plugin {
  return {
    name: "loa-argue-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/argue", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(body));
        };
        if (req.method !== "POST") return send(405, { error: "Use POST." });

        let raw = "";
        for await (const chunk of req) raw += chunk;
        let input: unknown;
        try {
          input = JSON.parse(raw || "{}");
        } catch {
          return send(400, { error: "Invalid JSON." });
        }

        const mod = await server.ssrLoadModule("/src/library/server/argue.ts");
        const result = await mod.argue(input, apiKey);
        send(result.status, result.body);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), argueDevApi(env.ANTHROPIC_API_KEY)],
  };
});
