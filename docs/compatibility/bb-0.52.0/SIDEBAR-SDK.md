# Work Sidebar SDK compatibility — BB 0.52.0

Work Sidebar targets BB 0.52.0 and plugin SDK 0.6.255. The release source
`desktop-v0.52.0` is commit `d7a3c5d715c00f32decdbaf309e9b74e1ae89de7`.
BBPLUG-476 owns the plugin migration and its validation evidence.

The SDK and host shims are development dependencies. The package tests check
the SDK admission floors, shim ranges and exact locked releases. React and
React DOM are aligned at 19.3.1, with React types 19.3.3 and React DOM types
19.3.0. The bundled Query and Query Core resolve once at 5.108.4. Zod resolves
once at 4.6.7, and Zustand remains bundled.

| Boundary | BB 0.52 behavior |
| --- | --- |
| Work header | The registered header action uses `panel.openTab` on the focused surface. BB owns header rendering and compact placement. |
| Work Background | The latest timeline request uses `segmentLimit: 1`, `deferContent: true` and `includeNestedRows: false`. The response can include timeline rows and carries both active background commands and workflows. Background retains its five-second refresh and independent snapshot cache. Goal, Plan and Activity share the full snapshot. |
| Native lifecycle | The sidebar resolves core archive and delete actions by thread ID. BB resolves availability and owns recursive confirmation. Active and Recycle Bin controls wait for the relevant native entry. Archived rows keep BB’s Unarchive and Delete entries. |
| Native PRs | The provider refreshes and invalidates its keyed environment data after mutations. Work Sidebar consumes its read tags and typed rows. |
| Typed fixtures | Mounted sidebar tests supply the scroll container and current thread fields. Composer fixtures supply project and environment scope, and Agents host fixtures supply the icon. |

The focused registration and sidebar harness tests cover request shape,
projection and dispatch. Running-desktop acceptance remains on the upgrade
outcome. It covers compact Work header placement, Background accuracy and read
cost on long timelines, and BB’s native lifecycle confirmations.
