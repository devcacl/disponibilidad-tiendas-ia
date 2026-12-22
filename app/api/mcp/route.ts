// Stateless MCP server over HTTP. Closed until configured:
//   MCP_TOKEN=...      requires "Authorization: Bearer ..."
//   MCP_PUBLIC=true    opens it to anyone. Fictional data only.
import { createHash, timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp";
import { DATA_CONTEXT, tools } from "@/lib/tools";

const digest = (s: string) => createHash("sha256").update(s).digest();

function isAuthorized(req: Request): boolean {
  if (process.env.MCP_PUBLIC === "true") return true;
  const token = process.env.MCP_TOKEN?.trim();
  return Boolean(token) && timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${token}`));
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const server = createMcpServer(tools, DATA_CONTEXT);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}
