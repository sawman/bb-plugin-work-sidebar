# Work Sidebar architecture

This is the current architecture reference for the enhanced left sidebar and
the right Work/Changes/Agents panel. The structural migration is complete;
feature limitations and outstanding acceptance work still exist. BB Tasks owns
work status and validation evidence. These contracts describe boundaries and
required behavior, not a blanket certification of every UI state.

## Code boundaries

`app.tsx`, `server.ts`, and `contracts.ts` compose registrations and feature
exports. Product logic belongs in `features/`: Threads, Tasks, Pull Requests,
Work context, Changes, Agents, Tracker, and Inbox. A slice owns its views,
models, browser-safe schemas, server adapters, queries, mutations, and tests.
Shared infrastructure lives in `shared/`, `components/ui/`, and the central
query runtime. Share a semantic abstraction only after two slices need it;
similar markup alone is insufficient.

Use BB's typed RPC transport. Browser code imports server contracts as types;
runtime schemas must be explicitly browser-safe and Node-free. RPC contract
composition and server implementations stay out of the app bundle. Optional
Taskboard/Linear calls and GitHub CLI calls stay behind server adapters.

The [ADR index](../adr/README.md) preserves decision history. ADR 0005
supersedes 0003's styling direction. Recovery and migration checkpoints in ADR
0004 describe the completed migration; current changes use the discipline in
[agent guidance](../../.bb/AGENTS.md), without reopening a baseline approval
gate or appending loops to a migration plan.

## State and lifetime

| Data | Authority |
| --- | --- |
| Threads, projects, drafts, navigation, native actions, declared BB settings | BB SDK hooks and APIs |
| Plugin-owned RPC results, async mutations, deduplication, polling, invalidation | TanStack Query |
| Native PR provider keyed rows and watches | BB SDK keyed hooks; normalized shared facts remain in Query |
| Shared selection, expansion, drag targets, plugin tabs | Zustand, presentation only |
| Text drafts, focus, local disclosure state | React |
| Durable Work bindings, goal references, plugin preferences, Inbox | Server-owned storage and typed adapters |

[query-runtime.tsx](../../query-runtime.tsx) owns key factories and explicit
stale/GC/retry/focus policies. There is one QueryClient per frontend bundle
generation and app window, shared across both slots; windows share server
API-budget caches, not client caches. Do not mirror domain records in Zustand
or component caches. Zustand has no persistence middleware; roster-scoped
state is pruned, while retained per-thread presentation uses a 40-entry LRU.

Realtime messages validate a family and scope, then invalidate the relevant
query family. They never carry replacement records. Poll only where the
producer lacks the necessary realtime signal; stop inactive observers and
timers while retaining deliberate warm caches. Reversible optimistic mutations
cancel/snapshot/update, roll back on failure, defer racing invalidation, and
perform targeted invalidation on settlement.

Server services belong to the plugin factory. Disposal clears caches, pending
references, subscriptions and timers; invalidated late reads cannot republish.
SQLite migrations are append-only and domain SQL belongs to its owning slice.
Keep rollback compatible with existing stored data.

## UI and host integration

Plugin-local atomic CSS derives from host theme tokens. Primitives own their
typography, internal spacing, focus and semantic variants; features arrange
them. Six text roles (primary, title, subtext, metadata, label, code) share one
bounded text scale. Shared search/combobox controls own keyboard movement,
portals, dismissal, focus return and loading/error states. Do not create a
parallel card, search, status, syntax-highlighting or diff system.

Host Diff, SourceCode, Markdown, links and navigation remain behind narrow
adapters where needed. Preserve keyboard/modifier behavior, accessible control
names, visible focus and terse tooltips. Shared domain presentations serve
both sidebars. React, React DOM, the SDK app runtime and host-shimmed singleton
packages remain external; exact host-compatible tooling belongs in
`devDependencies`. Query, Zustand and Zod are bundled runtime dependencies.
The Work header entry is a public thread action with `placement: "header"`;
BB renders it and folds it into the thread menu at compact widths. The action
opens the registered Work tab through `panel.openTab` on the focused surface.

## Current feature contracts

- [Work, Tasks and thread hierarchy](work-management.md): ownership, Goals,
  Queue, task history, hierarchy safety and Recycle Bin versus host archive.
- [Inbox](inbox.md): one-way messages, retention, editing and rendering limits.
- [Changes and PR data](changes-and-prs.md): cache authorities, local/remote
  separation, source observations, shared status and refresh.
- [PR status matrix](pull-request-status-matrix.md): intended common precedence.

Work cards load independently. Goal reads the validated
`provider-codex/goal` state from the public timeline's `extensionStates`;
Plan reflects the timeline's pending todos.
Background projects BB-reported commands and workflows. It reads the latest
timeline page with a one-segment limit, deferred content and nested rows
disabled. The timeline snapshot service coalesces compatible reads and retains
independent caches for full snapshots and bounded Background pages. Agents
projects unarchived children with shared runtime presentation and open/split
navigation that preserves the current panel.

Agents model metadata stays in its bounded Query directory. Concurrent reads
coalesce without cancelling an admitted read. A successful Query revision can
admit a missing replacement roster after the old roster settles; errors and
omitted requested rows settle through the existing retry policy, without an
effect-driven retry loop or timer.

### Thread storage

The Work tab ends with a Thread storage card. It starts collapsed;
opening it mounts a thread-scoped Query over `threads.storagePaths`. The
request and projection use the host maximum of 10,000 safe relative file/directory
entries, ordered directories first, with local folder disclosures and an explicit truncated
notice only when the host or projection actually truncates data. Each directory
initially renders 200 rows; its local Show more control adds 200 rows at a time
and reports the remaining count, without another request or a false incomplete
notice. Every retained entry is reachable; folder collapse and thread switches
reset this directory-local presentation state. The projection budget includes
inferred ancestor directories and preserves the existing safe-path/depth limits.
The listing does not fetch file bodies or expose absolute host paths. Files
open through BB FileLink with an explicit thread-storage target.

Each file has an always-visible download control beside its preview link;
directories remain disclosures. Ordinary download activation prepares the file
through the plugin's local-auth `GET /thread-storage/download` route, then
hands its Blob to BB's public `experimental_saveFile`. Pending controls show an
activity icon with a screen-reader status, prevent duplicate requests and do not
add visible preparation text. Failures offer a safe inline retry. The real attachment
href remains available for native modifier-click and copy-link actions. A
started save means the host accepted the handoff, not that saving completed.
The public SDK has no client download-folder or no-dialog control; destination
and save prompts remain host-owned. There is no inactive plugin path setting
or substitute write to a server/storage-host filesystem.

The route accepts only a thread ID and safe relative path. It resolves
`threads.storageLocation` server-side, then uses `files.read` on the returned
host with the exact root boundary and the storage host's path flavor. Absolute
roots never enter frontend state. The host rejects directories, nonregular
files and realpath escapes; it limits raster images to 10 MiB and other files
to 25 MiB. The adapter verifies decoded UTF-8/base64 byte size and SHA-256 and
returns a no-store attachment, never raw host errors. Reads are buffered rather
than streamed; the host's realpath/stat/read sequence is not atomic. There is no
folder ZIP or direct local-filesystem fallback.

Collapse or leaving Work removes the content observer. Reopen and manual
refresh are the refresh paths; there is no plugin storage realtime hook or
directory-scoped browsing API. Host listing caching may return data up to 30
seconds old. Explicit refresh cancels an initial pending read before targeted
invalidation; client GC is two minutes. There are no upload/edit/delete
controls. BBPLUG-438 records automated and limited live acceptance, including
the unverified live keyboard/modifier/context-menu and empty/error states.

## Compatibility and verification

The package declares minimum BB 0.52.0 and SDK 0.6.255. The development SDK
is pinned to 0.6.255, with host shim versions locked to `desktop-v0.52.0`.
[BB 0.52.0 SDK compatibility](../compatibility/bb-0.52.0/SIDEBAR-SDK.md)
documents the API changes and BBPLUG-476 records validation. Use the
[compatibility watchlist](../bb-compatibility-watchlist.md),
[patch catalog](../../bb-plugins/README.md) and versioned deployment evidence
for upgrades. Preserve their source/artifact manifests and rollback runbooks.
BBPLUG-430 retains actual ACP Reply acceptance work; BBPLUG-434 tracks making
the Tasks patch behavior gate mandatory. Settled architecture does not close
these checks or authorize unrelated implementation.
