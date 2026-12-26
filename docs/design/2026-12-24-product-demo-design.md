# Product demo direction

Akira should produce a directed product demo whose visual identity comes from the application. The next evaluation will use Loopline and show browsing, reacting, publishing and messaging with a visible cursor and readable interface.

## Approach

Three approaches were considered. Improving capture alone would make interactions clearer but retain the repeated evidence layout. Adding more presentation presets would improve variety but continue to restrict the editor. The recommended approach combines natural recorded interaction with an editable composition timeline that supports layers and camera framing. Remotion can render this timeline with the existing export pipeline.

## Capture

Replace Playwright action labels with a cursor rendered into the recording. Cursor movement follows eased paths to actual target bounds. Clicking includes approach, hover and press feedback. Text is entered progressively with bounded pauses. Scrolling uses a short sequence of wheel inputs that accelerates and settles. Timing remains reproducible and abortable. Result checks still run after the actual interaction.

Allow related actions to share a browser context when a storyboard calls for one continuous journey. Preserve separate contexts for independent checks. Keep capture region boundaries and masks enforced. Record interaction positions and timestamps relative to the approved region so editorial focus can follow the actual actions.

## Composition

Give the editor a timeline with recorded media, source-derived visual elements, typography, transitions, overlays and camera keyframes. Media layers support trims, placement and motion. Zoom and pan have explicit focus coordinates and safe limits so controls remain visible. Result captions appear after their evidence is observed. Captured motion plays at natural speed unless a speed change is explicitly planned. Long frozen tails are flagged during preview.

Use the product's palette and typography as the visual starting point. The application occupies most of the screen during interaction. Headlines describe the user action or outcome. Architecture and verification details remain available in the evidence export and appear in the video only when they help explain the product.

The editor plans the hook, continuous user journey, visual changes, text holds, transitions and closing moment for each project. The timeline should support distinct compositions instead of requiring every scene to use the same panel. Existing compositions remain renderable.

## Audio

Plan a restrained original soundtrack and interaction effects aligned to visible events. Use the Sound plugin for generated music and effects. Keep audio optional in the composition and allow silent exports. Do not copy Brag's bundled audio.

## Loopline acceptance

Recapture the four workflows with visible cursor movement, progressive typing and smooth scrolling. Produce a new demo with large readable product footage, action-directed camera moves, a short opening and a concise ending. Preview action and result boundaries plus transitions, then inspect the rendered video. Preserve the earlier export for comparison.

Verification must confirm that all four flows still produce their expected results, cursor coordinates match the cropped region, masks remain applied, and camera framing preserves the relevant controls. Run the build and relevant integration checks. Deliver the MP4, composition, evidence and an honest account of remaining limitations.

The user approved this design. The implementation adds natural browser capture, continuous actions, a product presentation mode, camera keyframes, media trims, timed text/shape/media layers, project themes, original audio imports and timed audio effects. Existing evidence compositions remain supported.

Continuous journeys are configured as a single action with up to 32 steps. Each separate capture action still starts a fresh context. Composition uses validated timeline primitives rather than executing agent-supplied code. The Loopline evaluation is directed in this session using the normal MCP tools for capture, verification, composition and preview, with a direct call to the same renderer used to recover an interrupted export.
