import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { registerSessionTools } from './session-tools.js';

serveStdio(() => {
  const server = new McpServer({ name: 'akira', version: '0.1.0' }, {
    instructions: 'For a demo request, compose and render after a complete or partial verification report. ' +
      'Label partial results and explain what failed, what was tried, and how to resume. ' +
      'When verification is blocked, preserve the session and report the blocker. ' +
      'Keep a focused demo within its requested workflow.',
  });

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

  registerSessionTools(server);
  return server;
}, { onerror: (error) => console.error(error) });
