import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "./server.mjs";

test("server lists its tools and answers list_models without keys", async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer().connect(a);
  const client = new Client({ name: "t", version: "1" });
  await client.connect(b);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["check_status", "higgsfield_generate", "list_models", "upload_file", "vivix_generate"]);
  const r = await client.callTool({ name: "list_models", arguments: {} });
  assert.match(r.content[0].text, /vivix-w1.2/);
  const e = await client.callTool({ name: "vivix_generate", arguments: { prompt: "x" } });
  assert.equal(e.isError, true);
  assert.match(e.content[0].text, /VIVIX_API_KEY is not set/);
});
