# Order desk

A light-themed browser workflow connected to a real API, Kafka topic and Docker worker. The video records Create order and View fulfillment, pauses the app while inspecting the matching backend evidence, then resumes the same source recording.

Start the disposable fixture from the repository root.

```bash
docker compose -p akira-order-desk -f examples/order-desk/compose.yaml up -d --build --wait
```

Open `http://127.0.0.1:43142`. Kafka is exposed on loopback port 49093. The worker health check waits for its Kafka consumer group assignment. Order state is held in memory; the API reads completed state from the worker over the internal Compose network. Restarting services clears that in-memory state. This is a development fixture.

Configure Akira with `AKIRA_CAPTURE_PROFILE` pointing to this directory's `actions.json` and `AKIRA_PROJECT_ROOT` pointing to this directory. Use `AKIRA_CHROME_PATH` if Chrome is installed outside Playwright's browser directory.

1. Create a focused session, enter EXPLORING, submit `storyboard.json`, then enter PLANNED and RECORDING.
2. Capture browser action `create-and-view` once. Its explicit request allowlist permits the actual POST to `/orders/demo-order-desk` and captures the subsequent GET. Read the artifact's `httpExchanges` and `stepTimes`.
3. Use `akira_extract_browser_http` on the POST exchange and the final GET whose body has `status: processed`. Use each exchange's actual zero-based index. These become `submit-order` and `lookup-order` evidence without sending another request.
4. Capture `observe-event`, `inspect-worker` and `observe-log`. Verify all six artifacts, then enter EDITING.
5. Call `buildOrderDeskEdit(state, browser)` from `edit.mjs`. Supply `state.browserId` and `state.captures`, an array of `{id, action}` for those captures. `browser` is the browser artifact's data. Optionally supply an imported, authorized `state.audioId`. The factory returns `editPlan`, `direction` and `story` for `akira_compose_demo`.
6. Preview action boundaries, all three inspection clicks, the Kafka payload and the returning browser result. Render and inspect the exported motion.

For a fresh transaction, set `DEMO_ORDER_ID` to a fresh `demo-...` ID when starting Compose and replace `demo-order-desk` with that same ID in local copies of the profile and storyboard. Keep the local copies in `.akira/`. Avoid reusing an ID when proving a new transaction because Kafka retains earlier records.

The browser cursor follows recorded mouse telemetry. Backend clicks are labeled guided inspection and reveal captured data. The smaller app is an already shown frozen frame. Backend timing is editorial, and matching identifiers establish correlation. The fixture includes a private marker in API, Kafka and log data to exercise public-field filtering; it is excluded from captured evidence.

Stop this fixture after the evaluation.

```bash
docker compose -p akira-order-desk -f examples/order-desk/compose.yaml stop
```
