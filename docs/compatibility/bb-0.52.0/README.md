# BB 0.52.0 built-in compatibility

BBPLUG-475 targets the exact `desktop-v0.52.0` source at
`d7a3c5d715c00f32decdbaf309e9b74e1ae89de7`, tree
`8ad57310fa8346375f7322632a5a8aaa2925cd30`, with SDK 0.6.255.
The Work Sidebar base is `42ee1a0a529af0aa9ba41dd0fcd516241e761261`.
The catalog builds from a fresh copy of the local pristine checkout.

| Capability | Disposition |
| --- | --- |
| Questions ACP queue | Rebased the plugin-only patch. The release's ordinary shared form keeps required answers. The server keeps native tool discovery, capability filtering, timeout settings, summaries, and reason-specific cancellation. The ACP queue keeps up to 32 pending questions and sends each validated answer agent-only through `threads.send({ mode: "auto" })`. A queue ID associates a card with its own inbox, so concurrent ordinary cards retain their required form and late closure of an old card cannot clear its replacement. [0.52 patch](../../../bb-plugins/ask-user-question/acp-continuation-v0.52.patch). |
| Tasks reads and CLI dispatch | Reuse the 0.49 patch unchanged. The bounded thread-scoped RPC reads matching task summaries and thread links through indexed queries. The verified CLI caller reaches delegate and SDK spawn as the parent. [Tasks patch and owning gate](../../../bb-plugins/tasks/README.md#mandatory-source-behavior-gate). |
| Automations | Keep retired and pristine. The native service accepts both standard and personal projects, and the prior audit obtained a successful read-only `proj_personal` GET. [Exact service](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/plugins/automations/src/service.ts#L571-L613). |
| HTTP navigation | Both existing gaps remain. The SDK follows the user's preference without an explicit inverse intent, and the left URL host has no in-app browser callback. [Compatibility watchlist](../../bb-compatibility-watchlist.md#bb-0520-audit). |

Native Questions detach the ordinary tool round trip and use a
`steer-if-supported` notice. The ACP patch retains the separate queue and
`auto` send path. The host still owns the first call's native detached response
and delivery policy. The ACP bridge tests exercise both in-prompt injection
and follow-up delivery on a fake agent without in-prompt steering. The plugin
harness separately tests registered tool and queue RPC behavior. [Native input detachment](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/server/src/services/plugins/plugin-api.ts#L719-L749),
[native notice mode](https://github.com/get-bb/bb/blob/d7a3c5d715c00f32decdbaf309e9b74e1ae89de7/apps/server/src/services/threads/parent-system-messages.ts#L149-L198).

## Source gates

- The previously cataloged Questions patch fails to apply to the pristine
  release. The current patch and unchanged Tasks patch both pass
  `git apply --check`. The Questions form regression first failed because the
  old adapter accessed the ACP inbox from an ordinary card.
- The exact pristine Tasks gate failed 20 of 24 before applying the retained
  patch. With it, all 24 pass. The gate exercises real Tasks SQLite queries,
  RPC methods, CLI caller context, delegation, and the SDK spawn boundary.
- The first native Tasks typecheck produced the same 12 Markdown serializer
  errors on pristine and patched source. Both official and target-CLI build
  probes also exposed unresolved `@tiptap/pm` imports from `tiptap-markdown`.
  With pnpm 12.26.0's workspace-local virtual store, the frozen lockfile
  resolves the editor's peer at `@tiptap/pm@3.35.1`. The catalog passes that
  setting through nested lifecycle commands. The normal native typecheck and
  both builds remain mandatory, with the shipped editor source untouched.
- The exact host's pending-interaction, plugin agent-tool, and send-dispatch
  suites pass 135 tests. The focused ACP bridge suite passes 12 steering tests.
  These checks exercise source and fake-agent boundaries.

The frozen catalog preflight passed 143 Questions tests and 396 Tasks tests,
including the 24 mandatory Tasks tests. Both native typechecks, dependency
builds, and target BB CLI builds passed. The 18 sync and 9 verifier tests
passed, along with archive extraction, copy, readback, and backup against an
isolated app fixture.

## Artifact gates and release limits

The [accepted artifact manifest](artifact-manifest.json) records the frozen
source candidate, stage directory, build receipt, and the 12 override files.
The [validation manifest](validation-manifest.json) records the gate results
and raw evidence archive. The stage verifier requires exact path sets, app
and server metadata, byte lengths, and hashes. Target builds also validate
that the emitted runtime `dist/package.json` matches the pristine install.
The pristine rollback covers 33 files including top-level plugin manifests,
Automations chunks, and shipped skills. [Rollback payload](../../../bb-plugins/rollback/bb-0.52.0/README.md).

The 33 pristine files and the installed app package match the cached ARM64
ZIP. Its SHA-512 matches local updater metadata, and strict deep code-signature
verification passes. This is local release provenance and does not establish
an independently attested source-to-binary build.

Staging did not write installed files, reload built-ins, restart BB, read or
change live forms, or manipulate the desktop UI. One diagnostic preflight
attempt fell back to an unintended read-only remote clone before it was
stopped. The catalog now requires the local source before invoking Git, and
the accepted stage uses the original local release checkout. Live ACP
delivery, rendered interaction acceptance, and the separate Work Sidebar SDK
integration are outside this worker's validation. The
[deployment recipe](DEPLOYMENT-READY.md) records the paged zero-form
disposal gate and the rollback procedure.
