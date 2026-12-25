# Expressive backend editing

Backend shots can use a scene graph to place evidence freely and carry an object between views. Add a `stage` to a shot in `akira_compose_demo`. This selects system rendering for that shot. The existing inspector layout remains the default when a stage is omitted.

## Geometry and camera

Each entity has a stable `id`, normalized `x`, `y`, `width` and `height`. Positions refer to the top-left corner on the output canvas. A width of `0.5` occupies half the output width. Entities also support `opacity`, `scale`, `rotation`, `zIndex` and geometry `keyframes` with `timeSeconds`. Each keyframe supplies its geometry. Entries and exits can extend outside the canvas.

The same ID in consecutive shots interpolates from the earlier object's final geometry. `stage.transitionSeconds` controls that transition. Objects leaving the composition fade out while incoming objects appear. Persistent captured fields keep their value and can switch sources through verified identifier correlations. Reappearing IDs retain their evidence identity even across a gap in the edit.

The shot's existing `camera` keyframes control the scene graph's focal `x`, `y` and `zoom`. Camera coordinates refer to a focal center, with `0.5, 0.5` at the center of the canvas. Camera movement is interpolated across adjacent staged shots. The header, captions and evidence-replay label remain outside the moving canvas.

`stage.map` can be `hidden`, `compact` or `full`. Use the compact map for context, hide it during a close-up, or compose service entities directly in the canvas.

## Entities

| Type | Purpose and evidence |
| --- | --- |
| `browser` | Actual recorded app footage bound to `artifactId`. `frozenAtMs` keeps an already shown source frame as context. Reuse its ID to shrink the app during inspection and expand it on return. |
| `surface` | An evidence work surface bound to an `artifactId`. Views include `exchange`, `payload`, `record`, `state`, `log` and `lifecycle`. The source type must support the selected view. `omitFields` and `fontSize` control detail. |
| `field` | A primitive captured value bound through `binding.artifactId` and a path array such as `["body", "orderId"]` or `["fields", "status"]`. It supports a label, font size and `token`, `hero` or `plain` treatment. |
| `service` | A service tile bound to a generated backend `nodeId`. Its label comes from the service mapping. |
| `connector` | A verified correlation selected by `linkIndex`, with `from` and `to` entity IDs. The endpoints must match the correlation's services or evidence artifacts. |
| `text` | Editorial copy with size, weight and color. Keep claims grounded in the project and its captured behavior. |
| `shape` | A colored background or accent with an editable radius. |

Existing shot `layers` can add text, shapes and verified browser media to the moving canvas. Their timing and placement continue to use the shot's local time.

## Evidence behavior

Bindings resolve only captured public data. Missing fields, inherited properties, objects and unverified artifacts are rejected. Values appear after their corresponding replay event. A persistent order ID can remain visible during a handoff from an already revealed source while its matching destination is introduced.

Persistent fields retain the same captured value. Switching their source requires a verified identifier correlation, including a connected chain of matching verified identifiers. Metadata such as an HTTP status cannot serve as an identifier binding merely because its numeric value happens to match an ID. Service entities retain their node identity.

Context from an earlier shot may remain visible. A future observation belongs in a shot that selects its evidence and will be gated by its event. The animation is an editorial evidence replay. Moving objects express correlation and presentation continuity.

## Worked example

The distributed example includes [expressive-storyboard.json](../examples/distributed-orders/expressive-storyboard.json) and [expressive-edit.mjs](../examples/distributed-orders/expressive-edit.mjs). The edit factory takes the verified capture IDs for the API, Kafka record, worker state, worker log and lifecycle. Its layouts demonstrate an HTTP exchange, extracted ID, service-to-service handoff, payload close-up, worker state and processed result.

Pair it with the service mappings in the [fixture instructions](../examples/distributed-orders/README.md). Use a focused session and arrange a worker restart before capturing the lifecycle, as required by this storyboard. The documented comparison reused the previous captures and reverified them in a new session.

Inspect the generated backend node IDs and correlation links when binding service and connector entities. Exchange surfaces scale the complete HTTP inspector with their geometry. Other surfaces use their own font size and field selection.

Preview candidate frames include transitions, entity keyframes, camera keyframes and evidence events. Inspect before, during and after a transformation, and review the exported motion. The [demo history](demo-history.md) records the comparison video, changes, checks and remaining limitations.

## One cursor across browser and backend

Set `direction.cursor` to enable one presentation pointer. A browser capture with `cursor: "presentation"` records mouse telemetry while leaving the pointer out of the source video. Select `shot.cursor: {"mode":"recorded"}` to replay that telemetry. Default browser captures still bake their pointer into the recording.

Backend shots can use `cursor.mode: "guided"` with increasing `keyframes`. Each point specifies `timeSeconds`, an entity `target` or normalized `x`/`y`, and an optional `action: "click"`. Target points follow entity geometry and camera transforms. `offsetX` and `offsetY` select a point inside the target. An entity's `revealOnClick` names a target that must receive a guided click in that shot. This opens captured evidence with an illustrated inspection gesture. It does not execute an API request or a Docker command.

Use `direction.system.appearance: "inherit"` to share the product's background, surface, ink, accent and fonts. Keep a stable browser entity alongside the backend evidence. Split one recording with `browserPhase: "action"` and a later `browserPhase: "result"`; the return's `mediaStartSeconds` continues the source recording. Each action phase must have exactly one following result phase for that recording before another action phase begins. The return starts at the action phase’s source end, within one output frame, and must reach the recorded result. Separate completed pairs may reuse a recording. Validation also requires the triggering action to appear in its source window. Frozen context cannot show future frames.

Browser profiles may explicitly allow same-origin requests through `requests`, each with an action alias, `method` and exact `path`. Aliases must be unique across browser request rules and must not reuse any configured action name; ambiguous profiles are rejected on load. POST remains blocked unless approved. The browser capture saves filtered response data and timing. During RECORDING, `akira_extract_browser_http` accepts the browser artifact ID and zero-based exchange index to create HTTP evidence from that exchange without repeating it. `akira_list_capture_actions` identifies these aliases with `viaBrowser`.

The [Order desk example](../examples/order-desk/README.md) demonstrates this full flow with a real browser-triggered POST, matching Kafka record, Docker worker log and resumed browser result.

## Automatic visual direction

Omit `direction` in `akira_compose_demo` to generate visual defaults from verified captures. Browser capture stores `visualTheme`, containing computed background, surface, text and button colors plus body and heading font families from the approved region. Only these visual properties are retained. Transparent backgrounds fall back to the body or a neutral surface. This is a bounded CSS heuristic, not screenshot analysis; custom components and complex gradients may need explicit direction. Fonts must be available to the renderer.

Automatic direction chooses product playback for browser-only scenes and a system surface for backend scenes. It selects a focal backend observation, preferring an artifact checked on its own, and chooses HTTP exchange, Kafka record, Docker state/log/lifecycle or terminal payload presentation from the captured source. Inspection text and cursor clicks are editorial gestures that reveal saved evidence. The remaining scene checks stay verified but may need separate manual shots for visual emphasis.

Only captures used by verified scenes contribute a theme. The first browser capture with valid metadata supplies the shared palette and typography. Old captures use fallback styling. Whole-project architecture overviews remain present. Providing `direction` selects manual direction; providing an explicit scene edit replaces its generated layout. Automatic direction does not invent observations, execute backend operations, split browser action/result playback, or reproduce the manually directed Order desk film.
