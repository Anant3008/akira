# Directing and rendering a demo

This guide covers production phases, visual direction, browser playback, audio and previews. For field-level backend scene editing, see [backend editing](backend-editing.md).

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

## Backend presentation

Use `direction.style: "system"` to present verified backend behavior with a persistent component map and source-specific work surfaces. HTTP shots show the captured request method/path and response. Kafka shots show the matching record, partition and offset. Docker shots show observed container state, filtered structured logs and recorded lifecycle events. Terminal shots show the captured output and exit code.

Use `direction.system.services` to group configured actions under source-derived labels. Each entry has `id`, `label` and `actions`. Actions of different source types cannot be assigned to one service. The optional system palette supplies `background`, `surface`, `foreground`, `muted`, `api`, `kafka`, `docker` and `terminal` colors.

Direct attention with `focusArtifactId`, `title` and `subtitle` on `layout: "system"` shots. Separate Docker state, log and lifecycle shots when each deserves attention. A product composition may include system shots alongside recorded browser shots.

The composition preserves protocol metadata, source timestamps and capture observation times. Events come from verified captures. Cross-component links require a passed shared-identifier check and matching captured identifiers. The video labels its timing as editorial replay. Correlation markers do not measure packet transit or establish causation, and state snapshots do not imply lifecycle transitions. Preview candidates include event and correlation boundaries, and result captions wait for their corresponding replay event.

For expressive layouts, add a shot `stage` containing browser footage, persistent evidence surfaces, captured fields, service nodes, connectors, text and shapes. Entities support editable geometry, stacking and transform keyframes. Stable IDs morph between shots, and camera keyframes change the framing. The map can be compact, full or hidden. Field values stay bound to captured evidence, with verified identifier correlations required for source changes. One presentation cursor can continue from recorded browser movement into guided inspection points. See the [backend editing guide](backend-editing.md), [Order desk example](../examples/order-desk/README.md) and [distributed example](../examples/distributed-orders/expressive-edit.mjs).


[Back to documentation](README.md)
