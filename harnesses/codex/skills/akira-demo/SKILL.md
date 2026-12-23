---
name: akira-demo
description: Produce an evidence-based software demo using Akira MCP tools. Use when asked for a focused workflow demo or a whole-project technical video from a trusted local repository.
---

# Direct an Akira demo

Use a single production session and pass its IDs between stages. The parent Codex agent acts as Director. Delegate to `akira-explorer`, `akira-producer`, and `akira-reviewer` when the user has authorized subagent use and the roles are available. Otherwise carry out the same stages sequentially with the tools already available to the parent.

1. Interpret the request. If it identifies a workflow, pass it to `akira_create_session`. For the whole project, omit `workflow`. Choose an audience and duration from the request, or use a developer audience and a short duration when unspecified. Enter `EXPLORING`.
2. For a whole-project demo, ask the Explorer to return a repository inventory ID and an exploration draft ID. Read the draft with `akira_get_artifact`. Select representative workflows using project purpose, audience, technical significance, duration, and available actions. Include the major subsystems in the cited architecture and give a distinctive core capability its own scene when doing so improves coverage. Submit the final exploration with the selected workflow IDs. If no representative workflow can be captured, preserve the exploration and explain the blocker.
3. Ask the Producer to submit the storyboard. Pass the final exploration ID for whole-project work or the requested workflow for focused work. Use the returned storyboard ID to enter `PLANNED`, then enter `RECORDING`. Ask the Producer for capture IDs and blocker notes. Enter `VERIFYING`.
4. Ask the Reviewer to verify the selected artifacts. Read the report. If recapture could resolve a failed check, return to `RECORDING` and assign that capture before verifying again. Preserve the requested workflow in focused mode. In whole-project mode, return to `EXPLORING` to select a substitute workflow and plan fresh captures if coverage would improve. Pass a `coverageGap` if a core capability remains unverified and meaningful project coverage is incomplete. A blocked report with no supported scene stops before editing and preserves progress.
5. For complete or partial evidence, enter `EDITING` with the verification ID. Ask the Reviewer to compose, then call `akira_render_demo` with the returned composition ID. Give the user the MP4 and supporting file locations. For a partial result, identify the unsupported scenes, why they failed, what was attempted, and how to resume.

Architecture derived from source and runtime observations have different evidence. Link claims to saved capture artifacts. Treat matching timestamps as possible correlation and use planned identifiers for cross-source links.
