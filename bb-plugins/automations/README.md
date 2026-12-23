# Automations: personal-project availability

## Problem

The built-in Automations plugin rejected the personal project because
`projects.get({ projectId })` did not return it, despite the SDK listing the
same non-deleted project when called with `includePersonal: true`.

## Patch

When the direct lookup fails, the plugin checks the personal-inclusive project
list for the same active ID. It preserves the original direct-lookup error for
missing, deleted, or unreadable projects. The source patch is
[personal-projects.patch](personal-projects.patch).

## BB 0.52.0 compatibility

Keep the built-in pristine on BB 0.52.0. Native `projects.get` and the
Automations service support personal projects. See the
[exact release audit](../../docs/compatibility/bb-0.52.0/README.md) and
[pristine rollback](../rollback/bb-0.52.0/README.md).

## BB 0.49.0 candidate audit (2026-11-12)

Exact `desktop-v0.49.0`, SHA `7b26cae79ec978fafd0a5db0e8517e94f12eb8f4`,
BB 0.49.0 / SDK 0.6.132. Keep pristine and retired. Exact native service explicitly
accepts personal projects; read-only live `proj_personal` succeeds. No automation
was created or changed.

[Current audit and exact gates](../../docs/compatibility/bb-0.49.0/README.md),
[deployment-ready boundary](../../docs/compatibility/bb-0.49.0/DEPLOYMENT-READY.md),
and [version-matched rollback](../rollback/bb-0.49.0/README.md).
Root owns deployment and live acceptance; worker makes no installed writes or reload.

## BB 0.47.1 compatibility preflight (2026-10-26)

Exact `desktop-v0.47.1`, SHA `5e1acd765039e874643f34c4d35409e58484e408`,
BB 0.47.1 / SDK 0.6.79. Keep pristine; native personal-project support remains.
[Audit, gates and root deployment command](../../docs/compatibility/bb-0.47.1/README.md).
[Exact pristine rollback](../rollback/bb-0.47.1/README.md). Worker preflight
staged only; root subsequently deployed Questions/Tasks with pristine Automations.
See the [current deployment and acceptance record](../../docs/compatibility/bb-0.47.1/DEPLOYMENT.md).
No core artifacts; deployment reproduction requires a pristine installation.

## BB 0.46.1 compatibility preflight (2026-10-20)

Exact release `desktop-v0.46.1` at
`411eac54ac16d0a3cb57d1de8396d37564884a73`, target BB `0.46.1` / SDK `0.6.49`.
Keep the pristine built-in; the personal-project patch remains retired.
Evidence, source deltas, gates, staged hashes and root deployment instructions:
[0.46.1 audit](../../docs/compatibility/bb-0.46.1/README.md).
[Pristine rollback](../rollback/bb-0.46.1/README.md) is version-matched.
Root owns deployment and live acceptance; this worker stages only.

## BB 0.46.0 compatibility preflight (2026-10-13)

Exact release source: `desktop-v0.46.0` at
`4c87fdec7b7effc022ff2ee31ec95c0a09c9ee62`, SDK `0.6.37`.
Source/API evidence and release dispositions are in
[`docs/compatibility/bb-0.46.0`](../../docs/compatibility/bb-0.46.0).
This worker stages artifacts only; integration, live acceptance, deployment,
reload, and final task completion belong to root. Historical audits below are
preserved. Pristine version-matched rollback packages and SHA-256 manifests:
[`rollback/bb-0.46.0`](../rollback/bb-0.46.0/README.md).

Retired for 0.46 by root decision. The plugin uses direct `projects.get`, but
exact release GET projects/:id now accepts any nondeleted project via
`requirePublicProject`; database lookup does not filter out kind:personal.
The live read `bb project show proj_personal --json` succeeds with kind:personal
(evidence in the 0.46 audit). The historical fallback file is preserved and
excluded from the 0.46 deployment plan. Root keeps the pristine bundled plugin;
no automation was created to test this read-only compatibility decision.

## BB 0.45.0 compatibility preflight

- Target: `builtin:automations` in BB `0.45.0`, SDK `0.6.15`, from
  `desktop-v0.45.0` at `129f621771a3e275773992db648316966ac207cf`.
- The personal-project fallback applies unchanged; upstream creation still uses only the direct project lookup.
- Non-deploy preflight on 2026-10-09 passed 136 serial plugin tests,
  typecheck, dependency and standalone builds, and target-CLI artifact metadata
  checks. All three plugin artifacts are staged at
  `/Users/matthewsaw/.bb/patch-staging/bb-0.45.0-2026-10-09T04-20-14-758Z`.
- This worker did not install, reload, or deploy. Previous deployment and
  rollback evidence below remains historical; these artifacts require root
  integration and deployment before being treated as active.

## BB 0.44.0 upgrade

- Target: `builtin:automations` in BB `0.44.0`, SDK `0.5.29`, from
  `desktop-v0.44.0` at `0baa605b32a00619c1d7e3f32be6553ebcf8244a`.
- The personal-project fallback still applies unchanged. Exact-version
  preflight and deployment passed plugin tests, typecheck, build, and artifact
  metadata checks. Deployed 2026-09-29 with rollback backup
  `~/.bb/patch-backups/bb-0.44.0-2026-09-29T03-04-21-503Z`.
- The installed server artifact matches the staged SHA-256.

## BB 0.43.4 upgrade

- Target: `builtin:automations` in BB `0.43.4`, SDK `0.5.9`, from
  `desktop-v0.43.4` at `9b8c1d3457b00359af206e3fd423fe50520182c2`.
- The personal-project fallback still applies unchanged. Exact-version
  preflight and deployment passes each ran its tests, typecheck, build, and
  artifact metadata check.
- Deployed 2026-09-23 with the version-matched backup in the patch catalog.

## BB 0.43.3 upgrade

- Target: `builtin:automations` inside BB `0.43.3`, SDK `0.4.104`.
- Verified source baseline: `desktop-v0.43.3` at
  `e865697f56bea89f3413dd4cc7fae964850d20a0`.
- Direct project lookup still omits personal projects; the bounded fallback
  remains necessary. Preflight passed 105 serial tests, typecheck, both
  plugin builds, and target-CLI artifact metadata validation.
- Deployed on 2026-09-21 with the version-matched rollback recorded in the
  patch catalog.

## BB 0.43.1 upgrade

- The personal-inclusive overview read remains upstream, but creation still
  relies solely on `projects.get` and rejects the personal project.
- The patch was rebased over the new error-normalization code. The preflight
  and deployment pass each passed 81 tests, typecheck, and build; installed
  artifacts match the staged SHA-256 hashes.

## BB 0.42.1 upgrade

- Verified source baseline: `desktop-v0.42.1` at
  `a4aa07f9ee3fdeb5716a26a368246ea1ef9e0b78`.
- BB 0.42.1 does not change the Automations plugin or SDK 0.4.47. The patch
  still applies unchanged.
- The full 0.42.1 preflight and deployment pass each passed 81 plugin tests,
  typecheck, and build. The resulting BB 0.42.1 / SDK 0.4.47 artifacts were
  deployed with a version-matched local backup and exact checksum parity.

## Update procedure

Automations is retired from the current patch plan. Keep its built-in artifacts
pristine; do not deploy the historical personal-project patch. On each release,
verify native personal-project availability, run the pristine plugin's focused
suite/typecheck/build, and verify the installed set against that exact release.

Run `npm run bb-plugins:sync` for retained Questions/Tasks source gates. A missing
catalog entry fails closed. Root deployment uses only the exact release's strict
[artifact verifier and runbook](../../docs/compatibility/bb-0.52.0/DEPLOYMENT-READY.md),
which preserve Automations' complete pristine set. Never use sync's unchecked
`--deploy` copy path or restore another release's rollback payload.
