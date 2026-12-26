# Architecture and design decisions

Akira is a local MCP server that turns captured software observations into verified scenes and rendered video. An existing assistant provides exploration, planning and language interpretation; the server provides structured tools, validation and local execution.

## Production pipeline

```mermaid
flowchart TD
    User[User request] --> Assistant[Connected assistant]
    Assistant --> Plan[Storyboard and optional experiment specification]
    Plan --> Capture[Configured capture adapters]
    Capture --> Artifacts[SQLite session + local artifact files]
    Artifacts --> Verify[Value and identifier checks]
    Verify --> Composition[Validated composition]
    Composition --> Edit[New revision with parent reference]
    Edit --> Preview[Rendered frames + timing warnings]
    Composition --> Preview
    Preview --> Render[Remotion renderer]
    Render --> Export[MP4 + captions + evidence + composition]
```

Sessions move through CREATED, EXPLORING, PLANNED, RECORDING, VERIFYING, EDITING, RENDERING and COMPLETED. Failed verification can lead to recapture; whole-project sessions can replan. [Recovery tools](crash-recovery.md) preserve existing phases and evidence through process interruptions.

## Source map

The source stays in one TypeScript build directory. This map groups its responsibilities without changing the published CLI, module imports or Remotion entry point.

| Area | Main files |
| --- | --- |
| Server and setup | [server.ts](../src/server.ts), [session-tools.ts](../src/session-tools.ts), [cli.ts](../src/cli.ts) |
| Persistence and recovery | [session-store.ts](../src/session-store.ts), [render.ts](../src/render.ts) |
| Capture configuration and adapters | [capture.ts](../src/capture.ts), [browser-capture.ts](../src/browser-capture.ts), [docker-capture.ts](../src/docker-capture.ts), [kafka-capture.ts](../src/kafka-capture.ts) |
| Exploration and verification | [repository.ts](../src/repository.ts), [exploration.ts](../src/exploration.ts), [storyboard.ts](../src/storyboard.ts), [experiment.ts](../src/experiment.ts) |
| Direction and revisions | [direction.ts](../src/direction.ts), [automatic-direction.ts](../src/automatic-direction.ts), [composition.ts](../src/composition.ts), [demo-editing.ts](../src/demo-editing.ts) |
| Backend scene model | [backend-timeline.ts](../src/backend-timeline.ts), [backend-scene.ts](../src/backend-scene.ts) |
| Rendering surfaces | [video.tsx](../src/video.tsx), [product-video.tsx](../src/product-video.tsx), [system-video.tsx](../src/system-video.tsx), [expressive-backend-video.tsx](../src/expressive-backend-video.tsx), [backend-surfaces.tsx](../src/backend-surfaces.tsx) |
| Interaction and cursor | [browser-performance.ts](../src/browser-performance.ts), [presentation-cursor.ts](../src/presentation-cursor.ts), [presentation-cursor-video.tsx](../src/presentation-cursor-video.tsx) |

## Why these boundaries exist

**Language interpretation belongs to the connected assistant.** Akira supplies typed operations rather than a separate model service. For conversational edits, the assistant resolves the target and submits changes; validation checks the operation and evidence constraints, not semantic equivalence to the user's prose.

**Evidence is collected before presentation.** Profiles define trusted local actions and public fields. Storyboards define checks before capture. Source-cited architecture is distinguished from observed runtime behavior. A composition can change visual emphasis while retaining its evidence bindings.

**The renderer uses a constrained scene model.** Persistent surfaces, fields, services, connectors, browser footage, text and shapes provide creative control without executing arbitrary generated scene code. Stable entities preserve visual identity across shots. Source changes require verified correlation where applicable.

**Local persistence supports recovery.** Capture operations claim a key before execution. An unresolved outcome blocks automatic replay; it is unsafe to infer that a POST failed from a lost response. Rendering uses ownership leases and a completed-export checkpoint. This addresses process interruption rather than exactly-once delivery by the target application.

**Experiments describe conditions and evidence.** A question and bounded workload lead to baseline, intervention, observation and outcome beats. Criteria reference checks. Measurement units/windows are declared metadata; their physical meaning and comparability are not independently verified by this version.

## Trust and scope

Matching identifiers support correlation, not an independently measured causal trace. Rendered backend gestures inspect saved observations. Timeline motion is editorial. Complete/partial/blocked verification controls supported scenes, but editorial descriptions still require review.

The capture profiles and project scripts are trusted local configuration. They are not a general-purpose sandbox for untrusted code. Read [capture profiles](capture-profiles.md) for retention and execution limits.

## Stack

TypeScript and Zod define contracts; MCP exposes tools; SQLite stores sessions and operation state; Playwright captures browser interactions; Dockerode and KafkaJS observe local services; React and Remotion render frames; FFmpeg/FFprobe process captured media. The package targets Node.js 24+.
