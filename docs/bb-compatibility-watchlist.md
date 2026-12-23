# BB COMPATIBILITY WATCHLIST

This is compatibility documentation only, not the repository work queue. BB Tasks remains the source of truth for repository work.

## Release-check procedure

When BB releases a new version, verify its Tasks plugin and SDK surface before
removing any item below. Re-run the linked searches against the current open
issues and pull requests, then confirm the shipped API through a typed plugin
test—not just a changelog entry.

Last checked on 2026-12-23 against BB 0.52.0 / SDK 0.6.255.

## BB 0.52.0 audit

The exact release still needs the bounded ACP question queue and the two Tasks
capabilities. ACP can steer providers that advertise in-prompt support, and
ordinary Questions detach tool calls through native notices. The plugin queue
still supplies independent per-answer auto-send. Tasks still lacks an exposed
thread-indexed RPC and drops the caller thread when the built-in CLI delegates.
Native Automations already accepts personal projects, so keep it pristine.

The two HTTP navigation gaps remain. SDK `openUrl` only follows the browser
preference, and the left sidebar's app-wide URL host has no in-app browser
callback. The right-panel URL host supplies one. Upstream issue and PR status
was left at the last recorded check. [Exact source and stage evidence](compatibility/bb-0.52.0/README.md).

BB 0.52.0 paginates native thread inventory. Apply the updated Questions
disposal gate before any Questions write or reload. [Deployment recipe](compatibility/bb-0.52.0/DEPLOYMENT-READY.md).

## BB 0.49.0 audit

Audited immutable `desktop-v0.49.0` at
`7b26cae79ec978fafd0a5db0e8517e94f12eb8f4`, source SDK 0.6.132 and installed
artifact metadata 0.6.132. All five remaining gaps are still absent at their
owning shipped boundaries. Retain Questions ACP queue and Tasks indexed read
plus caller-parent forwarding. Preserve Sidebar's `listTasksForThread` consumer
until an equivalent native migration is verified. Automations stays retired and
pristine; exact service accepts personal projects and live `proj_personal` GET
succeeds. No automation or user form was created/changed.

Both old patch contexts fail against 0.49 and have explicit versioned rebases;
Questions preserves the release's ordinary required-answer shared-form adapter.
[Audit, exact source and validation](compatibility/bb-0.49.0/README.md),
[deployment-ready gate](compatibility/bb-0.49.0/DEPLOYMENT-READY.md), and
[rollback](../bb-plugins/rollback/bb-0.49.0/README.md) distinguish worker staging
from root deployment/live acceptance. No installed writes/reload/restart or UI
mutation occurred. Sidebar SDK migration evidence belongs to BBPLUG-466.

One bounded primary GraphQL request refreshed #1978 (closed), #2200 and #2836
(open), exact indexed-RPC issue/PR search (zero results) and ACP/question/queue
search (three unrelated open hits). Source establishes the missing behavior;
search absence alone does not. No quota polling, broad query loop or remote
write. All remote windows used verified sawman and restored verified matthew-se.

Inverse HTTP navigation remains preference-only `openUrl(url)` with no effective
preference getter or explicit in-app HTTP intent. App-wide URL host still has a
null browser default, while right-panel host supplies `openBrowser`; no private
storage workaround or broad host patch is introduced. Native same-provider
live-parent defaults now include serviceTier as well as model/reasoning, unlike
the preserved 0.47 audit; provider/fast-tier constraints still apply. This is
separate from Tasks' missing caller forwarding. Historical acceptance below does
not certify this release; root owns final 0.49 runtime/visual acceptance.

## BB 0.47.1 audit

Audited immutable `desktop-v0.47.1` at
`5e1acd765039e874643f34c4d35409e58484e408` and independently installed SDK
0.6.79 declarations. All five remaining gaps below are still absent. Retain
Questions and Tasks; preserve the Sidebar indexed-read consumer until an
equivalent native migration. Automations stays retired and pristine. Exact
source, refreshed primary issue/PR searches, rollback/staged hashes, strict
artifact verifier and compressed raw evidence are in the
[0.47.1 audit](compatibility/bb-0.47.1/README.md). Root subsequently deployed;
see the [deployment record](compatibility/bb-0.47.1/DEPLOYMENT.md) for current
installed and bounded acceptance evidence.

Catalog preflight passes Questions141/Tasks410 plus typechecks/builds; actual
registered Tasks eight-check probe passes separately. Pristine Automations143
and actual core interaction/dispatch/parent-default78 tests pass. Root's final
combined Sidebar suite passed 121 files/929 tests. Live ACP delivery
passed in 446; 430 was superseded, not retrospectively passed. Rendered-form
pointer/keyboard submission and other explicit live limits remain unverified;
mandatory Tasks pipeline (434), Mermaid (433) and restore (414) remain separate.

Parent provider/model/reasoning inheritance is now implemented; the generic
guide wording already existed in 0.46.1 despite its older implementation.
Parent service tier is not copied: project/product defaults still supply it.
Environment PR status now belongs to `bb--github-pr-status` keyed RPC; the
reviewed Sidebar migration is deployed. No speculative feature or Human task
reassignment.

## BB 0.46.1 audit

Audited immutable `desktop-v0.46.1` at
`411eac54ac16d0a3cb57d1de8396d37564884a73`, SDK 0.6.49. All five
remaining capabilities are still absent in shipped source. Questions and Tasks
patches apply unchanged; Automations remains pristine with native personal
project support. Work Sidebar now consumes patched `listTasksForThread` for
the preview of five completed tasks, so preserve that RPC until an equivalent native migration.
Exact source links/hashes, release deltas, refreshed primary issue/PR searches,
rollback/stage metadata, validation and root-owned live limits are in the
[0.46.1 audit](compatibility/bb-0.46.1/README.md).

The SDK adds code-fence rendering, save-file downloads, session option forwarding
and a thread-action state group; Tasks accepts provider-defined reasoning IDs.
These are documented opportunities, not speculative product changes. Existing
host Markdown also routes Mermaid fences through MarkdownPreview to a lazy
host Mermaid renderer. Inbox currently intercepts those fences; a scoped
root-owned follow-up can verify live rendering and adopt host Markdown without
bundling Mermaid. This is not claimed as new in 0.46.1; codeFenceRenderer
excludes plugin Markdown. Exact paths and immutable links are in the audit.
#1978 is closed; #2200 and #2836 remain open. No Human work is included.

## BB 0.46.0 audit

Audited immutable `desktop-v0.46.0` at
`4c87fdec7b7effc022ff2ee31ec95c0a09c9ee62` and published SDK 0.6.37 on
2026-10-13. Exact source URLs/checksums, current issue/PR query results, API
migrations, and every watchlist disposition are recorded in the
[0.46 audit](compatibility/bb-0.46.0/README.md).

The five remaining watchlist capabilities are absent in the shipped release.
Retain the ACP queue, indexed thread-task read, and Tasks CLI parenting patch.
Retire Automations by root decision: exact native GET accepts the personal
project and live proj_personal read succeeds with kind:personal. This corrects
the direct-lookup inference in historical audits; those audits are preserved. Questions is rebased in a new
0.46 patch preserving configurable timeout, submission summaries, and the
persisted shared ordinary form; Tasks applies unchanged. Automations stays pristine. Existing
0.45 and older audits/patches remain historical. Issue #1978 remains closed;
#2200 and #2836 remain open. Focused open issue/PR searches found no
listTasksForThread equivalent, and focused ACP/dispatcher PR searches returned
zero. Broad unrelated hits are preserved without implying equivalence.

Both sidebar surfaces use `useBbNavigate`; SDK writes replace the removed
exported `experimental_useSidebarThreadActions` hook. BB's core lifecycle
actions continue to own recursive archive/delete confirmation. Deprecated
host search is ignored while local searches remain. No speculative host
feature implementation, Human decision, or BBPLUG-414 work is included.
Pristine 0.46 rollback artifacts/checksums are tracked in
[`bb-plugins/rollback/bb-0.46.0`](../bb-plugins/rollback/bb-0.46.0/README.md).
Final serial Work Sidebar suite:110files/812tests pass with unchanged
assertions/default timeouts. Typecheck,SDKcheck,productionbuild/bundle and diff
checks pass. Final retained-patch preflight:Questions51/Tasks412tests plus
typechecks/builds/metadata; pristine Automations148tests pass. Exact stages and
checksums are in the 0.46 audit. No worker deployment or reload; root owns
integration and live acceptance.

## BB 0.45.0 audit

Root deployment completed 2026-10-09 after the implementation/preflight evidence
below. Work Sidebar rebuilt and reloaded successfully with SDK 0.6.15. The
built-in deployment pass repeated 43/136/412 tests, typechecks and builds; all
three installed artifact sets match the final stage byte-for-byte. The
version-matched rollback archives and checksums are tracked under
[`bb-plugins/rollback/bb-0.45.0`](../bb-plugins/rollback/bb-0.45.0/README.md).
Desktop visual interaction remains unverified: a freshly started driver
reported a locked desktop. This is distinct from the passing build/runtime
checks; the read-only theme probe confirmed the renderer is alive.

Checked immutable `desktop-v0.45.0` at
`129f621771a3e275773992db648316966ac207cf` and SDK 0.6.15 on 2026-10-09.
No remaining watchlist workaround is fulfilled. Exact shipped source evidence:

| Item | Release disposition and primary evidence |
| --- | --- |
| ACP question queue | Retain unchanged 0.44 plugin patch. Upstream [question server](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/plugins/ask-user-question/src/server.ts) uses one `requestInput` call, with no ACP queue or auto-send path. |
| Thread-filtered Tasks read | Retain local indexed read. Upstream [Tasks contract](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/plugins/tasks/shared/contract.ts) has no `listTasksForThread`; refreshed open issue and PR searches returned no matches. |
| Parented Tasks dispatch | Retain caller forwarding. Upstream [CLI](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/plugins/tasks/cli/index.ts) passes task/preset/instructions, and [delegate](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/plugins/tasks/delegate/index.ts) spawns without the invoking thread. [#2836](https://github.com/get-bb/bb/issues/2836) remains open. |
| Automations personal project | Retain fallback. Upstream [service](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/plugins/automations/src/service.ts) still checks creation through `projects.get` only. |
| Explicit inverse HTTP navigation | Still absent in [SDK app contract](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/packages/plugin-sdk/src/app-contract.ts): `openUrl(url)` has no explicit in-app HTTP intent or effective browser-preference getter. |
| Browser-capable left URL host | Still absent: [App](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/apps/app/src/App.tsx) uses the app-wide host; [routing](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/apps/app/src/lib/url-open-routing.tsx) defaults the browser callback to null. The [right panel](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/apps/app/src/components/plugin/PluginPanelRightPanelHost.tsx) supplies `openBrowser`. |

The new reactive `useComposer` draft and atomic `replace` API remove the need
for `useComposerView`/`updateText`. Task-first prefixing now rebases mention
ranges in UTF-16 offsets against the latest draft after the RPC and preserves
uploaded attachments. [#1978](https://github.com/get-bb/bb/issues/1978) is now
closed; complete structured composer input is exposed in the SDK. This is
compatibility work, with no additional composer product feature.
[#2200](https://github.com/get-bb/bb/issues/2200) remains open. The existing
workspace-restore follow-up stays BBPLUG-414; no speculative task was created.

The host PR contract adds merge-queue attention and required experimental PR
metadata. Strict PR schemas/types now accept `queued`, and synthetic stack
projections use only their actual summary fields. Shared presentation retains
merged/closed/draft lifecycle precedence; branch conflicts, fresh CI failures,
and requested changes outrank queue membership, while pending checks do not
erase it. [Host attention matrix](https://github.com/get-bb/bb/blob/129f621771a3e275773992db648316966ac207cf/apps/server/src/services/environments/pull-request.ts)
is the release authority for the new queue boundary. Regression tests cover
RPC parsing, normalized facts, server signal refresh, badge rendering, and
composer edits/mentions/attachments.

Work Sidebar passed its full serial suite once (109 files, 806 tests),
typecheck, SDK pin check, production build, bundle-boundary tests, and
`git diff --check`. The build emitted only the existing Node DEP0205
deprecation warning. Live reload/visual checks are deferred to root because
this worker was explicitly instructed not to install or reload.

All three patches passed exact-version non-deploy preflight: AskUserQuestion
43 tests, Automations 136, Tasks 412, plus typechecks, builds and artifact
metadata checks. AskUserQuestion and Automations applied unchanged; Tasks
required shorter hunk context around new move-task imports/exports. The shared
Tasks patch also applies to exact 0.44.0 source. Artifacts are staged at
`/Users/matthewsaw/.bb/patch-staging/bb-0.45.0-2026-10-09T04-20-14-758Z`; no installation, reload, deployment, or push occurred in this worker.

`npm audit` reports existing development-only findings: Hono 4.13.5
([JSX boundary escaping](https://github.com/advisories/GHSA-hxh3-vqpv-xpqv),
moderate), source-map-js 1.2.1
([indexed source-map DoS](https://github.com/advisories/GHSA-68fv-2mgg-jv7q),
high), and Undici 8.10.0 (high; including
[TLS option loss](https://github.com/advisories/GHSA-w293-vg96-wgc3) and
[WebSocket DoS](https://github.com/advisories/GHSA-rfgv-xxqx-mfg5)). Their
lockfile entries are byte-for-byte unchanged from canonical main. Undici comes
through jsdom, source-map-js through jsdom/Vite, and Hono is a development/SDK
peer. Production dependency audit is clean. The upgrade changes only SDK
0.5.29 to 0.6.15 and Zod 4.4.3 to 4.6.5, so it introduces no new vulnerable
package/version in this audit. No automatic audit fixes were applied.

## BB 0.44.0 audit

Audited immutable `desktop-v0.44.0` source at
`0baa605b32a00619c1d7e3f32be6553ebcf8244a` and SDK 0.5.29. The ACP
question queue is still absent upstream, as are the indexed thread-task read,
parented Tasks CLI dispatch, explicit inverse HTTP navigation, and a
browser-capable URL host for the left thread-list slot. The three local
built-in patches remain necessary. The AskUserQuestion patch was rebased for
BB's shared UI import changes; Automations and Tasks applied unchanged.

The exact-version preflight and deployment each passed plugin tests,
typechecks, builds, and artifact metadata checks; the staged and installed
server artifacts match SHA-256. The BB 0.44.0 backup is
`~/.bb/patch-backups/bb-0.44.0-2026-09-29T03-04-21-503Z`.
Work Sidebar is pinned to SDK 0.5.29 and passed 785 tests, typecheck, build,
and reload. Its direct-component tests now use the SDK's slot context for
host-rendered links.

BB 0.44.0 also adds `threads.restoreEnvironment` for eligible destroyed
provider-managed workspaces. This may improve the existing archived-thread
"Resume in new worktree" flow; the scoped follow-up is BBPLUG-414. It does not
change the current behavior as part of this compatibility patch. Issues
[#1978](https://github.com/get-bb/bb/issues/1978),
[#2200](https://github.com/get-bb/bb/issues/2200), and
[#2836](https://github.com/get-bb/bb/issues/2836) remain open; no upstream
`listTasksForThread` pull request was found on 2026-09-29.

## BB 0.43.4 audit

Audited immutable `desktop-v0.43.4` source at
`9b8c1d3457b00359af206e3fd423fe50520182c2` and SDK 0.5.9. The three
cataloged built-in patches still apply and passed their exact-version plugin
tests, typechecks, builds, and artifact checks. They were deployed and reloaded
with rollback backup
`~/.bb/patch-backups/bb-0.43.4-2026-09-23T09-34-46-940Z`.

The SDK removed `PluginThreadListProps.Original` and added required sidebar
thread/project fields. Work Sidebar has been migrated, rebuilt, and reloaded;
its 773 tests, typecheck, and SDK check pass. SDK 0.5.9 also adds
`useSidebarThreadDraft(threadId)` and `useSidebarThreadDraftIds()`, satisfying
the missing host API for per-client unsent drafts even on unselected rows.
Work Sidebar now consumes those hooks for row pencils and collapsed-group
attention rollups, with remount and unselected-thread coverage in BBPLUG-406. The
remaining navigation and Tasks API gaps were not shown to be fulfilled, so
their workarounds remain.

## BB 0.43.3 audit

Audited immutable `desktop-v0.43.3` source at
`e865697f56bea89f3413dd4cc7fae964850d20a0` and SDK 0.4.104. The host now
detaches ordinary `requestInput` calls and delivers eventual answers to the
agent, so the AskUserQuestion patch no longer modifies or deploys core server
artifacts. Its ACP multi-call queue remains a plugin-local capability and is
therefore retained. Automations still needs the personal-project lookup
fallback. Tasks still lacks both the bounded indexed thread-task RPC and
caller-thread forwarding from `bb tasks dispatch`; its patch was reimplemented
against the new declarative CLI surface.

Preflight passed the cataloged serial suites—AskUserQuestion 45, Automations
105, Tasks 393—plus each plugin's typecheck, build, and target-CLI artifact
metadata check. All three artifacts were deployed and reloaded on 2026-09-21;
the version-matched rollback is
`~/.bb/patch-backups/bb-0.43.3-2026-09-21T09-05-13-046Z`. No watchlist item
was fulfilled. The SDK pin is updated to 0.4.104; Work Sidebar's own type
check is clean.

## BB 0.43.1 audit

Audited immutable `desktop-v0.43.1` source at
`267938526dfcbc0edb228ce827b5bec202c1af97` and the SDK 0.4.87 declarations.
None of the six watchlist items is fulfilled. AskUserQuestion moved ordinary
form rendering into shared UI but still lacks durable non-blocking ACP answer
continuation; Automations still rejects a personal project during creation;
Tasks still lacks the indexed thread read and CLI parent forwarding. The SDK
still explicitly excludes per-thread draft state from the array-wide sidebar
view and still exposes only preference-following HTTP URL navigation.

All three patches were rebased, preflighted, deployed with a version-matched
backup, and activated by restarting only BB's server child. Tests passed for
AskUserQuestion (87 plugin and 108 core), Automations (81), and Tasks (391),
with typecheck/build gates and exact staged/installed SHA-256 parity. Work
Sidebar is pinned to SDK 0.4.87. Issues #1978, #2200, and #2836 remain open;
repository searches found no issue or pull request for `listTasksForThread` or
the ACP continuation.

## BB 0.42.1 audit

Audited the immutable `desktop-v0.42.1` source at
`a4aa07f9ee3fdeb5716a26a368246ea1ef9e0b78`. The release leaves the three
patched built-in plugin areas and SDK 0.4.47 unchanged from 0.42.0, and all
three patches apply without modification. No watchlist item is fulfilled.
Issues #1978, #2200, and #2836 remain open, and current repository searches
found no open issue or pull request for `listTasksForThread` or the ACP answer
continuation.

The running CLI and host now report 0.42.1. The cataloged preflight and deploy
were rerun against the immutable release source; AskUserQuestion, Automations,
and Tasks artifacts were installed with a version-matched backup and exact
staged/installed checksum parity. SDK 0.4.47 remains aligned with this plugin.
Issues #1978, #2200, and #2836 remain open as of 2026-09-11, and refreshed
repository searches still find no open issue or pull request for
`listTasksForThread` or the ACP answer continuation.

## BB 0.42.0 audit

Audited the immutable `desktop-v0.42.0` source at
`960255b98ce3dccdcb5754eb67a7f989236602a1`, the installed SDK declarations,
and the linked upstream searches. No watchlist item is fulfilled in this
release, so no replacement feature task was created.

| Watchlist item | 0.42.0 result |
| --- | --- |
| ACP AskUserQuestion continuation | Still absent upstream; the local patch was rebased, tested, deployed, and BB restarted. |
| Thread-filtered Tasks read | Still absent upstream. The local Tasks patch now supplies the indexed read while this remains on the watchlist. |
| Parented Tasks dispatch | Still absent upstream. The local Tasks patch now forwards the CLI caller thread while this remains on the watchlist. |
| Durable per-thread composer draft | Still absent; the SDK explicitly says sidebar-wide thread state cannot report unsubmitted per-client drafts. |
| Explicit inverse HTTP navigation | Still absent; `UrlLink`/`openUrl` expose no explicit in-app or external intent, and the browser preference remains host-private. |
| Browser-capable left-sidebar URL host | Still absent; the enhanced thread-list remains under the app-wide URL host without a browser opener, unlike the right panel host. |

The SDK did add experimental sidebar-footer and plugin-app-URL surfaces. They
do not satisfy an existing requested feature or compatibility item, so this
audit intentionally did not create speculative work.

## Check later

- [ ] **ACP AskUserQuestion queue (BBPLUG-334).** BB now guarantees detached
  ordinary question continuations, but does not provide the ACP-specific
  multi-call queue that keeps unanswered questions visible while each submitted
  answer immediately reaches the agent. The local plugin-only patch supplies
  that queue (maximum 32 questions) and `threads.send({ mode: "auto" })`
  follow-up. It is cataloged against BB 0.52.0 with an exact source ref,
  regression suite, and rollback artifacts in
  [`bb-plugins/ask-user-question/`](../bb-plugins/ask-user-question/). On every
  BB release, run the [versioned preflight](../bb-plugins/README.md): remove this patch only when ACP
  provides equivalent queueing and auto-follow-up behavior, otherwise rebase
  it and retain its cross-provider test matrix.

- [ ] **Thread-filtered Tasks read (BBPLUG-252).** Upstream BB Tasks still
  lacks a thread-scoped indexed read. The local Tasks patch supplies
  `listTasksForThread({ threadId, statuses, includeCompleted, limit })` over
  the indexed `task_threads.thread_id` path, returning summaries and matching
  links in one bounded operation. Work Sidebar consumes it for the preview of five completed tasks; keep that contract or
  coordinate an equivalent native migration before retirement. Its project-wide
  Tasks pane remains a separate consumer.
  Remove the patch only after upstream exposes the equivalent. Open upstream
  searches found no matching issue or PR on 2026-09-05:
  [issues](https://github.com/search?q=repo%3Aget-bb%2Fbb+is%3Aopen+%22listTasksForThread%22&type=issues)
  and
  [pull requests](https://github.com/search?q=repo%3Aget-bb%2Fbb+is%3Aopen+%22listTasksForThread%22&type=pullrequests).
- [ ] **Parented builtin Tasks dispatch (BBPLUG-230).** Upstream builtin
  `bb tasks dispatch` still drops the invoking thread ID. The local
  Tasks patch forwards the CLI context through the delegate RPC to
  `threads.spawn({ parentThreadId })`, so standard dispatch now produces a
  child thread. Retire the patch when upstream ships the same lifecycle.
  Related upstream issue:
  [#2836](https://github.com/get-bb/bb/issues/2836) covers spawn/handoff
  parenting, but it does not yet cover the Tasks dispatcher.
- [ ] **Explicit inverse HTTP navigation.** Ordinary plugin `UrlLink`s and
  `openUrl` only honor BB's browser preference; the SDK neither exposes that
  preference nor a documented “open in BB browser” HTTP destination. The
  plugin can currently force only the external half of its optional
  Cmd/Ctrl-click behavior. Revisit when BB exposes (a) the effective
  in-app-browser preference and (b) explicit in-app and external HTTP intents,
  so modified PR links can reliably do the opposite and Settings can state the
  live result. Do not read or transiently mutate BB's private local-storage
  preference as a workaround. Upstream source as of SDK 0.4.47 stores this as
  `bb.openLinksInAppBrowser`; it is not a plugin contract.
- [ ] **Browser-capable left-sidebar URL host.** The enhanced thread-list
  slot is mounted beneath BB's app-wide `AppNavigationUrlHost`, whose
  `openInAppBrowser` callback is `null`; its otherwise identical `UrlLink`
  therefore opens HTTP URLs externally. The right Work/Changes panel is
  mounted beneath `UrlOpenRoutingProvider` with `openBrowser`, so it honors
  BB's in-app-browser preference. The plugin already uses the same
  `PullRequestUrlLink` wrapper on both surfaces. Revisit when BB gives the
  thread-list slot an in-app HTTP destination or exposes one through the SDK;
  do not use `window.open` as a normal-click workaround.
