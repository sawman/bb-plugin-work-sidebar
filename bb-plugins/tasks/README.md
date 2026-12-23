# Tasks: thread workflow

## Problem

The standard Tasks plugin had no bounded reverse lookup for the tasks attached
to one thread. Consumers had to list a project and probe every task's thread
links. Its CLI dispatch path also discarded the calling thread, producing a
top-level worker instead of a child of the thread that dispatched it.

## Patch

The patch adds the typed `listTasksForThread` RPC. It uses the indexed
`task_threads.thread_id` path, scopes results to one thread, defaults to live
tasks, supports an explicit status filter or completed inclusion, bounds the
result size, and returns only the matching task links.

`bb tasks dispatch` now passes the CLI context's `threadId` through the
existing delegation RPC to `threads.spawn`. A dispatch started from a thread
therefore preserves its parent relationship; non-CLI delegation is unchanged.

Work Sidebar now consumes this indexed RPC for the preview of five completed tasks. Preserve
that contract, or coordinate an equivalent native migration before retirement.
The project-wide Tasks pane remains a separate consumer.

## Mandatory source behavior gate

`bb-plugins:sync` now requires the catalog-selected
`tasks-thread-workflow-v1` profile for every versioned Tasks patch, before
**any** plugin/core artifact staging or deployment. The profile copies the
[native regression source](thread-workflow.behavior.test.ts.txt) into the
release-pinned disposable Tasks plugin, runs that file serially through the
release's own Vitest/SDK/SQLite dependencies, and requires a fresh JSON report
with all 24 tests passing and no skips/todos. The copied test also participates
in the ordinary Tasks suite and typecheck, then is removed. `.ts.txt` keeps
this release-local test out of Work Sidebar's separate suite/typecheck.
Missing/unknown profile, missing input/report, incomplete results or a version
mismatch fails closed. Existing immutable-source, upstream-suite, metadata and
artifact-verifier checks remain separate requirements.

The tests execute the real store, registered typed RPC, CLI and delegation
handlers. Coverage includes four pending statuses, done/canceled inclusion,
status/empty filters, recency order, cross-project thread/link scope, default
100 and maximum 500 limits, invalid bounds, and actual SQLite query plans for
both reverse reads using `idx_task_threads_thread`. A scoped read uses two
bounded data queries plus one label-hydration query and no host SDK calls.
CLI dispatch/alias exercise caller-parent forwarding all the way to spawn,
absent-caller omission, and spawn-error propagation without task advancement.
Only the host SDK boundary is fake; the Tasks implementations and DB are real.

All cataloged Tasks releases (0.42.0, 0.42.1, 0.43.1, 0.43.3, 0.43.4, 0.44.0,
0.45.0, 0.46.0, 0.46.1, 0.47.1, 0.49.0 and 0.52.0) explicitly select this shared seam profile.
There is no new dependency or historical bypass. Original native acceptance was **0.47.1**. The 0.49 audit repeats the same
24-test profile and both failure mutations against exact **0.49.0**; older
release suites/builds were not rerun or retrospectively certified. Their existing exact-source/patch checks still apply;
any incompatible patch, harness or profile blocks that release until reviewed.
A future catalog entry must explicitly select a reviewed profile.

Focused orchestration checks run the actual sync entrypoint against isolated
filesystem/tool fixtures, including its `--deploy` branch; no real app is
written or reloaded. Native failure proof uses the same mandatory pre-staging
boundary as sync: removing the Tasks patch or only CLI caller forwarding causes
real native failures and prevents entering the staging/deployment continuation.
The untouched patched workspace passes before and after both mutations.

```sh
node --test scripts/bb-plugin-patch-sync.test.mjs
# Private COPY of an existing 0.47.1 patched build workspace with deps:
printf 'BBPLUG-434 disposable\n' > "$DISPOSABLE_BB_SOURCE/.bb-catalog-disposable"
BB_PATCH_BEHAVIOR_TEST_SOURCE="$DISPOSABLE_BB_SOURCE" \
  BB_PATCH_BEHAVIOR_TEST_LOG_ROOT="$GATE_LOG_ROOT" \
  node --test scripts/bb-plugin-behavior-gates.native.test.mjs
```

The checked-in native mutation runner is pinned to 0.47.1. The 0.49 audit
retains its version/path-selected 0.49 copy and exact reports as task evidence;
the production pipeline uses the catalog-selected shared 24-test profile.

Never place the marker in pristine source or a shared/installed workspace.
The native acceptance runner intentionally mutates and restores only that private
copy; it does not install dependencies, build app artifacts, stage or deploy.
The [current audit](../../docs/compatibility/bb-0.47.1/README.md#mandatory-tasks-behavior-gate)
records validation and limits. The accepted artifact manifest and rollback
payload remain unchanged by this test-only catalog/pipeline change.

## BB 0.52.0 compatibility

The [0.49 source patch](thread-workflow-v0.49.patch) applies unchanged to exact
BB 0.52.0 and preserves the indexed thread read and CLI caller-parent
forwarding. The 0.52.0 catalog runs the same mandatory native behavior gate.
See the [audit](../../docs/compatibility/bb-0.52.0/README.md) and
[pristine rollback](../rollback/bb-0.52.0/README.md).

## BB 0.49.0 candidate audit (2026-11-12)

Exact `desktop-v0.49.0`, SHA `7b26cae79ec978fafd0a5db0e8517e94f12eb8f4`,
BB 0.49.0 / SDK 0.6.132. Retain indexed RPC and caller-parent forwarding in
[thread-workflow-v0.49.patch](thread-workflow-v0.49.patch). API/contract insertion
contexts changed; Sidebar's completed-task preview contract is preserved. The
mandatory 24-test native profile remains required before any staging.

[Current audit and exact gates](../../docs/compatibility/bb-0.49.0/README.md),
[deployment-ready boundary](../../docs/compatibility/bb-0.49.0/DEPLOYMENT-READY.md),
and [version-matched rollback](../rollback/bb-0.49.0/README.md).
Root owns deployment and live acceptance; worker makes no installed writes or reload.

## BB 0.47.1 compatibility preflight (2026-10-26)

Exact `desktop-v0.47.1`, SHA `5e1acd765039e874643f34c4d35409e58484e408`,
BB 0.47.1 / SDK 0.6.79. Retain unchanged plugin-only patch; actual service/CLI
eight-check probe passed separately from the shipped suite at the original
preflight. The mandatory 24-test source gate above was added subsequently;
that does not rewrite the original preflight/deployment evidence.
[Audit, gates and root deployment command](../../docs/compatibility/bb-0.47.1/README.md).
[Exact pristine rollback](../rollback/bb-0.47.1/README.md). Worker preflight
staged only; root subsequently deployed Questions/Tasks with pristine Automations.
See the [current deployment and acceptance record](../../docs/compatibility/bb-0.47.1/DEPLOYMENT.md).
No core artifacts; deployment reproduction requires a pristine installation.

## BB 0.46.1 compatibility preflight (2026-10-20)

Exact release `desktop-v0.46.1` at
`411eac54ac16d0a3cb57d1de8396d37564884a73`, target BB `0.46.1` / SDK `0.6.49`.
Retain the existing plugin-only patch unchanged.
Evidence, source deltas, gates, staged hashes and root deployment instructions:
[0.46.1 audit](../../docs/compatibility/bb-0.46.1/README.md).
[Pristine rollback](../rollback/bb-0.46.1/README.md) is version-matched.
Historical worker preflight above staged only. Root subsequently deployed;
see the [0.46.1 deployment and acceptance record](../../docs/compatibility/bb-0.46.1/DEPLOYMENT.md)
for final installed hashes, repeated gates and live limits.
The live reverse RPC now succeeds and supplies the scoped preview of five
completed tasks; exhaustive interaction-state coverage remains incomplete.

## BB 0.46.0 compatibility preflight (2026-10-13)

Exact release source: `desktop-v0.46.0` at
`4c87fdec7b7effc022ff2ee31ec95c0a09c9ee62`, SDK `0.6.37`.
Source/API evidence and release dispositions are in
[`docs/compatibility/bb-0.46.0`](../../docs/compatibility/bb-0.46.0).
This worker stages artifacts only; integration, live acceptance, deployment,
reload, and final task completion belong to root. Historical audits below are
preserved. Pristine version-matched rollback packages and SHA-256 manifests:
[`rollback/bb-0.46.0`](../rollback/bb-0.46.0/README.md).

Retain the existing patch unchanged: the indexed thread-task read and caller-parent forwarding are still absent in the shipped contract/CLI/delegate.

Final retained-patch catalog preflight passed on 2026-10-13: Questions 51 tests,
Tasks 412 tests, both typechecks, dependency/standalone builds, and BB/SDK metadata
checks. Stage: `/Users/matthewsaw/.bb/patch-staging/bb-0.46.0-2026-10-13T05-56-48-377Z`.
Exact paths and SHA-256 are recorded in
[`artifacts.json`](../../docs/compatibility/bb-0.46.0/artifacts.json). No deployment.

## BB 0.45.0 compatibility preflight

- Target: `builtin:tasks` in BB `0.45.0`, SDK `0.6.15`, from
  `desktop-v0.45.0` at `129f621771a3e275773992db648316966ac207cf`.
- The patch retains its behavior. Import/export hunk context was shortened around the upstream MoveTaskToProjectResult import and moveTaskToProject export additions. The shared patch also passes `git apply --check` on exact 0.44 source `0baa605b32a00619c1d7e3f32be6553ebcf8244a`.
- Non-deploy preflight on 2026-10-09 passed 412 serial plugin tests,
  typecheck, dependency and standalone builds, and target-CLI artifact metadata
  checks. All three plugin artifacts are staged at
  `/Users/matthewsaw/.bb/patch-staging/bb-0.45.0-2026-10-09T04-20-14-758Z`.
- This worker did not install, reload, or deploy. Previous deployment and
  rollback evidence below remains historical; these artifacts require root
  integration and deployment before being treated as active.

## BB 0.44.0 upgrade

- Target: `builtin:tasks` in BB `0.44.0`, SDK `0.5.29`, from
  `desktop-v0.44.0` at `0baa605b32a00619c1d7e3f32be6553ebcf8244a`.
- The indexed read and CLI caller-thread forwarding patch applies unchanged.
  Exact-version preflight and deployment each passed 394 plugin tests,
  typecheck, build, and artifact metadata checks. Deployed 2026-09-29 with
  rollback backup
  `~/.bb/patch-backups/bb-0.44.0-2026-09-29T03-04-21-503Z`.
- The installed server artifact matches the staged SHA-256.

## BB 0.43.4 upgrade

- Target: `builtin:tasks` in BB `0.43.4`, SDK `0.5.9`, from
  `desktop-v0.43.4` at `9b8c1d3457b00359af206e3fd423fe50520182c2`.
- The indexed thread read and CLI caller-thread forwarding still apply
  unchanged. Exact-version preflight and deployment passes each ran the Tasks
  suite, typecheck, build, and artifact metadata check.
- Deployed 2026-09-23 with the version-matched backup in the patch catalog.

## BB 0.43.3 upgrade

- Target: `builtin:tasks` inside BB `0.43.3`, SDK `0.4.104`.
- Verified source baseline: `desktop-v0.43.3` at
  `e865697f56bea89f3413dd4cc7fae964850d20a0`.
- Source patch: [thread-workflow.patch](thread-workflow.patch).
- Coverage includes database filtering and link scoping, typed RPC validation
  and label hydration, direct delegation, and CLI parent forwarding.
- BB 0.43.3 rewrote the CLI command surface; the patch was reimplemented as
  the same narrow RPC and parent-forwarding additions. Preflight passed 393
  serial tests, typecheck, both plugin builds, and target-CLI metadata checks.
- Deployed on 2026-09-21 with the version-matched rollback recorded in the
  patch catalog.

## BB 0.43.1 upgrade

- Upstream expanded project-list pagination but still exposes neither the
  indexed `listTasksForThread` RPC nor CLI caller-thread forwarding.
- The patch was rebased without changing its behavior. The preflight and
  deployment pass each passed 391 serial tests, typecheck, and build; installed
  artifacts match the staged SHA-256 hashes.

## BB 0.42.1 upgrade

- Verified source baseline: `desktop-v0.42.1` at
  `a4aa07f9ee3fdeb5716a26a368246ea1ef9e0b78`.
- BB 0.42.1 does not change the Tasks plugin or SDK 0.4.47. The patch still
  applies unchanged and remains necessary.
- The full 0.42.1 preflight and deployment pass each passed 368 plugin tests,
  typecheck, and build. The resulting BB 0.42.1 / SDK 0.4.47 artifacts were
  deployed with a version-matched local backup and exact checksum parity.

## Update procedure

Run the cataloged sync job from the repository root. It applies this patch to
the immutable source tag, runs the mandatory native behavior gate and Tasks
suite serially (to avoid upstream shared-browser-storage races), typechecks,
builds, validates metadata, then stages the artifacts. Review the stage before
deployment through the release-specific runbook and separate artifact verifier:

```sh
npm run bb-plugins:sync
```

Do not use sync's historical unchecked `--deploy` copy path. Questions writes/reload
require the current audit's zero-pending/resolving-form disposal gate.

Retire the patch once upstream exposes an equivalent indexed thread-task read
and CLI dispatch forwards its caller thread. Track that decision in
[`docs/bb-compatibility-watchlist.md`](../../docs/bb-compatibility-watchlist.md).
