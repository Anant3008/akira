# Akira

Akira is a local MCP server for producing technical software demos from runtime evidence. It manages production sessions, captures predefined HTTP and terminal actions, verifies storyboard scenes, and exports the resulting video and evidence.

## Build and test

Use Node.js 24 or later.

```sh
npm ci
npm run build
```

## Set up Akira on this laptop

From a fresh checkout, install dependencies and build the CLI and MCP server:

```sh
npm ci
npm run build
node dist/cli.js doctor
node dist/cli.js init --harness codex
```

`doctor` checks the local prerequisites. `init` prints a Codex MCP registration command to review and run. Use `--harness claude` for Claude Code. Both commands accept `--project`, `--data-dir`, `--profile`, and `--chrome` to set the project and local capture configuration. The project defaults to the current directory, and Akira's data defaults to `.akira` inside it. For example, add a profile with `--profile examples/orders/actions.json` to include it in the printed registration command.

The npm package is private while Akira is under development, so `npx akira` is not available yet. The `akira` executable is wired for a future npm release; until then, run it with `node dist/cli.js` from the checkout.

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

## Production sessions

A production session tracks one demo. Use `akira_create_session` with a `workflow` such as `Show what happens when an order is created`. Omit the field for a whole-project demo. The tool returns a session ID and a deadline. Sessions default to one hour, and the `timeoutSeconds` input accepts one second through 24 hours.

1. Pass the session ID and `EXPLORING` to `akira_advance_session`.
2. Use `akira_save_artifact` with the ID, a label, and a JSON object to save notes from exploration. Save only data suitable for local storage. Each artifact can be up to 256 KiB.
3. After restarting the server, use `akira_list_sessions` to find the ID, `akira_get_session` to see its phase and artifact IDs, and `akira_get_artifact` to read a saved document.

Akira follows `CREATED → EXPLORING → PLANNED → RECORDING → VERIFYING → EDITING → RENDERING → COMPLETED`. A session in `VERIFYING` can return to `RECORDING` to recapture missing evidence. Cancelling a session or reaching its deadline blocks further changes and preserves the last phase and saved documents. An interrupted session can continue after restart while its deadline is still open.

SQLite stores the session records in `.akira/sessions.sqlite`, and JSON artifacts live in `.akira/artifacts/`. These paths are relative to the server's working directory. Set `AKIRA_DATA_DIR` to an absolute directory in the MCP server's environment if the harness may launch it from different working directories.

## Capture an order demo

Start the fixture API from the Akira checkout:

```sh
node examples/orders/orders.mjs
```

In another terminal, register a demo server with the example capture profile:

```sh
codex mcp add akira-demo --env AKIRA_CAPTURE_PROFILE="$PWD/examples/orders/actions.json" \
  --env AKIRA_DATA_DIR="$PWD/.akira" -- node "$PWD/dist/server.js"
```

In a new harness session, ask it to demonstrate how the order service returns `demo-order` through its HTTP API and its CLI. Have it call `akira_create_session` with that workflow and advance to `EXPLORING`. Then ask it to:

1. Submit [the example storyboard](examples/orders/storyboard.json) using `akira_submit_storyboard`. Pass the returned `artifactId` to `akira_advance_session` with phase `PLANNED`, then advance to `RECORDING`.
2. Call `akira_list_capture_actions`, then run `akira_capture_http` with `get-order` and `akira_capture_terminal` with `show-order`. Both calls use the same session ID.
3. Advance to `VERIFYING` and call `akira_verify_storyboard` with both capture artifact IDs. Use `akira_get_artifact` to inspect the returned verification report.
4. For a complete or partial outcome, pass the verification report ID to `akira_advance_session` with phase `EDITING`. If the report is blocked, it preserves the failed checks and their available evidence. Return to `RECORDING` to capture again.

A capture profile is a trusted local JSON file that defines which actions the harness can select. HTTP actions default to GET and support a configured bodyless POST on a loopback endpoint. Neither follows redirects. Terminal actions run configured Node scripts directly, with fixed arguments and an empty inherited environment. Relative script paths resolve from the profile's directory. Use scripts you trust to finish without spawning background jobs.

Capture actions stop after five seconds or at the session deadline, whichever comes first, and cap captured input at 16 KiB per response or subprocess stream. The saved record includes HTTP status or process exit code, timing, and selected top-level JSON fields. The profile explicitly names public fields and lists accepted strings or permits a number or boolean for a named field. Unapproved fields, raw output, headers and stderr text are discarded. If a body or stdout is outside the supported JSON object format, its saved value is `null`.

## Storyboard checks

- A `value` check compares a planned expected value with an observed field. Omit `field` to compare the HTTP status or terminal exit code.
- A `shared_identifier` check compares identifiers from two captures. Declare stable identifiers in the profile's `identityFields` and include those fields in `publicFields`. Matching identifiers establish the relationship described by the check. Timing and scene titles do not establish causation.

A scene is eligible when all its checks pass. The verification report is `complete` if every scene is eligible, `partial` if some are eligible, and `blocked` if none are eligible. Each check includes the artifact references it evaluated and a reason if it failed. Optional `blockerNotes` let the harness record recovery attempts and next steps alongside the report. Capture evidence must come from Akira's capture tools. Sessions created before storyboard enforcement can return from `PLANNED`, `RECORDING`, or `VERIFYING` to `EXPLORING` to add a storyboard. Their earlier documents remain readable.

## Export the demo

From `EDITING`, have the harness call `akira_compose_demo` with the session ID. It returns the ID of the composition, which is the video timeline. Pass that ID as `compositionId` to `akira_render_demo` along with the session ID. The tool handles `RENDERING` and `COMPLETED` and returns the output directory. If rendering fails, retry the same composition ID while the session is still active. A retry after completion returns the published files.

Akira saves `demo.mp4`, `storyboard.json`, `evidence.json`, `composition.json`, and `captions.srt` together under `.akira/exports/` or the corresponding directory under `AKIRA_DATA_DIR`. Partial videos visibly identify themselves and contain only verified scenes. The evidence file retains the full verification report and the captures referenced by its checks, including evidence for failed checks.

The local renderer uses Remotion and its FFmpeg encoder to produce a 1280 × 720 H.264 video at 24 frames per second. This milestone supports silent exports of up to two minutes, with captions as a separate SRT file. Set `AKIRA_CHROME_PATH` in the MCP server environment to use an installed Chrome or Chromium binary. Otherwise Remotion can download a compatible browser on first use. Allow enough time for the harness tool call to finish. For example, set Codex's `tool_timeout_sec` for Akira to `240` for local rendering.

## Playwright browser capture

The order fixture also serves a real browser page at `http://127.0.0.1:43137/`. Install the Playwright browser with `npx playwright install chromium`. To use installed Chrome, set `AKIRA_CHROME_PATH` and run `npx playwright install ffmpeg`. The capture uses system `ffmpeg` with VP9 encoding and `ffprobe` to crop the clip and read its duration. Submit [the browser storyboard](examples/orders/browser-storyboard.json) and add `akira_capture_browser` with `view-order` to the recording steps.

`view-order` starts a Playwright screencast, clicks **Load order**, waits for the order details, then saves the recording. The profile fixes the page, region, click targets, text selectors, and optional CSS masks. The region must stay the same size and position in the same document during a recording. Capture uses a fresh browser context with same-origin GET requests, blocked service workers and WebSockets, and no redirect following. Use a trusted local demo page and mask private elements inside the selected region.

Browser evidence consists of a continuous recording of the approved region and selected observed text. Akira embeds the recording in the video and includes the browser clip under `media/`. Terminal, Docker, HTTP, and Kafka panels render their captured structured output. To run the live browser test, set `AKIRA_CHROME_PATH` to Chrome or Chromium when running `npm test`.

## Capture a distributed order workflow

After `npm ci` and `npm run build`, start the local example and register its separate capture profile:

```sh
docker compose -p akira-distributed -f examples/distributed-orders/compose.yaml up -d --build --wait
codex mcp add akira-distributed --env AKIRA_CAPTURE_PROFILE="$PWD/examples/distributed-orders/actions.json" \
  --env AKIRA_DATA_DIR="$PWD/.akira" -- node "$PWD/dist/server.js"
```

Ask the harness to use [the distributed storyboard](examples/distributed-orders/storyboard.json). In `RECORDING`, run the named `submit-order` HTTP action first, observe the `OrderCreated` event with `akira_capture_kafka`, then collect `inspect-worker`, `observe-worker-log`, and `observe-worker-events` with their corresponding `akira_capture_docker_*` tools. If the worker has yet to log the order, repeat the log capture. Verify all five artifacts together, then compose and render the eligible scenes.

- Docker actions read one configured container's state, recent structured logs, or retained lifecycle events. They use `/var/run/docker.sock` by default, with `AKIRA_DOCKER_SOCKET` available for another local socket. The process needs access to that socket. Lifecycle capture covers a configured lookback rather than a live subscription.
- Kafka observation starts a separate consumer group for one configured topic and searches its retained records during a bounded window. It disables automatic offset commits and disconnects after capture. This local adapter expects an unauthenticated broker advertising `127.0.0.1`. It records the matching public fields, topic, partition, and offset. Only a matching JSON message or log line supplies identifier evidence.
- The fixture uses `demo-run-001`. Use a fresh fixture stack for a fresh run, or update the order ID in all matching actions in the profile before retrying against a broker that already contains the example message. Capture can find matching retained records, so reuse of an ID does not prove a new run.

Stop and remove the example containers with `docker compose -p akira-distributed -f examples/distributed-orders/compose.yaml down -v` when finished with this disposable demo stack.

## Whole-project demos and Codex subagents

Register Akira with `AKIRA_PROJECT_ROOT` set to the absolute path of the trusted repository to explore. It defaults to the server's working directory. The capture profile still supplies the executable workflows. For a whole-project demo, omit `workflow` when creating a session.

1. In `EXPLORING`, call `akira_inspect_repository`. It inventories relevant files and reads Docker Compose service names and `depends_on` relationships. It skips hidden paths and symlinks and reports when its scan limits were reached. The inventory is static evidence.
2. Submit the source-cited components, relationships, and candidate workflows with `akira_submit_exploration`. Select workflows based on the audience, requested duration, prominence in the project, and available capture actions. An exploration with no capturable representative workflow can be saved before stopping.
3. Give `akira_submit_storyboard` the final `explorationId` and give each runtime scene its selected `workflowId`. Akira checks that every selected workflow has a scene, that scenes use actions assigned to their workflows, and that the architecture overview and scenes fit the time budget.
4. Capture and verify as usual. The export prepends an architecture overview labeled as inferred from repository analysis, and `evidence.json` preserves the inventory and exploration alongside verified runtime evidence.

If a selected workflow is blocked, a whole-project session can return from `VERIFYING` to `EXPLORING` to select a substitute and submit a new storyboard. Capture new evidence for that storyboard. A `coverageGap` in `akira_verify_storyboard` labels the outcome partial when a core capability remains unverified and the available scenes leave the project coverage incomplete.

For a small reproducible example, run the order fixture with `AKIRA_PROJECT_ROOT` pointing at `examples/orders/`. Submit [its exploration](examples/orders/exploration.json) and reuse [its storyboard](examples/orders/storyboard.json) with the returned `explorationId` and `workflowId: "read-order"` on both scenes.

For Codex, place the [three role files](harnesses/codex/agents/) in the target project's `.codex/agents/` and the [Director skill](harnesses/codex/skills/akira-demo/) in its `.agents/skills/akira-demo/`. Register Akira in the parent harness session so that subagents can access it. In a trusted project, ask Codex to use `$akira-demo` and delegate to `akira-explorer`, `akira-producer`, and `akira-reviewer`. The parent stays responsible for stage changes and rendering. The roles hand off session and artifact IDs through the shared Akira server. The skill also describes the same workflow for a single agent.
