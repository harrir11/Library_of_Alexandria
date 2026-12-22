import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Runs the same /api/argue and /api/search logic as the deployed functions
// while you use `npm run dev`, so you don't need `vercel dev` locally.
// Reads ANTHROPIC_API_KEY and VOYAGE_API_KEY from a .env file in the
// project root.
function devApi(
  route: string,
  modulePath: string,
  handler: string,
  keys: unknown, // passed to the handler as its second argument
): Plugin {
  return {
    name: `loa-dev-api${route.replace(/\//g, "-")}`,
    configureServer(server) {
      server.middlewares.use(route, async (req, res) => {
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

        const mod = await server.ssrLoadModule(modulePath);
        const result = await mod[handler](input, keys);
        send(result.status, result.body);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [
      react(),
      devApi("/api/argue", "/src/library/server/argue.ts", "argue", env.ANTHROPIC_API_KEY),
      devApi("/api/search", "/src/library/server/search.ts", "search", {
        voyage: env.VOYAGE_API_KEY,
        anthropic: env.ANTHROPIC_API_KEY,
      }),
    ],
  };
});
