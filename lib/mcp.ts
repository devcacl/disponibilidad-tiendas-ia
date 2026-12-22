// The same tools as the chat, available to any MCP-compatible assistant.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import type { Tool } from "./agent";

export function createMcpServer(tools: Record<string, Tool>, dataContext: string) {
  const server = new McpServer({ name: "data-assistant", version: "1.0.0" }, { instructions: dataContext });
  for (const [name, t] of Object.entries(tools)) {
    server.registerTool(
      name,
      {
        description: t.kind === "proposal" ? `${t.description} It only prepares the proposal: nothing is executed.` : t.description,
        inputSchema: t.input as z.ZodObject,
        // No tool writes: proposals are returned, not stored.
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
      async (args: unknown) => {
        const start = Date.now();
        try {
          const r = (await t.run(args)) ?? null;
          const output = t.kind === "proposal" ? { proposal: r, status: "not executed, requires approval" } : r;
          console.log(JSON.stringify({ event: "mcp", tool: name, ok: true, ms: Date.now() - start }));
          return { content: [{ type: "text" as const, text: JSON.stringify(output) }] };
        } catch (e) {
          console.error(JSON.stringify({ event: "mcp", tool: name, ok: false, error: e instanceof Error ? e.name : "error" }));
          return { isError: true, content: [{ type: "text" as const, text: "Could not look up that data." }] };
        }
      },
    );
  }
  return server;
}
