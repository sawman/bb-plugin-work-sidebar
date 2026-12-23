# Local BB plugin patches

BB 0.52.0 uses SDK 0.6.255. The retained Questions and Tasks patches are
cataloged against the exact desktop release. Automations remains retired.
The [0.52.0 audit](../docs/compatibility/bb-0.52.0/README.md) records the
candidate, validation, and limits. Use the
[accepted stage](../docs/compatibility/bb-0.52.0/artifact-manifest.json),
[deployment recipe](../docs/compatibility/bb-0.52.0/DEPLOYMENT-READY.md), and
[pristine rollback](rollback/bb-0.52.0/README.md).
The [mandatory verifier](verify-artifacts.py) checks exact stage and installed
directories and every byte. Questions writes and reload require the separate
zero-pending/resolving-form inventory across all pages.

The [0.49.0 audit](../docs/compatibility/bb-0.49.0/README.md) preserves the
prior release's candidate and its own deployment boundary.

Historical 0.47.1 deployment remains in its
[deployment record](../docs/compatibility/bb-0.47.1/DEPLOYMENT.md), including live
ACP delivery and explicit UI limits; it is not current 0.49 acceptance. Historical
430 was superseded by 446, not retrospectively passed.

This directory is the versioned catalog for patches applied to BB's bundled
plugins. It is not a second plugin registry and it is not the work queue—BB
Tasks remains the source of truth for active implementation work.

Each patch directory contains its source-level patch, the exact built-in target,
the installed BB/SDK version, regression coverage, removal condition, and a
version-pinned rollback artifact. On a BB update, rebase or retire each patch
before relying on the new app.

`~/.bb/patch-backups/` is a convenient local backup made immediately before a
deployment. The canonical rollback payload and its checksums live here in Git,
so an emergency rollback is reproducible on another machine with the exact
matching BB version. Tracked rollback coverage is explicit: historical 0.41
payloads for Questions/Automations and [0.45 packages for all three plugins](rollback/bb-0.45.0/README.md).
Matching archives also cover [0.46.0](rollback/bb-0.46.0/README.md),
[0.46.1](rollback/bb-0.46.1/README.md) and
[0.47.1](rollback/bb-0.47.1/README.md) and
[0.49.0](rollback/bb-0.49.0/README.md) and [0.52.0](rollback/bb-0.52.0/README.md). Other historical deployments have local
backups only; never use a different BB version's rollback payload.

Historical BB 0.46.1 deployment on 2026-10-20 is preserved in
[its deployment record](../docs/compatibility/bb-0.46.1/DEPLOYMENT.md) and
[worker audit](../docs/compatibility/bb-0.46.1/README.md), including its unverified
ACP Reply limit at that time. Its [rollback packages](rollback/bb-0.46.1/README.md)
remain version-specific; 0.47.1 acceptance does not rewrite that history.
`BB_PATCH_SOURCE_ROOT` selects an already-fetched local release checkout for
preflight; its HEAD must match the catalog's immutable source commit.

| Built-in plugin | Patch | Status |
| --- | --- | --- |
| `ask-user-question` | [ACP answer continuation](ask-user-question/README.md) | BB 0.52.0 staging candidate |
| `automations` | [Personal-project availability](automations/README.md) | Retired; keep pristine built-in |
| `tasks` | [Thread workflow](tasks/README.md) | BB 0.52.0 staging candidate, indexed RPC and caller parenting retained |

Deployment on 2026-10-09 reran the exact-source preflight (43 Questions, 136
Automations, 412 Tasks tests, plus typechecks/builds). All installed artifacts
match the verified stage byte-for-byte. Backup packages above record the
version-matched pre-deployment artifacts and SHA-256 checksums.

Run `BB_PATCH_SOURCE_ROOT="$HOME/.bb/patch-sources/desktop-v0.52.0" npm run bb-plugins:sync`
for the non-mutating 0.52.0 source, test, and build pass.
Every cataloged Tasks patch now selects a [mandatory native behavior gate](tasks/README.md#mandatory-source-behavior-gate),
which must pass before any artifact staging/deployment. It supplements the
upstream suite and the separate exact-byte artifact verifier; historical
preflight counts above are not evidence that the new gate ran then.
For deployment or rollback, use the exact release's reviewed runbook and
mandatory verifier. The 0.52.0 catalog requires the exact local source and
rejects sync's historical deployment flag. Never use a
rollback payload from a different BB version.

To preflight a downloaded desktop update before it becomes the running app,
set `BB_APP_ROOT` to that bundle's unpacked `bb-app` directory. The sync uses
the target bundle's own CLI for plugin artifact metadata, so the stage is
versioned for that update rather than whichever BB process is currently live.
