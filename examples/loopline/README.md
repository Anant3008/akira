# Loopline frontend example

Loopline is a frontend-only social feed with fictional seeded posts, likes, a post composer and a local chat. Its original CSS illustrations and styling require no external assets. State resets in each new browser context. Accounts, persistence, a backend and delivery to another user are outside this fixture.

Start the fixture from the Akira repository root.

```sh
node examples/loopline/server.mjs
```

The app runs at `http://127.0.0.1:43141/`. Connect Akira using this capture profile.

```sh
npm run build
node dist/cli.js init --harness codex --project "$PWD/examples/loopline" --profile "$PWD/examples/loopline/actions.json"
```

Run the registration command printed by `init`, start a connected harness session and ask for a Loopline product demo using the `social-journey` action. Chrome or Playwright Chromium, Playwright's FFmpeg installation, system FFmpeg and ffprobe are needed for browser capture. Use `akira doctor` to inspect the local prerequisites.

The profile also provides `browse-feed`, `like-post`, `publish-post` and `send-chat` as independent captures. The combined action scrolls down and back, likes a post, types and publishes a caption, opens Messages, types a message and sends it in one context. Public fields are restricted to the fixture's expected values.

[Published demo](../../docs/demos/2026-12-24-loopline-frontend-product-demo.mp4) · [Changes and validation](../../docs/demo-history.md)
