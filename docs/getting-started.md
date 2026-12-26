# Getting started

Run these commands from the repository root. Akira runs locally alongside your project and connects to an existing assistant through MCP.

## Install and connect a harness

Requirements: Node.js 24 or later. Browser capture also needs Chrome or Playwright Chromium, `ffmpeg` with the `libvpx-vp9` encoder, and `ffprobe` available on `PATH`. Docker capture needs access to the local Docker socket.

From the Akira checkout:

```sh
npm ci
npm run build
node dist/cli.js doctor
node dist/cli.js init --harness codex
```

`doctor` checks the local prerequisites. `init` prints a command for you to review and run to register Akira with Codex. For Claude Code, use:

```sh
node dist/cli.js init --harness claude
```

Both CLI commands accept `--project`, `--data-dir`, `--profile`, and `--chrome`. For example, to configure the bundled order workflow profile:

```sh
node dist/cli.js init --harness codex --project "$PWD/examples/orders" --profile "$PWD/examples/orders/actions.json"
```

Start a new harness session after registration, then ask it to call `akira_status`.

### Install from a local npm package

From the checkout, run `npm ci` and `npm pack`. Packing builds the CLI and MCP server and creates `akira-edit-0.1.0.tgz`. Use its absolute path from the project you want to demonstrate:

```sh
npx --package /absolute/path/to/akira-edit-0.1.0.tgz akira doctor
npm install --global /absolute/path/to/akira-edit-0.1.0.tgz
akira init --harness codex
```

Use the installed `akira` command to generate the MCP registration. The registration points to the installed server, so it stays available after npm clears its temporary `npx` cache. The npm package is named `akira-edit` and the terminal command is `akira`. A public release will enable `npx akira-edit doctor` and `npm install --global akira-edit`.

The repository includes a Codex Director skill. Copy `harnesses/codex/skills/akira-demo/` to the target project's `.agents/skills/akira-demo/` to invoke the workflow as `$akira-demo`. Copy `harnesses/codex/agents/` to `.codex/agents/` if you want Codex to delegate stages to the Explorer, Producer, and Reviewer roles. Akira currently has no Claude-specific skill files.

## Run a bundled example

Start with the [basic order example](../examples/orders/README.md), which does not require Docker or Kafka for its HTTP and terminal workflow. For the mixed browser/backend film, follow [Order desk](../examples/order-desk/README.md). Browse the [example catalog](../examples/README.md) for other workflows.

[Back to documentation](README.md)
