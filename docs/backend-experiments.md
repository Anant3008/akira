# Backend experiments and evidence-linked stories

Use an experiment storyboard to explain an engineering behavior: what happens under a defined condition, what the system does, what was observed, and what that observation establishes. This is intended for backend projects such as async workers, distributed services and performance experiments.

## Planning contract

`akira_submit_storyboard` accepts an optional `experiment` specification. It includes a short `question`, a `workload` with a description and explicit bounds, `initialConditions`, an `intervention`, a persistent conceptual `anchor`, `measurements`, `successCriteria` and `limitations`.

Every experiment scene needs a `beat` with:

- `phase`: `baseline`, `intervention`, `observation` or `outcome`;
- `purpose`: the question this scene helps answer;
- `transition`: why the next beat follows;
- `evidenceCheckIndexes`: the scene checks supporting the beat.

All four phases must appear in order, with at least one scene each. Multiple scenes can use the same phase. References must exist. Criteria must include outcome evidence. A declared intervention action must be configured and checked by an intervention beat. The specification is a plan, not an executor: it does not run a workload, pause a service or change Kafka configuration itself.

The connected assistant plans the experiment and supplies the narrative copy. Existing configured capture tools collect evidence. Operator-arranged interventions remain explicit. Apply the capture operation-key rules when executing or retrying an intervention.

## Measurements and conclusions

A measurement references a numeric value check and declares a label, unit and collection window. Verification saves the actual observed value, artifact IDs, and whether it matched the expected value. A mismatch retains its actual value instead of substituting the planned value. Units and windows describe the planned measurement contract; this version does not independently validate their physical meaning or prove comparable sampling conditions.

Each success criterion references checks and receives one of three statuses:

| Status | Meaning |
| --- | --- |
| `supported` | All referenced checks passed. |
| `not_supported` | Required observations were present but at least one referenced check failed. |
| `missing_evidence` | A required observation or identifier was unavailable. |

Descriptions must faithfully explain the referenced checks. The validator does not interpret prose. Checks currently support equality and matching approved identifiers; thresholds, ratios, statistical significance and numeric comparisons between runs require additional verification logic before they can support a conclusion. Do not describe “lower latency” or “no message loss” using unrelated passing checks.

Failed checks keep the existing partial/blocked behavior. Unsupported scenes are omitted from the video, while experiment assessments and observed failure values remain in verification and evidence exports. Composition recomputes conclusions from check results. A supported criterion does not imply that every scene or baseline condition passed.

## Visual story

Composition retains the specification, assessment and each surviving beat. Automatic shots use the scene's narrative title and purpose. Expressive backend headers identify the experiment phase. System opening cards can introduce the question and workload; closing cards summarize criterion support and show the first declared limitation. Full limitations and untruncated conditions remain in the exported specification. Explicit direction still controls editorial copy.

The anchor establishes what should remain understandable across phases, such as one request identity or a workload. It is planning metadata; it does not create queue measurements or a chart. Existing verified identifier markers continue to show actual captured identities. Transition text is available to the director and future narration rather than rendered automatically as a factual claim.

## Worked async example

[experiment-storyboard.json](../examples/distributed-orders/experiment-storyboard.json) reuses the existing distributed-orders capture profile. It checks the worker baseline, submits one order, finds its matching Kafka event and assesses its processed worker log. Capture the baseline first, then submit and observe the order. Use a fresh order ID consistently in a local profile and arrange enough worker processing time before collecting its log.

This demonstrates one correlated handoff, not a load test or failure-injection benchmark. To test a queue pause, recovery or performance behavior, define suitable bounded operator-approved actions and capture actual measurements for each phase. Use distinct action names for successive snapshots because verification selects one capture per action. Reserve opening/closing time within the storyboard and project duration budget.
