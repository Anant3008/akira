# Akira

Akira is a local MCP server that turns software projects into evidence-based demo videos. It captures real behavior from applications and services, checks storyboard claims against that evidence, and renders an MP4 with supporting files.

Akira runs on the user's computer and works with an existing AI harness such as Codex or Claude Code. It does not provide a hosted service or its own model.

## What it can demonstrate

- A focused workflow or a whole-project overview with representative workflows.
- HTTP requests, Node.js terminal actions, Docker containers and logs, Kafka messages, and real browser recordings.
- Static repository analysis, labeled as inferred architecture, alongside runtime observations supported by captured evidence.
- A complete or clearly labeled partial video. Unsupported claims are omitted; if no scene is supported, Akira stops before rendering and preserves the session.

The local renderer exports MP4 videos of up to two minutes, with optional imported audio. Database inspection, cloud workers, automatic service startup, CI, and an npm release are not included yet.

## Frontend demo

[Watch the Loopline frontend product demo](docs/demos/2026-12-24-loopline-frontend-product-demo.mp4)

[![Loopline frontend demo poster](docs/demos/2026-12-24-loopline-frontend-product-demo.jpg)](docs/demos/2026-12-24-loopline-frontend-product-demo.mp4)

The 29-second demo shows scrolling, liking, publishing and messaging with a visible cursor, paced typing, camera moves and original audio. The [Loopline fixture](examples/loopline/README.md) includes its capture profile. [Demo history](docs/demo-history.md) records the changes and validation behind each published demo.

## Backend demo

[Watch the unified order desk demo](docs/demos/2026-12-25-order-desk-unified-cursor-demo.mp4)

[![Unified order desk demo poster](docs/demos/2026-12-25-order-desk-unified-cursor-demo.jpg)](docs/demos/2026-12-25-order-desk-unified-cursor-demo.mp4)

The 24-second film follows one recorded app action through its actual API response, matching Kafka event and worker log, then returns to the recorded fulfillment result. One cursor moves through the app and guided backend inspections in the app's light theme. See the [Order desk example](examples/order-desk/README.md) and [demo history](docs/demo-history.md).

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
node dist/cli.js init --harness codex --project "$PWD" --profile "$PWD/examples/orders/actions.json"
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

## Ask for a demo

In the connected harness, describe the demo you want:

```text
Use Akira to make a short demo showing how this project processes an order.
```

Mention a workflow to request a focused demo. Omit the workflow to request a whole-project demo. The harness creates a session, explores and plans, captures evidence, verifies it, then composes and renders the result. You can ask it to use `$akira-demo` in Codex when the skill is installed.

Akira's session phases are:

```text
CREATED → EXPLORING → PLANNED → RECORDING → VERIFYING → EDITING → RENDERING → COMPLETED
```

When verification finds missing evidence, the harness may return to `RECORDING` to recapture. For whole-project demos, it can return to `EXPLORING` to choose a substitute workflow. Focused demos stay within the requested workflow. Matching timestamps do not establish causation; cross-service claims need a shared identifier defined in the storyboard.

During `EDITING`, omit `direction` to use automatic visual direction. New browser captures save computed colors and font families from the approved app region. Akira uses the first verified browser theme, shares it with backend scenes, and selects product playback or a protocol-specific evidence surface from the verified sources. Generated backend shots include labeled guided inspection gestures. Existing captures without theme metadata use the default palette. Whole-project architecture overviews remain visible. Explicit `direction` retains manual styling, and explicit scene shot plans replace generated shot layouts.

During `EDITING`, pass an `editPlan` to `akira_compose_demo` to direct verified scenes. Shots select check indexes, focal artifacts, duration and motion. Use `direction.style: "product"` for a product demo with large browser footage, project-specific colors and typography, overlapping entrances and optional source architecture. Existing evidence layouts remain available. `direction.fitRecordedDuration` fits unedited product scenes to their recordings with a short result hold. Explicit shot plans fill the original planned scene duration.

Product shots support `title`, `subtitle`, `mediaStartSeconds`, `camera` keyframes (`timeSeconds`, normalized `x`/`y`, `zoom` from 1 to 2.2), and `layers`. Text, shape and verified media layers have normalized placement, timing and optional animated placement. Media layers reference selected evidence IDs. Trims preserve the action before its result. Result captions remain tied to recorded observations. `direction` supplies theme colors, fonts and optional opening/closing editorial copy. Preview warns about missed results, unreadable captions and frozen browser tails.

Browser capture records a visible cursor with eased movement, click feedback, progressive typing and smooth scrolling. A configured action can contain up to 32 steps in one browser context, supporting a connected user journey. Separate actions start separate contexts. Recordings are bounded to 60 seconds and 64 MiB, with a 90-second capture timeout. Existing origin, region and masking checks continue to apply.

For audio, generate an original soundtrack or effects through Sound, or use files supplied by the user. Import a local WAV with `akira_import_audio` during EDITING. Reference its artifact ID in `direction.audio` with a volume, and optionally place `direction.effects` at recorded event times. Audio and captured media are included in the export. The renderer does not generate music.

Call `akira_preview_demo` during `EDITING` to review up to eight rendered frames and timing warnings. The returned candidate frame indexes let the harness inspect additional shots or transition moments. It can submit a revised composition and preview it again before starting the final render. The Codex Director skill includes the creative brief and review loop.

## Edit a demo conversationally

Ask the connected assistant to shorten a scene, focus the camera, change the theme, resize a static app context window or lower the soundtrack. `akira_edit_demo` applies validated changes to an existing composition and saves a new revision with its parent and request. Preview before rendering, and return to the parent to undo. See [natural-language editing](docs/natural-language-editing.md) for supported operations and limits.

## Tell a backend experiment story

Define the engineering question, bounded workload, intervention, success criteria and limitations in an experiment storyboard. Evidence-linked beats follow baseline → intervention → observation → outcome. Verification distinguishes supported criteria, failed observations and missing evidence, and retains actual numeric values with declared units and collection windows. See [backend experiments](docs/backend-experiments.md) and the [async handoff storyboard](examples/distributed-orders/experiment-storyboard.json). Existing capture tools execute configured actions; the plan does not generate a benchmark or run an intervention itself.

## Backend presentation

Use `direction.style: "system"` to present verified backend behavior with a persistent component map and source-specific work surfaces. HTTP shots show the captured request method/path and response. Kafka shots show the matching record, partition and offset. Docker shots show observed container state, filtered structured logs and recorded lifecycle events. Terminal shots show the captured output and exit code.

Use `direction.system.services` to group configured actions under source-derived labels. Each entry has `id`, `label` and `actions`. Actions of different source types cannot be assigned to one service. The optional system palette supplies `background`, `surface`, `foreground`, `muted`, `api`, `kafka`, `docker` and `terminal` colors.

Direct attention with `focusArtifactId`, `title` and `subtitle` on `layout: "system"` shots. Separate Docker state, log and lifecycle shots when each deserves attention. A product composition may include system shots alongside recorded browser shots.

The composition preserves protocol metadata, source timestamps and capture observation times. Events come from verified captures. Cross-component links require a passed shared-identifier check and matching captured identifiers. The video labels its timing as editorial replay. Correlation markers do not measure packet transit or establish causation, and state snapshots do not imply lifecycle transitions. Preview candidates include event and correlation boundaries, and result captions wait for their corresponding replay event.

For expressive layouts, add a shot `stage` containing browser footage, persistent evidence surfaces, captured fields, service nodes, connectors, text and shapes. Entities support editable geometry, stacking and transform keyframes. Stable IDs morph between shots, and camera keyframes change the framing. The map can be compact, full or hidden. Field values stay bound to captured evidence, with verified identifier correlations required for source changes. One presentation cursor can continue from recorded browser movement into guided inspection points. See the [backend editing guide](docs/backend-editing.md), [Order desk example](examples/order-desk/README.md) and [distributed example](examples/distributed-orders/expressive-edit.mjs).

## Try the order example

Build Akira first, then start the local fixture API in one terminal:

```sh
node examples/orders/orders.mjs
```

In another terminal, register Akira with the example capture profile:

```sh
codex mcp add akira-demo --env AKIRA_CAPTURE_PROFILE="$PWD/examples/orders/actions.json" \
  --env AKIRA_PROJECT_ROOT="$PWD/examples/orders" --env AKIRA_DATA_DIR="$PWD/.akira" \
  -- node "$PWD/dist/server.js"
```

Start a new Codex session and ask it to demonstrate the order API and CLI workflow using Akira. The example profile provides the `get-order` HTTP and `show-order` terminal actions. The harness should submit `examples/orders/storyboard.json`, capture both actions, verify their evidence, and render the video.

For a real browser recording, install Playwright Chromium if needed:

```sh
npx playwright install chromium
```

The fixture page is served at `http://127.0.0.1:43137/`. Ask the harness to use `examples/orders/browser-storyboard.json` and the `view-order` action. Browser capture also needs system FFmpeg with VP9 support and `ffprobe` on `PATH`; `doctor --profile examples/orders/actions.json` reports those requirements.

## Try the distributed example

This example uses Docker Compose, Kafka, and a worker service. Start the stack and register its profile:

```sh
docker compose -p akira-distributed -f examples/distributed-orders/compose.yaml up -d --build --wait
codex mcp add akira-distributed --env AKIRA_CAPTURE_PROFILE="$PWD/examples/distributed-orders/actions.json" \
  --env AKIRA_PROJECT_ROOT="$PWD/examples/distributed-orders" --env AKIRA_DATA_DIR="$PWD/.akira" \
  -- node "$PWD/dist/server.js"
```

In a new Codex session, ask Akira to demonstrate the distributed order workflow using `examples/distributed-orders/storyboard.json`. The harness submits the order, captures its Kafka event and worker state/logs, verifies the evidence, then renders.

The fixture uses the ID `demo-run-001`. Use a fresh stack for each run, or change the ID consistently in the profile if Kafka already retains an earlier message. When finished, remove this disposable stack with:

```sh
docker compose -p akira-distributed -f examples/distributed-orders/compose.yaml down -v
```

## Recovery and retries

Capture tools persist an operation key before executing. Repeating a completed operation returns its artifact; an unknown outcome blocks automatic replay. Render retries use saved evidence, ownership leases and completed-export checkpoints. `akira_get_recovery_state` shows persisted progress, and `akira_resume_session` explicitly extends a timed-out session. See [crash recovery](docs/crash-recovery.md) for safe retry and intentional recapture examples.

## Evidence and local limits

Capture profiles are trusted local JSON files that define the actions the harness may run. HTTP actions target loopback URLs and do not follow redirects. Terminal actions execute configured Node scripts with fixed arguments and an empty inherited environment. Profiles explicitly allow which JSON fields may be saved; raw bodies, headers, and stderr text are discarded. Capture has per-action time and output limits.

Kafka capture uses a temporary consumer group, disables automatic offset commits, and disconnects after a bounded observation window. The current Kafka adapter expects a local unauthenticated broker advertising `127.0.0.1`. Docker capture reads configured container state, recent logs, and retained lifecycle events through the local socket.

Evidence is saved under the configured Akira data directory. With the defaults from `akira init`, the export is under `<project>/.akira/exports/<session-id>/<composition-id>/` and contains:

- `demo.mp4`
- `storyboard.json`
- `evidence.json`
- `composition.json`
- `captions.srt`
- `media/` when a scene includes captured browser media

The `akira_render_demo` response returns the exact export directory. Session records and JSON artifacts are stored alongside exports under `.akira/sessions.sqlite` and `.akira/artifacts/`.

## Development

```sh
npm test
```

This builds the TypeScript project and runs the Vitest suite. Browser capture tests need Chrome or Chromium; set `AKIRA_CHROME_PATH` to its executable path. For example:

```sh
AKIRA_CHROME_PATH=/usr/bin/google-chrome npm test
```
