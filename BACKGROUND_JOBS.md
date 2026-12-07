# Background jobs API

Background execution is opt-in on `summon_expert`, `summon_experts`, and ordinary saved-team `summon_expert_team` calls. Omit `background` to keep synchronous behavior. Native AgentTeams already return dispatch receipts: omit `background` in native mode.

## Submit and read

Add `background: true` and, optionally, a session-scoped `key` to the usual arguments:

```json
{"expert":"Frontend Developer","task":"Review the supplied component","background":true,"key":"component-review"}
```

An accepted call returns a receipt such as `job: { jobId, status: "queued" }` and runtime evidence. The receipt confirms admission, not a completed analysis. A batch receipt initially has `results: []`.

Call `expert_job` from the same owning session to read the actual result:

```json
{"jobId":"<returned jobId>","action":"get"}
```

`action` defaults to `get`. The response contains `job` with `id`, `owner`, `status`, millisecond `createdAt`/`updatedAt` timestamps, and optional `result`, `error`, and `durabilityError`. Runtime evidence includes the immutable package build version (`agencyBuild`), observation time, owning session, activation support, and public PTC timeout values when available.

## Results and ownership

- Statuses are `queued`, `running`, `completed`, `failed`, `cancelled`, and `interrupted`. Treat the last four as terminal; inspect member-level failures even when a batch or team job completes.
- Single-expert results contain the expert and answer. Batch partials are in `result.results`; each entry carries its zero-based `inputIndex`, expert, success flag, answer, and optional error. Entries retain input order as members finish.
- Saved-team partials also retain member input order, slug, success flag, answer, and optional error. Empty or whitespace-only answers are failures. A finished team result contains the normal team report, including coverage.
- Results are JSON snapshot copies. Later reads or caller-side mutations do not change stored snapshots.
- Reads, cancellation, and keys are isolated to the owning session. A job ID from another owner returns `Job not found`.
- Reusing the same `key` with the same input returns the existing retained receipt. Reusing it with different input fails. Keys are nonblank strings of at most 256 characters; reuse protection lasts while the job is retained.

## Cancellation, shutdown, and restart

Cancel explicitly with `expert_job`:

```json
{"jobId":"<returned jobId>","action":"cancel"}
```

Cancellation is idempotent and preserves partial results already published. Late callback results cannot overwrite a terminal snapshot. An accepted background job uses its own cancellation signal and survives the original tool invocation ending; stopping its owning session or unloading the plugin cancels and drains its outstanding work. New work is rejected once shutdown starts.

The plugin allows at most four active jobs, uses four shared FIFO expert-execution slots, and retains up to 32 terminal history entries after callbacks release their resources. When the host provides a profile home, JSON snapshots are atomically persisted there as `agency-background-jobs.json`. On restart, persisted queued/running work becomes `interrupted`; it is not automatically resumed. Hosts without a profile home keep snapshots in memory only.

A failed snapshot write is reported through `durabilityError`; do not describe such a result as durably saved. A later history-maintenance failure is logged separately and preserves an already persisted terminal outcome.

Background mode requires a host `startActivation` API and an owning session. Synchronous delegation retains its older-host adapters.
