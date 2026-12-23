# BB 0.52.0 built-in deployment recipe

The candidate targets BB 0.52.0 and SDK 0.6.255. Deployment requires separate
authorization and the integrated release gates. The [accepted stage](artifact-manifest.json)
contains only Questions and Tasks overrides. Automations stays on the pristine
built-in. The [rollback manifest](../../../bb-plugins/rollback/bb-0.52.0/manifest.json)
covers all three installed plugin directories, including package files, chunks,
and skills. This patch is plugin-only.

## Questions disposal gate

Require zero pending or resolving Questions forms **immediately before any
Questions artifact write and again immediately before Questions reload**. This
applies to rollback as well. BB 0.52.0 disposal aborts outstanding plugin tool
calls and interrupts owned interactions. The ACP inbox also lives in the
plugin instance. Restoring files cannot recover the interrupted forms or queue.
[Plugin disposal](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/server/src/services/plugins/plugin-runtime.ts#L2452-L2511)
and [interaction ownership](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/server/src/services/interactions/pending-interactions.ts#L775-L803).

For each pass, verify `bb --version` is 0.52.0 and use BB's read-only CLI:

1. Get `bb thread count --include-hidden --json` and record its `total`.
   Use the default unarchived scope across all projects, with no additional
   filters.
2. Enumerate `bb thread list --include-hidden --limit 200 --offset <offset> --json`
   at offsets 0, 200, and so on until the count is covered. Verify every page
   length against the count, require a unique valid ID for each unarchived
   thread, and check that an additional offset at the counted total is empty.
3. Run `bb thread interactions list <thread-id> --json` for every enumerated
   thread. The release lists both pending and resolving interactions. Inspect
   the plugin origin and record only thread ID, interaction ID, renderer ID,
   and status for each matching Questions form. Avoid persisting question
   payloads, answers, and thread titles.
4. Repeat the paged inventory and compare the complete unique ID sets. Confirm
   the count again. A missing or malformed response, a count or set mismatch,
   or any Questions form blocks the gate. Use a fresh metadata-only record for
   each pass.

A single 0.52.0 list call covers at most the default 200 threads. The earlier
0.49.0 single-list procedure cannot establish zero on 0.52.0. The sweep is
point-in-time evidence. Use a quiet window to minimize the interval between
the check and the operation. If a form appears, defer Questions and leave it
for the user. [Thread list](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/cli/src/commands/thread/list.ts),
[thread count](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/cli/src/commands/thread/count.ts),
[interaction inventory](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/server/src/services/interactions/pending-interactions.ts#L422-L428).

## Verify and deploy

Prepare the release toolchain with the source-pinned pnpm 12.26.0 on PATH.
On macOS the older pnpm 10 launcher can fail to auto-select that version with
`ENOEXEC`. Use the pinned executable directly. The following commands
only build and verify:

```sh
BB_PATCH_SOURCE_ROOT="$HOME/.bb/patch-sources/desktop-v0.52.0" npm run bb-plugins:sync -- --keep-workspace
PYTHONDONTWRITEBYTECODE=1 python3 bb-plugins/verify-artifacts.py docs/compatibility/bb-0.52.0/artifact-manifest.json
```

Sync puts each new build in a fresh stage. The accepted manifest points to the
reviewed stage. Use `--stage-root` to verify a relocated byte-identical stage.
Different bytes require a new reviewed manifest. The build receipt and both
six-file stage directories are pinned. The verifier checks the 33 pristine
files before any copy. The 0.52.0 catalog rejects sync's legacy `--deploy` flag.

Once authorized, verify the exact stage and current install, then pass the
Questions disposal gate before invoking the copy. Choose a fresh backup path.
The verifier copies and verifies the complete baseline there before applying
the 12 overrides. On a failed copy/readback it restores the baseline from that
backup. The copy and readback do not activate the built-ins.

```sh
PYTHONDONTWRITEBYTECODE=1 python3 bb-plugins/verify-artifacts.py docs/compatibility/bb-0.52.0/artifact-manifest.json --deploy --backup-root "$HOME/.bb/patch-backups/bb-0.52.0-reviewed-475"
PYTHONDONTWRITEBYTECODE=1 python3 bb-plugins/verify-artifacts.py docs/compatibility/bb-0.52.0/artifact-manifest.json --verify-installed
```

Repeat the Questions disposal gate immediately before `bb plugin reload ask-user-question`.
When safe to dispose the Tasks runtime, run `bb plugin reload tasks`. Both
reloads require authorization. Then confirm BB serves both new artifact sets,
and exercise ordinary required Questions, ACP per-answer delivery with another
question left pending, the thread-scoped Tasks read, and CLI dispatch parenting.
Validate rendered interactions and real ACP delivery separately from the source
test gates. No BB restart is required for these plugin-only changes.

## Rollback

Verify the retained pre-write backup against the 33-file rollback manifest
before restoring. If the backup is unavailable, unpack the
[versioned pristine archives](../../../bb-plugins/rollback/bb-0.52.0/README.md)
into a temporary app-shaped directory and verify them there first. Each archive
is rooted at its plugin directory and contains `dist/` plus the matching
top-level package file and any shipped skills. The default artifact verifier
accepts a candidate pristine tree via `--app-root` and checks it alongside the
stage.

Only after the Questions disposal gate, restore the reviewed Questions and
Tasks directories from that pristine tree. Run the default verifier against the
installation to confirm all 33 files and their exact paths before activation.
Repeat the gate immediately before a Questions reload. Leave Automations on
the verified pristine set. The Git rollback boundary is base
`42ee1a0a529af0aa9ba41dd0fcd516241e761261`. Reverting source and restoring
installed artifacts are separate operations.
