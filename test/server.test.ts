import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, test } from 'vitest';

const serverPath = fileURLToPath(new URL('../dist/server.js', import.meta.url));

test('discovers Akira and calls its status tool over stdio', async () => {
  const client = new Client({ name: 'akira-test', version: '0.1.0' });

  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
    }));

    expect(client.getServerVersion()?.name).toBe('akira');
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toContain('akira_status');

    const result = await client.callTool({ name: 'akira_status', arguments: {} });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual({ status: 'ready' });
    expect(result.content).toContainEqual({ type: 'text', text: 'Akira MCP server is ready.' });
  } finally {
    await client.close();
  }
});
