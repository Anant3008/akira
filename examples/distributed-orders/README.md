# Distributed order example

This local fixture accepts an order through HTTP, publishes an `OrderCreated` Kafka record, and logs the worker's processing result. Docker exposes the worker's state and lifecycle. The fixture deliberately includes a private field that the capture profile omits from public evidence.

Start the stack from the repository root.

```sh
docker compose -p akira-distributed -f examples/distributed-orders/compose.yaml up -d --build --wait
```

The API uses `127.0.0.1:43139` and the Kafka external listener uses `127.0.0.1:49092`. The capture profile expects the worker name produced by the `akira-distributed` Compose project. If you use a different project name, update its three Docker action container names.

Register Akira with the fixture's profile.

```sh
npm run build
node dist/cli.js init --harness codex --project "$PWD/examples/distributed-orders" --profile "$PWD/examples/distributed-orders/actions.json"
```

Use the printed registration command in the intended harness. Ask for a backend system demo of the API, Kafka event and Docker worker. Use `storyboard.json` as a starting point. For repeated captures, assign a fresh order ID consistently in the POST path, public field allowlists and match rules to avoid selecting an earlier run's Kafka record or log.

Select `direction.style="system"` during composition. Services can group the actions under meaningful labels.

```json
{
  "style": "system",
  "system": {
    "services": [
      { "id": "orders-api", "label": "Orders API", "actions": ["submit-order"] },
      { "id": "orders-topic", "label": "Order events", "actions": ["observe-order-event"] },
      { "id": "worker", "label": "Order worker", "actions": ["inspect-worker", "observe-worker-log", "observe-worker-events"] }
    ]
  }
}
```

Give state, log and lifecycle checks separate focal shots where useful. A lifecycle storyboard must expect the action you actually arrange before capture. A fresh container start and an explicit restart produce different final lifecycle actions. Capture a lifecycle within the configured lookback window.

The system view replays captured evidence with editorial timing. Kafka record timestamps, Docker lifecycle timestamps and capture observation times retain their own meanings. Moving links express shared identifier correlation and do not measure packet transit or prove causation.

[Backend demo](../../docs/demos/2026-12-24-distributed-backend-system-demo.mp4) · [Demo history](../../docs/demo-history.md)

Stop this fixture when finished.

```sh
docker compose -p akira-distributed -f examples/distributed-orders/compose.yaml down
```

## Expressive comparison edit

The [expressive storyboard](expressive-storyboard.json) plans the same API, Kafka, worker and lifecycle story with a deliberate worker restart. Arrange the restart within the lifecycle action's lookback window before capture. The [edit factory](expressive-edit.mjs) returns an edit plan when given the verified capture IDs as `api`, `kafka`, `worker`, `inspect` and `life`.

Use the service IDs `orders-api`, `orders-topic` and `worker` in direction.system.services, matching the mappings shown above. Reserve four seconds for the opening and three for the closing. The runtime scenes total 26 seconds, producing a 33-second comparison. Use the final worker status check as the closing evidence. The factory demonstrates free entity placement, persistent field identity, captured-value bindings, camera movement and transform keyframes.

The [backend editing guide](../../docs/backend-editing.md) documents the primitives and validation. The comparison uses a previously recorded order so the effect of the edit can be assessed against the earlier backend demo.

## Experiment narrative

Use [experiment-storyboard.json](experiment-storyboard.json) to explain the engineering question through baseline, intervention, observation and outcome beats. Capture `inspect-worker` before submitting the order, then collect the matching event and worker log. The declared baseline expects a running worker with zero restarts, so arrange a fresh disposable fixture or change the predeclared baseline before capture. Use a fresh order ID consistently in local profile and storyboard copies. Do not reuse an old message as evidence of a newly submitted order.

This storyboard assesses one correlated handoff. It does not claim a throughput improvement or loss-free delivery. See [backend experiment planning](../../docs/backend-experiments.md) for the specification, criterion statuses, measurement limitations and directing workflow.
