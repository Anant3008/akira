# Natural-language demo editing

Ask the connected assistant to revise a saved Akira composition, for example:

- “Make the API scene four seconds long.”
- “Zoom into the Kafka record.”
- “Use a cream background and keep the existing accent.”
- “Keep the app context window visible, but make it wider.”
- “Lower the soundtrack to 20 percent.”

The connected assistant interprets the request using the current composition. Akira provides `akira_edit_demo` to apply its structured changes. The server does not run a separate language model or parse arbitrary prose with keyword matching. Requests whose target is ambiguous need clarification. The original scene and artifact IDs must come from the saved composition.

## Editing workflow

1. Read the composition with `akira_get_artifact` during an active EDITING session. Resolve the requested scene, zero-based shot index and any entity ID from the actual data.
2. Translate the request into the supported operations below. Include the original request as `instruction`. A compound request should be submitted in one call so it either passes validation as a whole or saves no revision.
3. Call `akira_edit_demo` with `sessionId`, `compositionId`, `instruction` and `changes`.
4. Preview the returned artifact with `akira_preview_demo`. Inspect the changed shots and nearby transitions, then render the chosen composition.

Example tool arguments:

```json
{
  "sessionId": "<session UUID>",
  "compositionId": "<parent composition UUID>",
  "instruction": "Make the API scene four seconds and call it Inspect the response.",
  "changes": [
    {"type":"duration", "sceneId":"api", "shotIndex":0, "durationSeconds":4},
    {"type":"text", "sceneId":"api", "shotIndex":0, "title":"Inspect the response"}
  ]
}
```

## Supported operations

| Type | Fields and behavior |
| --- | --- |
| `duration` | Scene ID, shot index, integer `durationSeconds`. Recomputes scene starts and backend events within the original storyboard budget. |
| `text` | Scene ID, shot index, `title` and/or `subtitle`. Verified result captions are derived again from evidence. |
| `theme` | A partial `theme` containing colors or font families. Unspecified theme properties survive. Backend presentation inherits the revised theme. |
| `focus` | Scene ID, shot index, `zoom`, plus an `entityId` or normalized `x` and `y`. Sets a constant camera focus for a staged backend or product shot. |
| `geometry` | Scene ID, shot index, static `entityId`, and any of `x`, `y`, `width`, `height`, `scale`, `rotation`. Can resize an existing browser context entity. |
| `music_volume` | `volume` between zero and one. Requires an existing soundtrack. |

## Validation and revision history

Edits clone the original shot plan and rerun the normal composer against the original storyboard, verification report and capture artifacts. All evidence checks remain selected. Bindings and captured values cannot be replaced by editing operations. Duration changes cannot silently remove a recorded browser result, exceed a scene's planned budget or invalidate camera, cursor and entity timing.

A revision is a new composition artifact. Its `revision` metadata contains the parent composition ID, original instruction and applied changes. The parent stays available. To undo, preview or render the parent ID; to branch, edit any earlier composition belonging to the current session and verification report. The editor does not perform captures or backend operations.

## Current limits

Animated geometry and moving focus targets need explicit keyframe edits through `akira_compose_demo`. Duration edits with timed sound effects require explicit effect retiming through `akira_compose_demo`. Changing a duration does not retime captured footage or automatically rescale animation keyframes. Unsupported edits, new scene structure and requests that need new evidence require the regular composition or capture workflow. Fonts must be available to the renderer. Rendering completes the session; this editing tool only accepts active EDITING sessions.

The instruction is audit context. The assistant is responsible for mapping its meaning to the intended operations; server validation checks the structured edit and evidence constraints, not semantic equivalence between prose and operations.
