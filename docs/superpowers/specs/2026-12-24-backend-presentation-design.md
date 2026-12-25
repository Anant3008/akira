# Backend presentation

Implement the event-driven backend direction discussed with the user. A request should remain recognizable as the video moves between the API, Kafka topic and worker. The intended viewer is someone seeing the software for the first time.

## Visual direction

Use a persistent service map and a large active work surface. An API appears as a request and response exchange. A Kafka topic appears as a partition with its captured record and offset. Docker appears as a container work surface with observed state, lifecycle events and filtered logs. A terminal appears as captured command output. Attention moves between services while the shared identifier connects the observations.

The example uses a deep navy background, pale blue protocol text, cyan for the API, amber for Kafka and violet for Docker. Display typography is compact sans serif, with monospace protocol and payload details. The moving correlated record is the visual signature. Status, payload and log reveals follow meaningful event milestones rather than list position.

## Data and timing

Preserve structured capture metadata in the composition, including request method/path, response status, capture start/duration, Kafka partition/offset/message timestamp, Docker state and lifecycle timestamps. Build timeline events only from artifacts supporting verified scenes. Build cross-service connections only from passed shared-identifier checks. Group observations by service identity, with optional editorial labels supplied by the director.

Captured source timestamps describe source events. Capture timestamps describe observation windows. Editorial replay positions describe presentation timing. Keep these distinct. Label the video as an evidence replay with editorial timing. A state snapshot does not establish a startup transition. A matched identifier establishes correlation, without proving exact transport timing or causation.

## Integration and validation

Add a system presentation mode to the existing composition tool and renderer. Preserve the earlier frontend mode and existing compositions. Keep the system map stable across scenes and allow the director to choose a focal verified artifact. Use the same replay model for previews, captions and final rendering.

Capture fresh evidence from the distributed-orders fixture, verify the API response, correlated Kafka message, Docker worker state, matching worker result and observed lifecycle. Preview event boundaries and correlation transitions, render a demo, inspect the export and update demo history with the resulting video and limitations. Test event provenance, correlation validation, ordering, source timing, grouping, and partial evidence handling.

## Implemented result

System presentation, structured observation metadata, event and correlation generation, source-specific work surfaces, caption cues and preview boundaries are implemented. The distributed evaluation produced a 33-second video using fresh verified captures. All 20 tests passed with browser checks enabled. See [demo history](../../demo-history.md) for the video, changes, validation and remaining limitations.
