# Crash recovery and safe retries

Akira preserves session phases and evidence in SQLite and local artifact files. A restarted server can continue using the same session ID and data directory. `akira_get_recovery_state` reports session state, artifact IDs, capture operations, the render lease expiry and whether an export checkpoint is available.

## Capture operations

Every `akira_capture_*` invocation claims an `operationKey` in SQLite before executing the configured action. Its default is `kind:action`, for example `http:submit-order`. Keep that key stable when retrying a request whose response was lost.

- A completed operation returns its saved artifact ID without executing again.
- An existing claim without a saved artifact blocks automatic replay. The process may have stopped before execution, after a POST reached the server, or while saving evidence. Akira cannot distinguish these outcomes reliably.
- If artifact publication succeeded just before a database rollback or process exit, retrying the same key reconciles the saved capture with the operation log.
- A key cannot be reused for a different action, storyboard or recording attempt. For an intentional recapture, supply a new key, such as `order-check-2`, after checking the target system. A new key authorizes a new execution; it is not a workaround for an unknown outcome.

For example, retry `akira_capture_http` with the same `{sessionId, action:"submit-order", operationKey:"create-order-1"}` after reconnecting. Read the recovery state if it reports an unknown outcome. Inspect the application's order state or logs before deciding whether a new capture is appropriate. Read-only captures also use this conservative rule.

These guarantees apply to Akira capture invocations within one retained session and data directory. They do not provide exactly-once delivery to an external service. A browser application may perform its own retries, and Akira does not add server idempotency support. Use an application's established idempotency mechanism where available. Clearing the operation database or starting a new session discards this protection for earlier actions.

## Rendering

Retry `akira_render_demo` with the same session and composition IDs. A SQLite lease permits one renderer to publish that composition. It is renewed every five seconds and expires after thirty seconds without renewal. An expired worker cannot renew its old lease or publish over the new owner.

A completed render is moved atomically into a `.ready-<composition-id>` directory before final publication. If the process exits after this checkpoint, retry publishes the completed files without rerendering. If publication succeeds before the completion transaction commits, retry recognizes the existing export and completes the session record. Retries of a completed export return the same file locations.

If the process stops before the finished checkpoint exists, Akira rerenders from saved evidence. It does not recapture browser actions or resend POST requests. Partial frame rendering is not resumed. A process killed before cleanup can leave a `.render-*` scratch directory; these are not reused as finished exports and should be removed only when no renderer is active. Render checkpoints must remain on the same filesystem as the export for atomic renames.

## Deadlines and limits

A timed-out session remains readable. Use `akira_resume_session` with its ID and `timeoutSeconds` to explicitly give it a new deadline. The phase, evidence and composition are preserved. Cancelled or completed sessions cannot be reopened with this tool.

The recovery protocol addresses process interruption and retries. It does not protect against manual file deletion, database corruption, disk failure or power loss. Keep the SQLite database and its artifacts together.
