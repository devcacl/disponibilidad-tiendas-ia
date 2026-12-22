import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { POST } from "../app/api/mcp/route";

beforeEach(() => {
  delete process.env.MCP_PUBLIC;
  delete process.env.MCP_TOKEN;
});

// Real MCP client against the real route, without opening ports.
async function connect(token?: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://local/api/mcp"), {
      requestInit: token ? { headers: { authorization: `Bearer ${token}` } } : undefined,
      fetch: async (url, init) => (init?.method === "POST" ? POST(new Request(url, init)) : new Response(null, { status: 405 })),
    }),
  );
  return client;
}
const text = (r: unknown) => (r as { content: { text: string }[] }).content[0].text;

test("closed by default and with a wrong token", async () => {
  await assert.rejects(connect());
  process.env.MCP_TOKEN = "secret";
  await assert.rejects(connect("other"));
});

test("lists and runs the same tools as the chat", async () => {
  process.env.MCP_TOKEN = "secret";
  const c = await connect("secret");
  assert.ok((await c.listTools()).tools.some((t) => t.name === "total_orders"));
  assert.equal(JSON.parse(text(await c.callTool({ name: "total_orders", arguments: { city: "Bogota" } }))).total, 550);
});

test("rejects invalid arguments and does not execute proposals", async () => {
  process.env.MCP_PUBLIC = "true";
  const c = await connect();
  assert.equal((await c.callTool({ name: "total_orders", arguments: { city: "Cali" } })).isError, true);
  assert.match(text(await c.callTool({ name: "propose_alert", arguments: { city: "Medellin", threshold: 100 } })), /not executed/);
});
