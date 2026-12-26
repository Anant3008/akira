# Demo history

## 2026-12-26 — Evidence-linked backend experiment stories

Added an experiment specification and ordered baseline, intervention, observation and outcome beats to storyboards. The specification records a bounded workload, initial conditions, intervention, conceptual anchor, measurements, evidence-linked criteria and limitations. Verification distinguishes supported criteria, observed mismatches and missing evidence. Numeric measurements retain actual values alongside declared units/windows. Composition preserves this assessment, uses beat purpose in automatic shot direction, labels expressive phases and can introduce the experiment question and conclude with support counts and a limitation.

A [worked async handoff storyboard](../examples/distributed-orders/experiment-storyboard.json) uses existing configured capture actions. The producer, reviewer and directing skill now plan and assess backend behavior through engineering questions. This work also fixed truncated generated entity IDs that could collide for artifacts sharing a UUID prefix; full artifact IDs now identify generated evidence entities.

The build and all 63 tests passed. Coverage includes invalid and reordered beats, ungrounded criteria, missing outcome evidence, numeric measurement validation, failed observations, raw numeric mismatches and legacy storyboard compatibility. A local preview reused historical backend captures with provenance and reverified them against an experiment plan. The local workload description uses their actual order ID. Four frames cover setup, baseline, matching event and conclusion; the preview returned no timing warnings. The initial long question crowded the service map, so experiment heading typography was adjusted before the final preview.

This is a historical-evidence presentation evaluation, not a newly executed experiment. No new MP4 or listening review was produced. Local supporting files are in `.akira/experiment-planning/`. The existing published videos are preserved. This first version provides the planning and evidence contract; it does not execute load tests or interventions, validate physical units/sampling windows, calculate statistical comparisons, or invent queue charts. Criterion descriptions must faithfully reflect their referenced equality and identifier checks.

## 2026-12-25 — Conversational editing preview

Added `akira_edit_demo` for validated revisions of saved compositions. The connected assistant maps requests to explicit duration, editorial text, theme, camera, static geometry and soundtrack-volume operations. Each revision keeps its parent ID, original instruction and applied changes. Recomposition retains verified evidence, checks budgets and animation timing, and rejects cuts that hide recorded browser results.

The existing automatic Order desk composition was revised through MCP with a warm cream palette, a new API shot title, a narrower response surface and a closer camera. Two local preview frames show the changed API shot and shared Kafka styling. The original composition remains available. Preview artifacts are local-only under `.akira/natural-language-editing/`. The published Order desk MP4 was not replaced.

The full suite passed 56 tests, including compound-edit validation, parent immutability, evidence preservation, browser-result protection and an MCP revision round trip. Visual inspection covered the two edited previews. Their timing report retains the original browser scene's insufficient-result-hold warning; this edit did not alter its duration. No new MP4 or listening review was produced. Subsequent focused checks cover preserving backend ordering and rejecting duration changes that would leave timed effects misaligned.

Natural-language interpretation comes from the connected assistant. Server validation checks the resulting operations and evidence constraints; it does not independently prove that operations match the prose. Animated targets, new evidence and scene restructuring continue through explicit composition or capture tools. See [editing instructions](natural-language-editing.md).

## 2026-12-25 — Automatic direction preview

Automatic composition now uses visual CSS metadata from verified browser captures, selects product playback and protocol-specific backend surfaces, and adds guided inspection clicks. Explicit direction and edit plans retain manual control. The earlier published Order desk video remains the manually directed reference; it was not replaced by this preview.

The renderer was checked with reused Order desk captures, copied into a new session and reverified. Three local frames show generated API exchange, Kafka record and Docker state surfaces. These older captures lack theme metadata, so the preview uses a shared fallback palette. Browser integration tests separately exercise actual CSS color extraction. Preview artifacts are local-only under `.akira/automatic-direction/`.

The full suite passed 41 tests before an additional focused regression was added for selecting a later valid theme after a legacy browser capture. Automatic layouts focus one backend observation per scene, and complex styling or unavailable fonts may need explicit direction. The reused storyboard's four-second browser budget cannot fit its full recording; preview reports result-caption timing warnings. Allocate enough source playback time or provide an explicit action/result edit. No new MP4 or listening review was produced in this evaluation.

## 2026-12-25 — Unified Order desk browser and backend demo

[Watch the 24-second demo](demos/2026-12-25-order-desk-unified-cursor-demo.mp4) · [Poster](demos/2026-12-25-order-desk-unified-cursor-demo.jpg) · [Reproducible fixture](../examples/order-desk/README.md)

One filmed browser journey creates an order and requests its fulfillment. The same cursor continues into guided API, Kafka and worker-log inspection, then the same source recording resumes at the completed app result. The app remains as a visible context window during backend shots. Its light background, surface, colors and typography carry through the system presentation.

### Changes behind the demo

- Browser profiles can allow an exact same-origin request method and path. Capture records filtered response fields, identifiers and timing. `akira_extract_browser_http` creates API evidence from that actual browser exchange, without sending a second request. POST stays blocked by default.
- Presentation cursor mode records mouse telemetry without baking in a browser pointer. One root overlay renders the pointer through recorded browser motion and guided backend keyframes. Entity targets account for stage geometry and camera movement. Click pulses gate evidence reveals.
- Browser entities can stay in a shot as an already shown frozen context frame. Paired action and result browser phases validate that the same recording continues across the cut and includes its verified result.
- System presentation can inherit the app theme. The [Order desk fixture](../examples/order-desk/) supplies a real local API, Kafka broker and worker. Its readiness check waits for Kafka group assignment. A private marker tests public-field filtering.
- Added the capture profile, storyboard, reusable scene edit, fixture instructions and [backend editing guide](backend-editing.md). The demo reuses the existing original Sound soundtrack.

The fresh capture triggered one POST from the recorded Create order click. That response was HTTP 202 with the captured order ID. The browser's later GET returned the processed state. A Kafka record and worker log carried that same ID. The returned app recording showed the completed result. API evidence contains only allowlisted response fields.

### Validation

The TypeScript build passed. All 29 tests passed with browser checks enabled. New coverage checks approved browser POST capture, public-field filtering, recorded cursor telemetry, guided clicks, transformed targets, cursor continuity, click-gated reveals, frozen context and continuous action/result footage. The reusable edit passed its schema. Eight preview frames returned no timing warnings. The 24-second MP4 decoded and includes the existing stereo soundtrack. Visual preview frames show the app context, API status, Kafka record, worker result and resumed browser outcome. Audio levels were not checked by listening.

The fixture containers were stopped after capture. Session data, source video and machine-specific files remain in ignored `.akira/unified-demo/`.

### Limits

Backend cursor gestures inspect captured evidence and do not issue backend commands. Backend timing is editorial. The fixture demonstrates one order through one API, Kafka topic and worker; it does not measure latency or establish runtime causation. The product theme is inherited from the supplied direction, and theme inheritance should be reviewed with each new project.

Record each published demo and the changes that produced its final appearance. Add newer entries above older entries.

## 2026-12-24 — Expressive backend editing comparison

[Watch the expressive edit](demos/2026-12-24-distributed-backend-expressive-demo.mp4) · [Poster](demos/2026-12-24-distributed-backend-expressive-demo.jpg) · [Earlier backend edit](demos/2026-12-24-distributed-backend-system-demo.mp4)

This comparison isolates visual editing changes. The original API, Kafka, worker and lifecycle captures were copied with provenance into a new local session and verified again. Their captured values, source times and observation times were preserved. The same original soundtrack was reused. Live services were unnecessary for this phase.

### Changes that shaped the final video

- Added a scene graph to backend shots, with normalized geometry, stacking, transform keyframes and persistent IDs for surfaces, captured fields, services, verified connectors, text and shapes. See [backend-scene.ts](../src/backend-scene.ts).
- Added cross-shot interpolation of position, size, rotation, scale and opacity. Persistent fields keep their captured value. Changing sources requires identifier bindings supported by verified correlations, including connected matching correlation chains. Contextual evidence can remain visible after its first reveal.
- Added camera interpolation to staged backend shots, map visibility controls and support for the existing text, shape and verified media layers. The rendered canvas can move while headings, captions and the evidence-replay label stay readable. See [expressive-backend-video.tsx](../src/expressive-backend-video.tsx).
- Extracted shared protocol inspectors into [backend-surfaces.tsx](../src/backend-surfaces.tsx), preserving the earlier presentation as a fallback. A stage can resize those surfaces or use larger payload views and independent bound fields.
- Directed seven shots that begin with the HTTP exchange, extract the order ID into a larger object, carry that identity toward Kafka, focus on the event payload, reveal the worker state and emphasize its processed result. The order ID continues through the lifecycle view. Layout and framing change with the current point in the story.
- Fixed a short API caption hold, accelerated the fade of outgoing context to reduce overlap, and kept connector strokes clear of the service tiles. Preview candidates now include entity, camera and transition boundaries.
- Added a [backend editing guide](backend-editing.md), [reusable edit factory](../examples/distributed-orders/expressive-edit.mjs) and [matching storyboard](../examples/distributed-orders/expressive-storyboard.json). Updated the composition tool and Codex harness guidance.

The comparison keeps the earlier video's 33-second duration, 1280 by 720 resolution and 24 fps. Its four runtime scenes contain seven staged shots. The source data remains identical while the visual hierarchy and motion change.

### Validation

The TypeScript build passed. All 26 tests passed with browser checks enabled. Six new scene-graph tests cover geometry continuity, field binding provenance, automatic system rendering, persistent identity constraints, connector endpoints and stage timing. The existing backend timeline, browser, CLI and server tests remained passing. The reusable example's output also passed the edit-plan schema.

The first preview flagged a short API caption hold, which was corrected. The revised eight-frame preview returned no timing warnings. The final MP4 was decoded with FFmpeg. Exported frames, the poster and a dense three-second sample of the object handoff were inspected. The file contains stereo AAC audio, with approximately -29.0 dB mean and -14.7 dB peak. Listening was unavailable, so no listening review is claimed.

The new composition and previews used the local MCP server. Existing capture artifacts were reused through the local store and reverified. Final rendering used the normal `renderDemo` implementation directly with progress reporting.

### Remaining limitations

The scene graph uses validated rendering primitives and editor-supplied geometry. It does not execute arbitrary generated scene code. This run manually directed the new edit, and a separate autonomous harness evaluation remains outstanding. Camera movement and object handoffs use editorial timing rather than measured packet motion or causation. Annotations and source context remain available in the evidence export.

The comparison exercises HTTP, Kafka and Docker. Mixed browser layers, terminal surfaces and larger service graphs were not visually evaluated in this video. Typography, clipping and readability still require a visual review for each new composition. Full exchange surfaces scale the existing inspector, while compact payload surfaces and bound fields offer more independent layout control.

The earlier frontend and backend demos are preserved. Local supporting artifacts are under the ignored `.akira/backend-expressive/` directory.

## 2026-12-24 — Distributed backend system demo

[Watch the 33-second demo](demos/2026-12-24-distributed-backend-system-demo.mp4) · [Poster](demos/2026-12-24-distributed-backend-system-demo.jpg) · [Reproducible fixture](../examples/distributed-orders/README.md)

The demo follows a fresh order through an HTTP response, matching Kafka record and Docker worker result. It also shows the worker's observed state and actual lifecycle history. The evaluation uses a disposable Compose project with the existing distributed-orders fixture and a fresh order ID.

### Changes that shaped the final video

- Added a generated backend timeline that preserves structured protocol metadata, source timestamps and capture observation windows. It creates events from verified captures and cross-component links from passed shared-identifier checks. See [backend-timeline.ts](../src/backend-timeline.ts).
- Added system presentation with a stable component map, a persistent order identifier, source-specific accent colors and correlation markers. The work surface changes between HTTP request/response, Kafka record, Docker inspection, structured log and lifecycle history. See [system-video.tsx](../src/system-video.tsx).
- API shots reveal the actual response after the request phase. Kafka shots show the captured topic, partition, offset and filtered record. Docker shots group observations of the same container and expose state, logs and lifecycle as separate focal views.
- Preserved lifecycle ordering, including stream order for equal timestamps. Fixed an initial preview issue where each new lifecycle event restarted the whole panel's fade. Rows now accumulate within a stable visible panel.
- Added smooth transitions between work surfaces, concise result captions gated to their replay events, and preview candidates around event and correlation boundaries. The director can supply service labels and a system palette. System shots can be selected in mixed compositions while the earlier evidence and frontend modes remain available.
- Generated an original 32-second instrumental soundtrack through Sound. Its natural ending leaves a short quiet hold in the 33-second video. The original WAV and continuation file remain in the ignored local evaluation directory.
- Updated the MCP composition description, Codex harness, README and distributed fixture instructions to direct and reproduce backend system demos.

The final edit is 1280 by 720 at 24 fps with stereo AAC audio. It includes three mapped components, eleven replay events and two verified correlation links. A four-second introduction gives context before the HTTP exchange, followed by Kafka, worker state, worker log, lifecycle and a closing result.

### Validation

Fresh captures verified the API's HTTP 202 response, the matching `OrderCreated` Kafka record, the worker's running flag, its `processed` log and its recorded restart. The first verification correctly returned partial when an old storyboard expected a start while the arranged operation was a restart. The storyboard was corrected and the captures were repeated with a fresh order ID.

The TypeScript build passed. All 20 tests passed with browser checks enabled. New tests cover single emission of captured operations, source versus observation time, correlation validation, partial evidence, service grouping, lifecycle ordering and result caption cues. Existing browser capture checks remained passing.

The revised eight-frame preview returned no timing warnings. The completed MP4 was decoded through FFmpeg. Exported frames, the poster, closing frame and a dense sample around the moving correlation marker were inspected. Audio decoding and levels were checked, with approximately -29.0 dB mean and -14.7 dB peak. Listening was unavailable, so no listening review is claimed.

Capture, verification, composition and preview used the local MCP tools. The final render called the same `renderDemo` implementation directly with progress reporting. The disposable demo containers were stopped after the evaluation.

### Remaining limitations

The inspectors are composed from captured public data. They are illustrated work surfaces with editorial timing. Correlation markers express matching identifiers and do not measure packet transit or establish causation. Docker state is a snapshot, and lifecycle source timestamps have their original precision. Queue depth, CPU load, retries and unobserved transitions are omitted.

This evaluation exercises HTTP, Kafka and Docker. A terminal work surface and mixed browser/system rendering are implemented but were not demonstrated in this video. The run was directed within the development session. A separate autonomous harness evaluation and broad visual benchmarking remain outstanding. Existing saved evidence compositions retain their original layout unless the new system presentation is selected.

Local supporting artifacts are under the ignored `.akira/backend-evaluation/` directory, including captures, verification, compositions, preview frames, audio originals and the export bundle.

## 2026-12-24 — Loopline frontend product demo

[Watch the 29-second demo](demos/2026-12-24-loopline-frontend-product-demo.mp4) · [Poster](demos/2026-12-24-loopline-frontend-product-demo.jpg) · [Example and capture profile](../examples/loopline/README.md)

The demo shows browsing a social feed, liking a post, composing and publishing a post, and sending a message in one continuous browser session. Loopline uses fictional seeded content and browser-local state.

### Changes that shaped the final video

- Replaced Playwright action labels and instant interaction with a visible recorded cursor, eased movement, hover pauses, click feedback, progressive typing and smooth scrolling. The implementation is in [browser-performance.ts](../src/browser-performance.ts) and [browser-capture.ts](../src/browser-capture.ts).
- Allowed up to 32 steps in one capture action so the user journey could stay in the same browser context. The [capture profile](../examples/loopline/actions.json) contains the individual actions and the combined `social-journey` action.
- Added a product presentation mode with large browser footage, camera keyframes, timed text, shape and verified media layers, project-specific colors and typography, and product-based opening and closing scenes. See [direction.ts](../src/direction.ts) and [product-video.tsx](../src/product-video.tsx).
- Fit the scene to its recorded duration with a short result hold, replacing the long frozen tails in the earlier evaluation. Trims preserve the demonstrated action, and captions remain aligned to observed results. See [composition.ts](../src/composition.ts) and [video-timing.ts](../src/video-timing.ts).
- Generated an original soundtrack and interface click effect through Sound. Added local WAV import, a soundtrack layer and timed effects through the composition and render tools. Raw audio continuation files remain local.
- Updated the Codex harness to plan a product-specific story and review preview frames, action boundaries, readable text and timing warnings before rendering.

The final edit uses Loopline's green, cream and coral palette, serif display text, action-specific overlays and camera movement around the active controls. It contains approximately 21.8 seconds of continuous recording, three-second opening and closing scenes, and a short result hold. The export is 1280 by 720 at 24 fps, with stereo AAC audio.

### Validation

The TypeScript build passed. All 15 tests passed with browser checks enabled, including real typing, scrolling, masking and origin restrictions. The four composition tests passed again after adding compatibility for older interaction metadata. Four independent flow captures and the continuous journey returned the expected results.

Eight preview frames produced no timing warnings. The completed MP4 was decoded through FFmpeg, exported frames and a dense motion sample were inspected, and audio decoding and levels were checked. Listening was unavailable, so no listening review is claimed. Capture, verification, composition and preview used the local MCP server. The final export used the same `renderDemo` implementation directly after interrupted client render requests.

### Remaining limitations

This evaluation was directed within the development session. The updated harness has not been evaluated in a separate autonomous agent run, and full Brag feature parity has not been established. Capture requires one document and a fixed approved region. Separate capture actions start fresh contexts. The fixture does not test persistence, accounts, a backend or delivery between users.

At this frontend checkpoint, backend presentation still used generic field panels with animations largely following list order. The later backend system demo above records the implementation of the event-driven presentation.

An earlier 42-second frontend evaluation remains in the local ignored `.akira/frontend-evaluation/data/exports/` directory. Its small inset footage, generic headings, mechanical captions and isolated actions motivated this revision. That earlier video is not part of this GitHub upload.
