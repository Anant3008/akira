# Akira

Akira is a local MCP server for producing technical software demos from runtime evidence. The initial local server exposes a connection check for MCP clients.

## Build and test

Use Node.js 24 or later.

```sh
npm ci
npm run build
```

`npm test` builds the server and runs the stdio integration test.

## Connect a harness

From the Akira checkout, register the built server with Codex:

```sh
codex mcp add akira -- node "$PWD/dist/server.js"
```

For Claude Code, use:

```sh
claude mcp add --transport stdio akira -- node "$PWD/dist/server.js"
```

Open the harness and ask it to call `akira_status`. The tool returns `Akira MCP server is ready.`

The harness starts Node and exchanges MCP messages with Akira over standard input and output. Launch `node` directly so stdout carries only MCP messages.
