import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';

serveStdio(() => {
  const server = new McpServer({ name: 'akira', version: '0.1.0' });

  server.registerTool(
    'akira_status',
    {
      description: 'Check whether the local Akira MCP server is ready.',
      inputSchema: z.strictObject({}),
      outputSchema: z.object({ status: z.literal('ready') }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => ({
      content: [{ type: 'text', text: 'Akira MCP server is ready.' }],
      structuredContent: { status: 'ready' },
    }),
  );

  return server;
}, { onerror: (error) => console.error(error) });
