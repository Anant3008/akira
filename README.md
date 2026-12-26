<div align="center">

# Akira

**Make the backend visible.**

Turn captured software behavior into short, evidence-backed demo videos.

[![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-339933?logo=nodedotjs&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](src/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Watch the demo](docs/demos/2026-12-25-order-desk-unified-cursor-demo.mp4) · [Get started](docs/getting-started.md) · [Examples](examples/README.md) · [Documentation](docs/README.md)

</div>

## Your best engineering work can be hard to show

A UI is easy to record. An API accepting work, an event moving through Kafka, or a worker completing an asynchronous task takes more explanation.

Akira helps you present that behavior as a connected visual story. It captures real observations, checks the storyboard against them, and renders a video with the evidence attached. It is built for personal projects with substantial backend work and can also include recorded frontend interactions.

## See it in action

[![Order desk — one browser action, matching API and Kafka evidence, and the worker result](docs/demos/2026-12-25-order-desk-unified-cursor-demo.jpg)](docs/demos/2026-12-25-order-desk-unified-cursor-demo.mp4)

**[Watch the 24-second Order desk demo →](docs/demos/2026-12-25-order-desk-unified-cursor-demo.mp4)**

One recorded browser action leads into its captured API response, matching Kafka event and worker log, then returns to the recorded fulfillment result. A shared cursor and app-inspired styling connect the views. Backend gestures inspect captured evidence; they do not execute backend commands.

[Frontend demo](docs/demos/2026-12-24-loopline-frontend-product-demo.mp4) · [Backend editing comparison](docs/demos/2026-12-24-distributed-backend-expressive-demo.mp4) · [How the demos evolved](docs/demo-history.md)

## What you can build

| Capability | What it gives you |
| --- | --- |
| **Backend evidence capture** | Configured HTTP requests, Node.js scripts, Docker state/logs/events and Kafka records |
| **Connected browser footage** | Recorded interactions with cursor movement, typing, scrolling and approved request capture |
| **Expressive visual direction** | Evidence surfaces, persistent identities, camera movement and editable scene geometry |
| **Automatic styling** | Colors and fonts inferred from verified browser captures, with manual overrides |
| **Conversational revisions** | Ask your connected assistant to change duration, framing, text, theme or soundtrack volume |
| **Experiment stories** | Plan baseline → intervention → observation → outcome with evidence-linked criteria and limitations |
| **Recovery and safe retries** | Reuse saved capture results, block unknown outcomes and recover finished render checkpoints |

The featured film was manually directed. Newer automatic direction, revision and experiment features have tests and documented preview evaluations; they are not all demonstrated in that video.

## How it works

```mermaid
flowchart LR
    A[Engineering question] --> B[Storyboard]
    B --> C[Capture]
    C --> D[Verify]
    D --> E[Compose and revise]
    E --> F[Preview]
    F --> G[Video + evidence]
```

Your existing assistant, such as Codex or Claude Code, handles exploration and language interpretation. Akira is the **local MCP server** that exposes capture, verification, editing and rendering tools. It runs on your computer and uses the assistant you already have.

Verification currently supports exact values and matching approved identifiers. Unsupported scenes are omitted and partial results are labeled. Animation timing is editorial; matching identifiers establish correlation rather than a measured causal trace.

## Quick start

**Requirements:** Node.js 24+ and a supported MCP assistant. Browser capture/rendering needs Chrome or Chromium, FFmpeg and FFprobe. Docker and Kafka access are needed for the corresponding examples.

```sh
git clone https://github.com/Anant3008/akira.git
cd akira
npm ci
npm run build
node dist/cli.js doctor --profile "$PWD/examples/orders/actions.json"
node dist/cli.js init --harness codex \
  --project "$PWD/examples/orders" \
  --profile "$PWD/examples/orders/actions.json"
```

`init` prints a registration command. Run it, start the fixture in another terminal with `node examples/orders/orders.mjs`, then open a new assistant session and ask:

```text
Use Akira to demonstrate the order API and terminal workflow.
Use the configured example storyboard and capture profile.
```

Use `--harness claude` for Claude Code. [Full setup, browser installation and local packaging →](docs/getting-started.md)

## Choose an example

| Example | Best for |
| --- | --- |
| [Basic orders](examples/orders/README.md) | A first HTTP + terminal demo, with an optional browser workflow |
| [Order desk](examples/order-desk/README.md) | A continuous frontend → API → Kafka → worker film |
| [Distributed orders](examples/distributed-orders/README.md) | Backend observations, expressive editing and experiment-story planning |
| [Loopline](examples/loopline/README.md) | A frontend journey with browsing, publishing and messaging |

## Explore the repository

```text
src/          MCP server, capture adapters, verification and video renderer
test/         Unit, integration, browser and recovery tests
examples/     Runnable fixtures, capture profiles and storyboards
harnesses/    Codex directing skill and optional agent roles
docs/         Setup, architecture and feature guides
  demos/      Published videos and posters
  design/     Historical design decisions
.akira/       Local sessions, captures and exports (generated, ignored)
```

[Architecture](docs/architecture.md) · [Documentation index](docs/README.md) · [Contributing](CONTRIBUTING.md)

## Status and scope

Akira is an early-stage local developer tool, version **0.1.0**. It renders videos up to two minutes at 1280 × 720, 24 fps, with optional imported audio. The package is named `akira-edit`; the CLI command is `akira`. Setup currently uses the checkout or a locally built npm package.

Experiment planning does not yet run benchmarks, validate statistical comparisons or generate measured queue charts. Database adapters, voiceover generation, an interactive timeline editor and a hosted service are not implemented. A public npm release and broad evaluation across unfamiliar projects remain future work.

[MIT license](LICENSE) · Built by [Anant Sastrula](https://github.com/Anant3008)
