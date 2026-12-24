# Demo history

Record each published demo and the changes that produced its final appearance. Add newer entries above older entries.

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

Backend presentation remains unfinished. API, Docker and Kafka evidence still uses generic field panels, with animations that largely follow list order. An event-driven backend presentation is proposed and has not been implemented.

An earlier 42-second frontend evaluation remains in the local ignored `.akira/frontend-evaluation/data/exports/` directory. Its small inset footage, generic headings, mechanical captions and isolated actions motivated this revision. That earlier video is not part of this GitHub upload.
