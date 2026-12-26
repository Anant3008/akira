# Basic order example

The smallest Akira fixture: a local order API, a terminal query and an optional browser page. Start here to learn capture, verification and rendering without Docker or Kafka.

## Start the fixture

From the repository root, install and build Akira if needed, then start the server:

```sh
npm ci
npm run build
node examples/orders/orders.mjs
```

Keep that terminal running. The API and browser page are at `http://127.0.0.1:43137/`.

## Connect Akira

In another terminal:

```sh
node dist/cli.js init --harness codex \
  --project "$PWD/examples/orders" \
  --profile "$PWD/examples/orders/actions.json"
```

Run the printed registration command, open a new assistant session and ask it to demonstrate the order API and terminal workflow using the configured storyboard. The `get-order` and `show-order` actions produce HTTP and terminal evidence.

## Files to explore

| File | Purpose |
| --- | --- |
| [actions.json](actions.json) | Configured HTTP, terminal and browser actions with public fields |
| [storyboard.json](storyboard.json) | Checks for the API and terminal workflow |
| [browser-storyboard.json](browser-storyboard.json) | Checks for the optional browser interaction |
| [exploration.json](exploration.json) | Example source-derived project exploration |
| [orders.mjs](orders.mjs) | Fixture server and terminal entry point |
| [order-page.html](order-page.html) | Browser page |

For browser recording, install Playwright Chromium with `npx playwright install chromium` if needed, or set `AKIRA_CHROME_PATH` to an installed Chrome executable. Use `browser-storyboard.json` and `view-order`. Browser capture also requires FFmpeg with VP9 support and FFprobe.

Stop the fixture with Ctrl+C when finished. See [the example catalog](../README.md) for backend and mixed workflows.
