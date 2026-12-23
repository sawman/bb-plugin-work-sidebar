# AskUserQuestion: ACP answer continuation

## Problem

ACP clients can time out an interactive MCP `tools/call` while the user is
reading the question. The form accepts a reply, but the expired tool call can
no longer return it to the waiting agent, requiring a manual Resume.

## Patch

For every provider with an ID beginning `acp-`, return after the question has
been rendered and retain `requestInput` without the original tool-call abort
signal. On submission, send the normalized answer to the same thread with
`threads.send({ mode: "auto" })`: it steers a live turn or starts an idle one.
Native-user-question providers remain excluded by their declared capability.

The normal host interaction is one form containing **one to four** independent
questions and returns one combined answer object. ACP calls append independent
questions to a per-thread inbox (bounded at 32). An overflowing batch is
rejected atomically rather than silently dropping questions. Each selected
answer is sent immediately while unanswered questions remain visible. The final
answer closes the display-only interaction without producing a duplicate
follow-up.

The current source patch is [acp-continuation-v0.47.patch](acp-continuation-v0.47.patch).
Historical release patches are retained below. It adds
coverage for Cursor, OpenCode, and a custom ACP provider, plus dismissal.
The versioned release criteria and live smoke matrix are in
[TEST-PLAN.md](TEST-PLAN.md).

## BB 0.52.0 compatibility

BB 0.52.0 retains the ACP queue in [the versioned patch](acp-continuation-v0.52.patch).
Shipped ordinary Questions keep the shared required form, native tool
discovery, submission summaries, and reason-specific cancellation. The patched
ACP renderer binds each inbox to its own display interaction and sends each
validated answer independently through `threads.send({ mode: "auto" })`.
See the [audit](../../docs/compatibility/bb-0.52.0/README.md) and
[disposal gate](../../docs/compatibility/bb-0.52.0/DEPLOYMENT-READY.md#questions-disposal-gate).

## BB 0.49.0 candidate audit (2026-11-12)

Exact `desktop-v0.49.0`, SHA `7b26cae79ec978fafd0a5db0e8517e94f12eb8f4`,
BB 0.49.0 / SDK 0.6.132. Retain plugin-only ACP queue in
[acp-continuation-v0.49.patch](acp-continuation-v0.49.patch). Rebase preserves the
release's required-answer adapter for ordinary shared QuestionForm; queued ACP
semantics, timeout and submission descriptions remain. Existing 0.47 patch fails
on 0.49 source and is not copied forward unchecked.

[Current audit and exact gates](../../docs/compatibility/bb-0.49.0/README.md),
[deployment-ready boundary](../../docs/compatibility/bb-0.49.0/DEPLOYMENT-READY.md),
and [version-matched rollback](../rollback/bb-0.49.0/README.md).
Root owns deployment and live acceptance; worker makes no installed writes or reload.

## BB 0.47.1 compatibility preflight (2026-10-26)

Exact `desktop-v0.47.1`, SHA `5e1acd765039e874643f34c4d35409e58484e408`,
BB 0.47.1 / SDK 0.6.79. Retain implementation; expand registered queue gates.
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
At that historical release, ACP Reply remained unverified because Cursor required
authentication; the pending question was not a waiver or pass. Current 0.47.1
delivery passed in 446, with rendered-button input still unverified.

## BB 0.46.0 compatibility preflight (2026-10-13)

Exact release source: `desktop-v0.46.0` at
`4c87fdec7b7effc022ff2ee31ec95c0a09c9ee62`, SDK `0.6.37`.
Source/API evidence and release dispositions are in
[`docs/compatibility/bb-0.46.0`](../../docs/compatibility/bb-0.46.0).
This worker stages artifacts only; integration, live acceptance, deployment,
reload, and final task completion belong to root. Historical audits below are
preserved. Pristine version-matched rollback packages and SHA-256 manifests:
[`rollback/bb-0.46.0`](../rollback/bb-0.46.0/README.md).

The new `acp-continuation-v0.46.patch` retains the bounded ACP queue while preserving shipped configurable timeouts, submission descriptions, and persisted ordinary shared QuestionForm. ACP keyboard behavior remains local; ordinary shortcuts are host-owned.

Final retained-patch catalog preflight passed on 2026-10-13: Questions 51 tests,
Tasks 412 tests, both typechecks, dependency/standalone builds, and BB/SDK metadata
checks. Stage: `/Users/matthewsaw/.bb/patch-staging/bb-0.46.0-2026-10-13T05-56-48-377Z`.
Exact paths and SHA-256 are recorded in
[`artifacts.json`](../../docs/compatibility/bb-0.46.0/artifacts.json). No deployment.

## BB 0.45.0 compatibility preflight

- Target: `builtin:ask-user-question` in BB `0.45.0`, SDK `0.6.15`, from
  `desktop-v0.45.0` at `129f621771a3e275773992db648316966ac207cf`.
- The 0.44 ACP queue patch applies unchanged; ordinary detached questions still do not supply the ACP multi-call queue.
- Non-deploy preflight on 2026-10-09 passed 43 serial plugin tests,
  typecheck, dependency and standalone builds, and target-CLI artifact metadata
  checks. All three plugin artifacts are staged at
  `/Users/matthewsaw/.bb/patch-staging/bb-0.45.0-2026-10-09T04-20-14-758Z`.
- This worker did not install, reload, or deploy. Previous deployment and
  rollback evidence below remains historical; these artifacts require root
  integration and deployment before being treated as active.

## BB 0.44.0 upgrade

- Target: `builtin:ask-user-question` in BB `0.44.0`, SDK `0.5.29`, from
  `desktop-v0.44.0` at `0baa605b32a00619c1d7e3f32be6553ebcf8244a`.
- BB changed shared UI import paths; the version-specific
  [0.44 patch](acp-continuation-v0.44.patch) retains the ACP queue and fixes
  the patched tests for the newer TypeScript compiler. No core artifact is
  patched.
- Exact-version preflight and deployment each passed 47 plugin tests,
  typecheck, build, and artifact metadata checks. Deployed 2026-09-29 with
  rollback backup
  `~/.bb/patch-backups/bb-0.44.0-2026-09-29T03-04-21-503Z`.
- The installed server artifact matches the staged SHA-256. A live ACP Reply
  smoke test was not run during this upgrade.

## BB 0.43.4 upgrade

- Target: `builtin:ask-user-question` in BB `0.43.4`, SDK `0.5.9`, from
  `desktop-v0.43.4` at `9b8c1d3457b00359af206e3fd423fe50520182c2`.
- The plugin-only ACP queue patch applies unchanged. Exact-version preflight
  and deployment passes each ran the plugin tests, typecheck, build, and
  artifact metadata check.
- Deployed 2026-09-23; rollback backup:
  `~/.bb/patch-backups/bb-0.43.4-2026-09-23T09-34-46-940Z`.

## BB 0.43.3 upgrade

- Target: `builtin:ask-user-question` inside BB `0.43.3`, SDK `0.4.104`.
- Verified source baseline: `desktop-v0.43.3` at
  `e865697f56bea89f3413dd4cc7fae964850d20a0`.
- BB now natively detaches ordinary `requestInput` calls and delivers their
  eventual result to the agent. The local patch is therefore plugin-only: it
  retains the ACP multi-call queue and auto-follow-up behavior, but no longer
  patches or deploys BB core artifacts.
- Preflight passed 45 serial plugin tests, typecheck, both plugin builds, and
  target-CLI artifact metadata validation.
- Deployed on 2026-09-21 with a version-matched rollback at
  `~/.bb/patch-backups/bb-0.43.3-2026-09-21T09-05-13-046Z`.

## Previous deployment

- BB 0.43.1 replaced all six built-in plugin `dist/*` artifacts plus
  `server/dist/start-server.js` and its source map.
- Historical 0.41.0 rollback payload:
  [`rollback/bb-0.41.0/`](rollback/bb-0.41.0/), verified by its
  [`manifest.json`](rollback/bb-0.41.0/manifest.json). The exact current
  0.43.1 pre-deploy payload is retained locally under `~/.bb/patch-backups/`;
  never apply the historical payload to a different BB version.
- Validation: 87 focused plugin tests, 108 focused core tests, plugin and core
  typechecks, builds, and exact staged/installed artifact checks. The previous
  release's live ACP Reply matrix remains the behavioral baseline.

## BB 0.43.1 upgrade

- Verified source baseline: `desktop-v0.43.1` at
  `267938526dfcbc0edb228ce827b5bec202c1af97`.
- Upstream moved ordinary question rendering and form state into shared UI,
  and moved request validation into SDK host policy. The continuation remains
  absent, so the patch was rebased to preserve the queue-aware form and extend
  the new normalized request path with the non-blocking flag.
- The preflight and deployment pass each passed 87 plugin tests and 108 core
  tests, both typechecks, and both builds. Installed core and plugin artifacts
  match the staged SHA-256 hashes exactly.

## BB 0.42.1 upgrade

- Verified source baseline: `desktop-v0.42.1` at
  `a4aa07f9ee3fdeb5716a26a368246ea1ef9e0b78`.
- BB 0.42.1 does not change this plugin, the relevant server tool-call path,
  or SDK 0.4.47. The patch still applies unchanged.
- The full 0.42.1 preflight and deployment pass each passed 101 core tests and
  87 plugin tests, both typechecks, and both builds. Verified BB 0.42.1 / SDK
  0.4.47 artifacts were deployed with a version-matched local backup; staged
  and installed checksums match exactly.

## Update procedure

1. Retire only after native ACP provides an equivalent bounded multi-call queue,
   per-answer automatic delivery with unanswered questions retained, and verified
   dismissal/retry/capability behavior. Ordinary detached requestInput alone is
   insufficient; root must validate native source/contract and live acceptance.
2. Otherwise run the cataloged sync job from the repository root. It checks the
   installed BB version, clones the matching `desktop-v<version>` tag, verifies
   every patch, runs focused tests/typechecks, and stages the built artifacts.
3. Review the exact release's accepted stage and use its strict artifact verifier
   and [deployment runbook](../../docs/compatibility/bb-0.52.0/DEPLOYMENT-READY.md).
   Root must pass the zero-pending/resolving-Questions-form gate before any
   Questions writes and again immediately before reload. Never use sync's
   unchecked `--deploy` copy path. Rollback uses only that release's full-set
   pristine payload and manifest, under the same disposal gate.
4. Root confirms live ACP per-answer delivery and retained unanswered questions,
   then updates this document and the compatibility watchlist in
   [`docs/bb-compatibility-watchlist.md`](../../docs/bb-compatibility-watchlist.md).
