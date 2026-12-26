# Capture profiles and evidence

A trusted operator supplies a JSON capture profile through `AKIRA_CAPTURE_PROFILE`. It defines named actions, permitted endpoints or scripts, public fields and approved identity fields. Start from the [example profiles](../examples/README.md).

## Evidence and local limits

Capture profiles are trusted local JSON files that define the actions the harness may run. HTTP actions target loopback URLs and do not follow redirects. Terminal actions execute configured Node scripts with fixed arguments and an empty inherited environment. Profiles explicitly allow which JSON fields may be saved; raw bodies, headers, and stderr text are discarded. Capture has per-action time and output limits.

Kafka capture uses a temporary consumer group, disables automatic offset commits, and disconnects after a bounded observation window. The current Kafka adapter expects a local unauthenticated broker advertising `127.0.0.1`. Docker capture reads configured container state, recent logs, and retained lifecycle events through the local socket.

Evidence is saved under the configured Akira data directory. With the defaults from `akira init`, the export is under `<project>/.akira/exports/<session-id>/<composition-id>/` and contains:

- `demo.mp4`
- `storyboard.json`
- `evidence.json`
- `composition.json`
- `captions.srt`
- `media/` when a scene includes captured browser media

The `akira_render_demo` response returns the exact export directory. Session records and JSON artifacts are stored alongside exports under `.akira/sessions.sqlite` and `.akira/artifacts/`.


## Action names and retries

HTTP aliases recorded through browser requests must be unique across the profile and cannot shadow configured actions. Verification selects one capture per named action; give successive baseline and outcome snapshots distinct action names.

Capture retries use a persisted operation key. Keep that key unchanged when recovering a lost response. Read [crash recovery](crash-recovery.md) before intentionally repeating an action.

[Back to documentation](README.md)
