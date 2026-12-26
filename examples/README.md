# Runnable examples

Run commands from the Akira repository root. Each capture profile is trusted local configuration. Use a fresh transaction ID when demonstrating a new backend run, and stop disposable services afterward.

| Example | Demonstrates | Requirements beyond Akira |
| --- | --- | --- |
| [Basic orders](orders/README.md) | HTTP and terminal evidence, optional browser capture and repository exploration | Node.js; Chrome/FFmpeg for browser recording |
| [Order desk](order-desk/README.md) | Connected browser action, actual API exchange, Kafka event and worker result | Docker Compose, Chrome, FFmpeg |
| [Distributed orders](distributed-orders/README.md) | API/Kafka/Docker evidence, editable backend scenes and experiment narratives | Docker Compose |
| [Loopline](loopline/README.md) | Browsing, liking, posting and messaging in one frontend journey | Node.js, Chrome, FFmpeg |

## Choose a starting point

Start with **Basic orders** to understand the production phases with minimal setup. Use **Distributed orders** to explore backend observations and story planning. Use **Order desk** to reproduce the featured visual flow, or **Loopline** for frontend interaction.

Profiles are named `actions.json`; planned checks are in storyboard JSON files. Some examples also provide an edit factory returning composition inputs. Configure the profile through `akira init --profile` or `AKIRA_CAPTURE_PROFILE`.

The experiment example defines a bounded one-order handoff. It does not execute a performance benchmark. See [experiment planning](../docs/backend-experiments.md) before designing load, failure or recovery scenarios.

[Watch published demos](../docs/demo-history.md) · [Setup guide](../docs/getting-started.md)
