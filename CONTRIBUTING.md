# Contributing to Akira

Akira is an early-stage local MCP tool. Useful contributions include reproducible capture adapters, verification improvements, visual direction, recovery behavior and clearer examples.

## Start with the workflow

Read the [architecture](docs/architecture.md), then run the [basic order example](examples/orders/README.md). Keep generated sessions, raw captures, local profile overrides and exports under ignored `.akira/` directories. Commit only intentionally published demo assets.

## Local development

Use Node.js 24 or later:

```sh
npm ci
npm run build
npm test
```

Browser tests require Chrome/Chromium. To include them:

```sh
AKIRA_CHROME_PATH=/usr/bin/google-chrome npm test
```

Without `AKIRA_CHROME_PATH`, browser tests are skipped. Integration tests bind loopback ports and spawn local processes. Run focused checks for the behavior you change; report skipped checks and environmental failures accurately.

## Changes worth reviewing

Explain the concrete problem, resulting behavior and validation. Preserve compatibility with existing profiles and saved evidence when possible. Add regression coverage for logic, persistence and failure handling. For a visual change, inspect rendered previews and relevant transitions; still frames alone do not establish motion quality.

Claims in a demo must remain grounded in captured observations. Separate source-derived architecture, correlation and editorial animation from measured runtime behavior. Do not introduce automatic retries that can repeat an external mutation with an unknown outcome.

## Demos and documentation

Follow [AGENTS.md](AGENTS.md) when creating or materially changing a demo. Save published videos and posters under `docs/demos/`, update [demo history](docs/demo-history.md), record the changes that produced the result and include a reproducible profile when available. Label historical capture reuse and checks that were not performed.

Use the [documentation index](docs/README.md) for current guides. Dated proposals belong in `docs/design/`. Keep the root README focused on the project, featured demo and first-run path.
