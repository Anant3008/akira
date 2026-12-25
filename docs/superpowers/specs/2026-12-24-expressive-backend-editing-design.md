# Expressive backend editing

## Goal

Give the editor control over the composition and movement of backend evidence. The existing fixed map and inspector mode remains available. The new demonstration should make the same order recognizable as it moves between the API response, Kafka record and worker result.

## Approaches considered

Adding more fixed layouts would provide immediate variety but leave the renderer in control of most composition decisions. Arbitrary generated React or HTML scenes would provide broad freedom while adding a separate composition execution and review workflow. The recommended approach is a scene graph with editable geometry, persistent object identity and camera keyframes, rendered through the existing Remotion pipeline.

## Composition contract

Each backend shot can define a canvas containing evidence surfaces, field values, service nodes, connectors, text and shapes. Entities have stable IDs, positions, dimensions, stacking order and optional transform keyframes. Evidence surfaces and extracted values reference verified artifacts. Connectors that depict cross-service correlation reference generated verified links. Editorial copy and decoration remain separate from captured values.

Entities may continue across shot boundaries using the same ID. Transitions interpolate their geometry and appearance. The director can change a response field into a compact correlation token, move it to the Kafka record, then focus on the matching worker result. Surface changes preserve the bound evidence and remain labeled as editorial presentation.

Use the existing camera and layer controls where possible. Backend shots should actually honor camera keyframes, supporting overview, focused payload and close detail shots. Per-shot control can collapse or hide the map, change surface placement, and suppress duplicated chrome. The default renderer provides a usable composition when explicit geometry is omitted.

## Evidence and timing

Retain the existing source observations, replay events and verified correlation links. Extracted field bindings must resolve to captured public values. Cross-service motion requires a verified correlation link. A shared visual identity must not change into an unsupported claim of measured packet motion or causation.

Captured results appear after their replay events. Introductory editorial text can appear earlier. Motion keyframes must fit the shot and transitions must remain within the composition budget. Keep the evidence replay label available throughout the new mode.

## Demonstration

Reuse the already verified distributed-order evidence to isolate the effect of editing changes. Preserve the existing backend demo as the comparison version. Render a new version with the following progression.

1. Show the request prominently with a compact system overview.
2. Focus on the response and its order ID.
3. Carry a persistent representation of that ID into the Kafka record, changing the surrounding layout as the destination becomes the focus.
4. Move to the worker result and connect its matching ID. Use a composed result view that gives the processed state visual emphasis.
5. Show a concise lifecycle sequence and close with the linked outcome.

Use the existing original soundtrack or silence. The evaluation concerns visual editing, so new audio generation is unnecessary.

## Validation and delivery

Test field binding provenance, entity identity and interpolation, transition boundaries, keyframe ordering and compatibility with existing compositions. Preview before, during and after each transformation. Inspect the exported motion, text readability and event/result boundaries. Run relevant tests and the build, save the new demo under a descriptive dated filename and update demo history with the changes and limitations.

## Review status

The user approved the design. The scene graph, evidence bindings, identity validation, camera and layer integration, transitions, preview boundaries and reusable example are implemented. A 33-second comparison was rendered from the reverified existing captures. The build and all 26 tests passed. The revised preview had no timing warnings. See [demo history](../../demo-history.md) for the video, changes, checks and remaining limitations.
