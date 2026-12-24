// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThreadMetadata } from "../../threads/thread-row-presentation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPluginQueryClient } from "../../../query-runtime";
import { pullRequestKeys, useSharedThreadPullRequestDirectory } from "../../pull-requests/queries";
import {
  factFromPullRequest,
  mergePullRequestFacts,
  pullRequestFactKey,
} from "../../pull-requests/facts";
import { prObservations } from "../../../tests/fixtures/pr-observation";
import { changesInteractionStore } from "../store";
import { changesKeys } from "../model";
import { currentPr } from "./latency-fixtures";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const clipboardWrite = vi.fn(() => Promise.resolve());

const repository = (
  outcome: "available" | "absent" | "unavailable",
  dirty = false,
) => ({
  outcome,
  message: outcome === "available" ? null : "No repository",
  branch: outcome === "available" ? "main" : null,
  base: "main",
  ahead: 0,
  behind: 0,
  worktreeState: dirty ? "dirty_uncommitted" : "clean",
  hasUncommittedChanges: dirty,
  changedFileCount: dirty ? 3 : 0,
  changedInsertions: dirty ? 2 : 0,
  changedDeletions: dirty ? 1 : 0,
  changedFiles: dirty
    ? [
        { path: "renamed.ts", status: "renamed", insertions: 1, deletions: 1 },
        {
          path: "new.ts",
          status: "untracked",
          insertions: null,
          deletions: null,
        },
        { path: "old.ts", status: "deleted", insertions: 0, deletions: 1 },
      ]
    : [],
});
const context = {
  tasksAvailable: true,
  currentThread: {
    title: "Changes",
    status: "idle" as const,
    runtimeStatus: "idle",
    providerId: "codex",
  },
  tasks: [],
  subtasks: [],
  outcome: null,
  executionTasks: [],
  bindings: [],
  legacy: { state: "none" as const, taskIds: [], message: null },
  goal: null,
  todos: [],
  children: [],
};
type ChangesResult = {
  currentPullRequest: any;
  stack: any;
  stackUnavailableReason: null;
  githubStack: any;
  repository: ReturnType<typeof repository>;
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((next, fail) => {
    resolve = next;
    reject = fail;
  });
  return { promise, resolve, reject };
}
function changesResult(
  value = repository("available"),
  overrides: Partial<Omit<ChangesResult, "repository">> = {},
): ChangesResult {
  return {
    currentPullRequest: null,
    stack: null,
    stackUnavailableReason: null,
    githubStack: null,
    repository: value,
    ...overrides,
  };
}
type ChangesFixture = {
  getChanges: () => Promise<ChangesResult> | ChangesResult;
  getChangesRepository?: () => unknown;
  getChangesPullRequests?: () => unknown;
  getChangesProjection?: () => unknown;
  getChangesRemoteFiles?: () => unknown;
  invalidateChangesRemote?: () => unknown;
  getChangesFingerprint?: () => unknown;
  getWorkContext?: () => typeof context;
  getWorkStatus?: () => unknown;
  pullRequests?: (input: { keys: string[] }) => unknown;
  getGitHubApiHealth?: () => unknown;
  githubHealth?: "available" | "rate_limited";
  checkoutStackBranch?: (input: {
    threadId: string;
    branch: string;
  }) => unknown;
  getWorkingTreeFileDiff?: (input: {
    threadId: string;
    path: string;
  }) => unknown;
  getPullRequestFileDiff?: (input: {
    threadId: string;
    pullRequestNumber: number;
    path: string;
  }) => unknown;
  threadPullRequests?: Record<string, unknown>;
};
function rpc({
  getChanges,
  getChangesRepository,
  getChangesPullRequests,
  getChangesProjection,
  getChangesRemoteFiles = () => ({ files: [] }),
  invalidateChangesRemote = () => ({ ok: true }),
  getChangesFingerprint = () => ({ fingerprint: "initial" }),
  getWorkContext = () => context,
  getWorkStatus = () => ({
    currentThread: context.currentThread,
    children: [],
  }),
  pullRequests,
  githubHealth = "available",
  getGitHubApiHealth,
  checkoutStackBranch = () => ({
    ok: true,
    message: "Checked out",
    detail: null,
  }),
  getWorkingTreeFileDiff = ({ path }) => ({
    kind: "absent",
    path,
    patch: null,
    message: "No diff",
  }),
  getPullRequestFileDiff = ({ path }) => ({
    kind: "absent",
    path,
    patch: null,
    message: "No diff",
  }),
}: ChangesFixture) {
  return {
    invalidateChangesRemote,
    getChangesFingerprint,
    getChangesRemoteFiles,
    getWorkContext,
    getChanges,
    getChangesRepository: getChangesRepository ?? (async () => (await getChanges()).repository),
    getChangesPullRequests: getChangesPullRequests ?? getChanges,
    getChangesProjection: getChangesProjection ?? getChanges,
    getGitHubApiHealth:
      getGitHubApiHealth ??
      (() => ({
        state: githubHealth,
        scope: githubHealth === "available" ? "unknown" : "rest",
        message: githubHealth === "available" ? null : "limited",
        retryAt: null,
      })),
    getWorkProviderStatus: () => ({
      tone: "green",
      providerId: "codex",
      providerName: "Codex",
      statusUrl: null,
      status: "ready",
      message: null,
    }),
    getWorkTracker: () => ({
      visible: false,
      available: false,
      message: null,
      suggestions: [],
      items: [],
    }),
    getWorkStatus,
    ...(pullRequests ? { pullRequests } : {}),
    getLatestActivity: () => ({
      currentThread: { status: "idle", runtimeStatus: "idle" },
      latest: null,
      lastUser: null,
      current: null,
    }),
    getWorkOutcome: () => ({
      tasksAvailable: true,
      outcome: null,
      executionTasks: [],
      bindings: [],
      legacy: { state: "none", taskIds: [], message: null },
    }),
    getWorkGoal: () => null,
    getWorkPlan: () => ({ items: [] }),
    getWorkBackgroundJobs: () => ({ items: [] }),
    checkoutStackBranch,
    getWorkingTreeFileDiff,
    getPullRequestFileDiff,
    sidebarTasks: () => ({
      available: true,
      tasks: [],
      projects: [],
      error: null,
    }),
    sidebarTaskLinks: () => ({ available: true, links: {}, error: null }),
  } as never;
}
async function changesSlot(fixture: ChangesFixture) {
  getPluginQueryClient().clear();
  if (fixture.threadPullRequests)
    getPluginQueryClient().setQueryData(
      pullRequestKeys.factDirectory(),
      mergePullRequestFacts(
        undefined,
        Object.values(fixture.threadPullRequests).flatMap((pullRequest) =>
          pullRequest ? [factFromPullRequest({ ...pullRequest, observations: prObservations(200) } as never)] : [],
        ),
        Object.fromEntries(
          Object.entries(fixture.threadPullRequests).flatMap(
            ([threadId, pullRequest]) =>
              pullRequest
                ? [[threadId, pullRequestFactKey(pullRequest as never)] as const]
                : [],
          ),
        ),
      ),
    );
  const app = await loadPluginApp(() => import("../../../app"));
  const slot = renderSlot(
    app.threadPanelActions[0]!,
    { threadId: "thr_changes", params: null, environment: null },
    { rpc: rpc(fixture) },
  );
  fireEvent.click(slot.getByRole("tab", { name: "Changes" }));
  return slot;
}
afterEach(() => {
  cleanup();
  getPluginQueryClient().clear();
  changesInteractionStore.setState({ byThread: new Map() });
  toast.success.mockReset();
  toast.error.mockReset();
  clipboardWrite.mockReset();
});

describe("R13 registered Changes Work slot", () => {
  it.each(["available", "rate_limited"] as const)(
    "replaces native PR rate-limit failures with one warning while health is %s",
    async (githubHealth) => {
      const message = "GitHub REST API is rate limited.";
      const summary = vi.fn(() => { throw new Error(`Pull request unavailable: ${message}`); });
      const projection = vi.fn(() => { throw new Error(message); });
      const slot = await changesSlot({
        githubHealth,
        getChanges: () => changesResult(),
        getChangesRepository: () => repository("available", true),
        getChangesPullRequests: summary,
        getChangesProjection: projection,
        getWorkStatus: () => ({ currentThread: { ...context.currentThread, environmentId: "env_limited" }, children: [] }),
        pullRequests: () => ({ env_limited: { outcome: "unavailable", message } }),
        threadPullRequests: { thr_changes: currentPr(42, "Retained PR") },
      });
      try {
        await waitFor(() => expect(summary).toHaveBeenCalledOnce());
        await waitFor(() => expect(projection).toHaveBeenCalledOnce());
        await waitFor(() => expect(slot.getByText("GitHub limited")).toBeTruthy());
        expect(slot.queryAllByRole("alert")).toHaveLength(0);
        expect(slot.queryByText("Could not load pull request changes")).toBeNull();
        expect(slot.queryByText("No pull request is linked to this thread.")).toBeNull();
        expect(slot.getByRole("button", { name: /#42 Retained PR/ })).toBeTruthy();
        fireEvent.click(slot.getByRole("button", { name: "Show 3 working-tree files" }));
        expect(slot.getByText("renamed.ts")).toBeTruthy();
        expect(slot.getByRole("button", { name: "Refresh work context" })).toBeTruthy();
      } finally { slot.lifecycle.unmount(); }
    },
  );

  it.each(["repository", "summary", "projection", "files", "native"] as const)(
    "keeps a genuine %s failure visible during GitHub rate limiting",
    async (failure) => {
      const genuineError = "Permission denied";
      const fail = vi.fn(() => { throw new Error(genuineError); });
      const slot = await changesSlot({
        githubHealth: "rate_limited",
        getChanges: () => changesResult(repository("available"), { currentPullRequest: currentPr(42) }),
        getChangesPullRequests: failure === "summary" ? fail : failure === "files" ? undefined : () => { throw new Error("GitHub REST API is rate limited."); },
        getChangesRepository: failure === "repository" ? fail : () => repository("available"),
        getChangesProjection: failure === "projection" ? fail : () => changesResult(),
        getChangesRemoteFiles: failure === "files" ? fail : undefined,
        getWorkStatus: () => ({ currentThread: { ...context.currentThread, environmentId: "env_error" }, children: [] }),
        pullRequests: () => ({ env_error: { outcome: "unavailable", message: failure === "native" ? genuineError : "GitHub REST API is rate limited." } }),
      });
      try {
        await waitFor(() => expect(slot.getByText("GitHub limited")).toBeTruthy());
        await waitFor(() => expect(slot.getByRole("alert").textContent).toContain(genuineError));
        expect(slot.queryAllByRole("alert")).toHaveLength(1);
      } finally { slot.lifecycle.unmount(); }
    },
  );

  it("applies the warning host token to the rendered GitHub limited indicator", async () => {
    const stylesheet = document.createElement("style");
    stylesheet.textContent = readFileSync("views.css", "utf8");
    document.head.append(stylesheet);
    const slot = await changesSlot({ githubHealth: "rate_limited", getChanges: () => changesResult() });
    try {
      const indicator = await waitFor(() => slot.getByText("GitHub limited"));
      expect(getComputedStyle(indicator).color).toBe("var(--warning)");
      expect(slot.getByText("No pull request is linked to this thread.")).toBeTruthy();
    } finally {
      slot.lifecycle.unmount();
      stylesheet.remove();
    }
  });

  it("keeps local Stack branches usable while native PR summary fails, then retries both status and summary", async () => {
    let retry = false;
    const projection = changesResult(repository("available"), { githubStack: { stack: {
      trunk: "main", currentBranch: "local-a", trunkBehind: 0, prunableBranchCount: 0,
      branches: ["local-a", "local-b"].map((name) => ({ name, isCurrent: name === "local-a", isMerged: false,
        isQueued: false, needsRebase: false, hasStash: false, stashCount: 0, pr: null, diff: null,
        aheadOfRemote: 0, behindRemote: 0 })),
    }, pending: null, error: null } });
    const slot = await changesSlot({
      getChanges: () => projection,
      getChangesPullRequests: () => {
        if (!retry) throw new Error("Native PR plugin unavailable");
        return { currentPullRequest: null, stack: null, stackUnavailableReason: "No PR" };
      },
      getWorkStatus: () => ({ currentThread: { ...context.currentThread, environmentId: "env_changes_local" }, children: [] }),
      pullRequests: () => ({ env_changes_local: retry ? { outcome: "absent" } : { outcome: "unavailable", message: "Native PR plugin unavailable" } }),
    });
    try {
      await waitFor(() => expect(slot.getAllByRole("alert").length).toBeGreaterThan(0));
      expect(slot.getByRole("button", { name: "Check out local-b" })).toBeTruthy();
      retry = true;
      fireEvent.click(slot.getByRole("button", { name: "Retry pull request status" }));
      await waitFor(() => expect(slot.queryAllByRole("alert")).toHaveLength(0));
      expect(slot.getByRole("button", { name: "Check out local-b" })).toBeTruthy();
    } finally { slot.lifecycle.unmount(); }
  });

  it.each(["unavailable", "missing", "malformed", "disabled"])("keeps repository and Work controls usable when native status is %s", async (kind) => {
    let retry = false;
    const pullRequests = vi.fn(({ keys }: { keys: string[] }) => {
      if (!retry && kind === "disabled") throw new Error("Native plugin disabled");
      return retry ? { [keys[0]]: { outcome: "absent" } }
        : kind === "missing" ? {}
        : { [keys[0]]: kind === "malformed" ? { outcome: "absent", extra: true }
          : { outcome: "unavailable", message: "Host offline" } };
    });
    const slot = await changesSlot({
      getChanges: () => changesResult(repository("available", true)),
      getWorkStatus: () => ({ currentThread: { ...context.currentThread, environmentId: `env_changes_${kind}` }, children: [] }),
      pullRequests,
    });
    try {
      await waitFor(() => expect(slot.getByRole("alert").textContent).toMatch(/offline|omitted|invalid|disabled/i));
      expect(slot.getByRole("button", { name: "Refresh work context" })).toBeTruthy();
      fireEvent.click(slot.getByRole("button", { name: "Show 3 working-tree files" }));
      expect(slot.getByRole("button", { name: "Hide 3 working-tree files" }).getAttribute("aria-expanded")).toBe("true");
      expect(slot.queryByText("No pull request is linked to this thread.")).toBeNull();
      retry = true;
      fireEvent.click(slot.getByRole("button", { name: "Retry pull request status" }));
      await waitFor(() => expect(slot.queryByRole("alert")).toBeNull());
      expect(pullRequests).toHaveBeenCalledTimes(2);
      expect(slot.getByText("No pull request is linked to this thread.")).toBeTruthy();
    } finally { slot.lifecycle.unmount(); }
  });

  it("paints local repository before deferred remote PR and stack enrichment", async () => {
    const slowRemote = deferred<ChangesResult>();
    const slot = await changesSlot({
      getChanges: () => slowRemote.promise,
      getChangesRepository: () => repository("available", true),
      getChangesPullRequests: () => slowRemote.promise,
      getChangesProjection: () => slowRemote.promise,
    });
    await waitFor(() => expect(slot.getByText("Changed")).toBeTruthy(), { timeout: 200 });
    expect(slot.getByRole("button", { name: "Show 3 working-tree files" })).toBeTruthy();
    expect(slot.queryByText("No pull request is linked to this thread.")).toBeNull();
    slot.lifecycle.unmount();
  });
  it.each(["pending", "error"] as const)("paints canonical PR row with summary/enrichment %s and ready repository", async (state) => {
    const pending = deferred<ChangesResult>();
    const remote = state === "pending" ? () => pending.promise : () => Promise.reject(new Error("remote offline"));
    const slot = await changesSlot({
      getChanges: remote,
      getChangesRepository: () => repository("available"),
      getChangesPullRequests: remote,
      getChangesProjection: remote,
      threadPullRequests: { thr_changes: currentPr(42, "Canonical cached PR") },
    });
    await waitFor(() => expect(slot.getByRole("button", { name: /#42 Canonical cached PR/ })).toBeTruthy());
    await waitFor(() => expect(slot.getByText("Clean")).toBeTruthy());
    if (state === "error") expect(slot.getByRole("alert")).toBeTruthy();
    expect(slot.queryByText("No pull request is linked to this thread.")).toBeNull();
    slot.lifecycle.unmount();
  });

  it("cold PR summary paints before slow local repository and file enrichment; confirmed no-PR removes stale association", async () => {
    const slow = deferred<ChangesResult>();
    let linked = true;
    const slot = await changesSlot({
      getChanges: () => slow.promise,
      getChangesRepository: () => slow.promise,
      getChangesPullRequests: () => changesResult(repository("available"), { currentPullRequest: linked ? currentPr(42, "Cold summary") : null }),
      getChangesProjection: () => slow.promise,
      threadPullRequests: { thr_changes: currentPr(42, "Cold summary") },
    });
    await waitFor(() => expect(slot.getByRole("button", { name: /#42 Cold summary/ })).toBeTruthy());
    expect(slot.getByText("Loading pull requests and working-tree changes…")).toBeTruthy();
    linked = false;
    fireEvent.click(slot.getByRole("button", { name: "Refresh work context" }));
    await waitFor(() => expect(slot.getByText("No pull request is linked to this thread.")).toBeTruthy());
    expect(slot.queryByRole("button", { name: /#42 Cold summary/ })).toBeNull();
    slot.lifecycle.unmount();
  });
  it("a native available PR remains in the header when the successful summary is null", async () => {
    const pr = currentPr(42, "Native current PR");
    const slot = await changesSlot({
      getChanges: () => changesResult(repository("available"), { currentPullRequest: null }),
      getWorkStatus: () => ({ currentThread: { ...context.currentThread, environmentId: "env_native_wins" }, children: [] }),
      getChangesRepository: () => repository("available"),
      getChangesPullRequests: () => changesResult(repository("available"), { currentPullRequest: null }),
      getChangesProjection: () => changesResult(repository("available"), { currentPullRequest: null }),
      pullRequests: () => ({ env_native_wins: { outcome: "available", pullRequest: {
        number: pr.number, title: pr.title, url: pr.url, state: pr.state, checks: pr.checks,
        review: pr.review, mergeability: pr.mergeability, attention: pr.attention,
        headRefName: pr.head, baseRefName: pr.base, updatedAt: "2026-10-30T00:00:00Z", autoMerge: false, inMergeQueue: false } } }),
    });
    function SharedThreadRow() {
      const directory = useSharedThreadPullRequestDirectory();
      return <ThreadMetadata thread={{ environment: { branchName: pr.head } } as PluginSidebarThread}
        projectLabel="Repo" pullRequest={directory.data.thr_changes ?? null} pullRequestLoading={false} />;
    }
    function ThreadSurface() {
      return <QueryClientProvider client={getPluginQueryClient()}><SharedThreadRow /></QueryClientProvider>;
    }
    const threadSlot = renderSlot({ component: ThreadSurface }, {}, {});
    try {
      await waitFor(() => expect(slot.getByRole("button", { name: /#42 Native current PR/ })).toBeTruthy());
      const headerBadge = within(slot.container).getByRole("button", { name: "Copy PR number #42" });
      const threadBadge = within(threadSlot.container).getByRole("button", { name: "Copy PR number #42" });
      const label = (element: Element) => document.getElementById(element.getAttribute("aria-describedby") ?? "")?.getAttribute("aria-label");
      expect(label(headerBadge)).toBe("Ready to merge");
      expect(label(threadBadge)).toBe(label(headerBadge));
      expect(slot.queryByText("No pull request is linked to this thread.")).toBeNull();
      expect(getPluginQueryClient().getQueryData<any>(pullRequestKeys.factDirectory()).threadFactKeys.thr_changes).toBe("acme/repo#42");
    } finally { threadSlot.lifecycle.unmount(); slot.lifecycle.unmount(); }
  });
  it.each(["merged", "draft", "closed"] as const)("late open enrichment preserves fresh canonical %s PR state, title and branch actions", async (state) => {
    const late = deferred<ChangesResult>();
    const authoritative = { ...currentPr(42, `Fresh ${state}`), state };
    const stackSummary = { number: 17, base: "main", currentPullRequest: 42, pullRequests: [] };
    const slot = await changesSlot({
      getChanges: () => late.promise,
      getChangesRepository: () => repository("available"),
      getChangesPullRequests: () => changesResult(repository("available"), { currentPullRequest: authoritative, stack: stackSummary }),
      getChangesProjection: () => late.promise,
    });
    await waitFor(() => expect(slot.getByRole("button", { name: new RegExp(`#42 Fresh ${state}`) })).toBeTruthy());
    fireEvent.click(slot.getByRole("button", { name: "Show changed files for pull request #42" }));
    expect(slot.getByText("Loading changed files…")).toBeTruthy();
    late.resolve(changesResult(repository("available"), {
      currentPullRequest: currentPr(42, "Old open title"), stack: stackSummary,
      githubStack: { pending: null, error: null, stack: {
        trunk: "main", currentBranch: "main", trunkBehind: 0, prunableBranchCount: 0,
        branches: [{
          name: "feature/42", isCurrent: false, isMerged: false, isQueued: false,
          needsRebase: false, hasStash: false, stashCount: null,
          pr: { number: 42, url: authoritative.url, title: "Old open title", state: "open", isDraft: false, metadataStale: false },
          diff: { additions: 1, deletions: 0, truncated: false, files: [
            { path: "late.ts", previousPath: null, status: "modified", additions: 1, deletions: 0 },
          ] }, aheadOfRemote: 0, behindRemote: 0,
        }],
      } },
    }));
    await waitFor(() => expect(slot.getByRole("list", { name: "GitHub Stack based on main" })).toBeTruthy());
    expect(slot.getByRole("button", { name: new RegExp(`#42 Fresh ${state}`) })).toBeTruthy();
    expect(slot.getByRole("button", { name: "Hide changed files for pull request #42" }).getAttribute("aria-expanded")).toBe("true");
    expect(slot.getByText("late.ts")).toBeTruthy();
    expect(slot.container.querySelector(`.ws-stack-state-icon[data-tone="${state}"]`)).toBeTruthy();
    const checkout = slot.getByRole("button", { name: state === "merged" ? "Merged branch" : "Check out feature/42" });
    expect(checkout.hasAttribute("disabled")).toBe(state === "merged");
    expect(slot.queryByText("Old open title")).toBeNull();
    slot.lifecycle.unmount();
  });
  it("a different PR cannot inherit the expanded summary disclosure or mismatched late stack", async () => {
    const late = deferred<ChangesResult>();
    let number = 42;
    const slot = await changesSlot({
      getChanges: () => late.promise,
      getChangesRepository: () => repository("available"),
      getChangesPullRequests: () => changesResult(repository("available"), { currentPullRequest: currentPr(number), stack: null }),
      getChangesProjection: () => late.promise,
    });
    await waitFor(() => expect(slot.getByRole("button", { name: /#42 PR 42/ })).toBeTruthy());
    fireEvent.click(slot.getByRole("button", { name: "Show changed files for pull request #42" }));
    expect(slot.getByText("Loading changed files…")).toBeTruthy();
    number = 43;
    await getPluginQueryClient().invalidateQueries({ queryKey: changesKeys.summary("thr_changes") });
    await waitFor(() => expect(slot.getByRole("button", { name: /#43 PR 43/ })).toBeTruthy());
    expect(slot.getByRole("button", { name: "Show changed files for pull request #43" }).getAttribute("aria-expanded")).toBe("false");
    late.resolve(changesResult(repository("available"), {
      currentPullRequest: currentPr(42),
      githubStack: { pending: null, error: null, stack: {
        trunk: "main", currentBranch: "feature/42", trunkBehind: 0, prunableBranchCount: 0,
        branches: [42, 44].map((prNumber) => ({
          name: `feature/${prNumber}`, isCurrent: prNumber === 42, isMerged: false, isQueued: false,
          needsRebase: false, hasStash: false, stashCount: null,
          pr: { number: prNumber, url: currentPr(prNumber).url, title: `Old PR ${prNumber}`, state: "open", isDraft: false, metadataStale: false },
          diff: null, aheadOfRemote: 0, behindRemote: 0,
        })),
      } },
    }));
    await waitFor(() => expect(getPluginQueryClient().getQueryState(changesKeys.projection("thr_changes"))?.fetchStatus).toBe("idle"));
    expect(slot.getByRole("button", { name: /#43 PR 43/ })).toBeTruthy();
    expect(slot.queryByText("Loading changed files…")).toBeNull();
    expect(slot.getByRole("button", { name: "Show changed files for pull request #43" }).getAttribute("aria-expanded")).toBe("false");
    slot.lifecycle.unmount();
  });
  it.each([
    ["clean", repository("available"), "Clean"],
    ["absent", repository("absent"), "Unavailable"],
    ["unavailable", repository("unavailable"), "Unavailable"],
  ] as const)("renders %s repository state", async (_name, value, label) => {
    const slot = await changesSlot({ getChanges: () => changesResult(value) });
    await waitFor(() => expect(slot.getByText(label)).toBeTruthy());
    slot.lifecycle.unmount();
  });
  it("renders loading, then retries a bounded Changes error while the Work sibling remains", async () => {
    const pending = deferred<ChangesResult>();
    let retry = false;
    const getChanges = vi.fn(() => (retry ? changesResult() : pending.promise));
    const slot = await changesSlot({ getChanges });
    await waitFor(() =>
      expect(
        slot.getByText("Loading pull requests and working-tree changes…"),
      ).toBeTruthy(),
    );
    expect(slot.getByRole("tab", { name: "Work" })).toBeTruthy();
    pending.reject(new Error("repository offline"));
    await waitFor(() => expect(slot.getByRole("alert")).toBeTruthy());
    expect(slot.getByRole("tab", { name: "Work" })).toBeTruthy();
    retry = true;
    fireEvent.click(
      slot.getByRole("button", { name: "Retry pull request changes" }),
    );
    await waitFor(() => expect(slot.getByText("Clean")).toBeTruthy());
    expect(getChanges).toHaveBeenCalledTimes(6);
    slot.lifecycle.unmount();
  });
  it("shows the shared PR fact while thread-specific Changes data is loading", async () => {
    const pending = deferred<ChangesResult>();
    const sharedPullRequest = {
      number: 42,
      title: "Shared current PR",
      url: "https://github.com/acme/repo/pull/42",
      state: "open",
      head: "feature/shared",
      base: "main",
      checks: {
        failedCount: 0,
        passedCount: 2,
        pendingCount: 1,
        state: "pending",
        totalCount: 3,
      },
      review: { reviewRequestCount: 0, state: "approved" },
      attention: "none",
      mergeability: {
        mergeStateStatus: "CLEAN",
        mergeable: "MERGEABLE",
        state: "mergeable",
      },
      signal: { checks: "pending", review: "approved", reviewCommentCount: 0 },
    };
    const slot = await changesSlot({
      getChanges: () => pending.promise,
      threadPullRequests: { thr_changes: sharedPullRequest },
    });
    await waitFor(() =>
      expect(slot.getByRole("button", { name: /#42 Shared current PR/ })).toBeTruthy(),
    );
    expect(
      slot.getByText("Loading pull requests and working-tree changes…"),
    ).toBeTruthy();
    pending.resolve(changesResult(repository("available"), {
      currentPullRequest: sharedPullRequest,
    }));
    await waitFor(() => expect(slot.getByText("Clean")).toBeTruthy());
    expect(
      slot
        .getByRole("button", { name: "Copy PR number #42" })
        .querySelector('[data-icon="LoaderCircle"]')
        ?.getAttribute("data-motion"),
    ).toBe("spin");
    slot.lifecycle.unmount();
  });
  it.each([
    ["passing", "passing", "Checks passing"],
    ["failing", "failed", "Checks failed"],
    ["pending", "pending", "Checks pending"],
    ["unknown", "unknown", "Checks unavailable"],
    ["no_checks", "none", "No checks"],
  ] as const)("discloses aggregate-only Current PR checks in state %s", async (state, checks, label) => {
    const pr = currentPr(42);
    const slot = await changesSlot({
      getChanges: () => changesResult(repository("available"), { currentPullRequest: {
        ...pr,
        checks: { state, totalCount: 0, passedCount: 0, pendingCount: 0, failedCount: 0 },
        signal: { ...pr.signal, checks },
      } }),
    });
    const disclosure = await slot.findByRole("button", { name: "Show changed files for pull request #42" });
    fireEvent.click(disclosure);
    expect(slot.getByText(`Approved · ${label} · Mergeable`)).toBeTruthy();
    slot.lifecycle.unmount();
  });

  it("renders the non-stack Current PR and discloses stack branch files through the PR row", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: clipboardWrite },
    });
    const currentPullRequest = {
      number: 42,
      title: "Current PR",
      url: "https://github.com/acme/repo/pull/42",
      state: "open",
      head: "feature/current",
      base: "main",
      checks: {
        failedCount: 0,
        passedCount: 2,
        pendingCount: 0,
        state: "passing",
        totalCount: 2,
      },
      review: { reviewRequestCount: 0, state: "approved" },
      attention: "none",
      mergeability: {
        mergeStateStatus: "CLEAN",
        mergeable: "MERGEABLE",
        state: "mergeable",
      },
      signal: { checks: "passing", review: "approved", reviewCommentCount: 0 },
    };
    const nonStack = await changesSlot({
      getChanges: () =>
        changesResult(repository("available"), { currentPullRequest }),
    });
    await waitFor(() =>
      expect(nonStack.getByRole("button", { name: /#42 Current PR/ })).toBeTruthy(),
    );
    const currentPrNumber = nonStack.getByRole("button", {
      name: "Copy PR number #42",
    });
    expect(currentPrNumber.classList.contains("ws-pr-number-badge")).toBe(true);
    expect(currentPrNumber.classList.contains("ws-identifier-badge")).toBe(true);
    fireEvent.click(currentPrNumber);
    await waitFor(() =>
      expect(clipboardWrite).toHaveBeenCalledWith("PR #42"),
    );
    const nonStackDisclosure = nonStack.getByRole("button", {
      name: "Show changed files for pull request #42",
    });
    const currentUrlBadge = nonStack.getByRole("button", {
      name: "Copy PR URL #42",
    });
    fireEvent.click(currentUrlBadge);
    await waitFor(() => expect(clipboardWrite).toHaveBeenLastCalledWith(currentPullRequest.url));
    expect(nonStackDisclosure.getAttribute("aria-expanded")).toBe("false");
    expect(nonStackDisclosure.closest(".ws-stack-layer")).toBeTruthy();
    expect(
      (nonStack.getByRole("button", { name: "Current branch" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(nonStackDisclosure);
    expect(
      nonStack.getByText("Approved · 2 checks passed · Mergeable"),
    ).toBeTruthy();
    expect(nonStack.getByText("Changed files are unavailable.")).toBeTruthy();
    nonStack.lifecycle.unmount();

    const branch = {
      name: "feature/stack",
      isCurrent: false,
      isMerged: false,
      isQueued: false,
      needsRebase: false,
      hasStash: false,
      stashCount: null,
      pr: {
        number: 43,
        url: "https://github.com/acme/repo/pull/43",
        state: "open",
        title: "Stack branch",
        isDraft: false,
        metadataStale: false,
      },
      diff: {
        additions: 2,
        deletions: 1,
        files: [
          {
            path: "renamed.ts",
            previousPath: "old.ts",
            status: "renamed",
            additions: 2,
            deletions: 1,
          },
        ],
        truncated: false,
      },
      aheadOfRemote: 0,
      behindRemote: 0,
      checks: "passing",
      review: "approved",
    };
    const getPullRequestFileDiff = vi.fn(({ path }: {
      threadId: string;
      pullRequestNumber: number;
      path: string;
    }) => ({
      kind: "patch",
      path,
      patch: "@@ -1 +1 @@\n-old\n+new",
      message: null,
    }));
    const stack = await changesSlot({
      getChanges: () =>
        changesResult(repository("available"), {
          stack: {
            number: 17,
            base: "main",
            currentPullRequest: 43,
            pullRequests: [],
          },
          githubStack: {
            stack: {
              trunk: "main",
              currentBranch: "feature/stack",
              branches: [branch],
              trunkBehind: 0,
              prunableBranchCount: 0,
            },
            pending: null,
            error: null,
          },
        }),
      getPullRequestFileDiff,
    });
    await waitFor(() =>
      expect(
        stack.getByRole("list", { name: "GitHub Stack based on main" }),
      ).toBeTruthy(),
    );
    const stackNumber = stack.getByLabelText("Copy stack number #17");
    expect(stackNumber.textContent).toBe("#17");
    expect(stackNumber.querySelector("svg")).toBeTruthy();
    const stackPrNumber = stack.getByRole("button", {
      name: "Copy PR number #43",
    });
    expect(stackPrNumber.textContent).toBe("#43");
    expect(stackPrNumber.compareDocumentPosition(stackNumber)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const disclosure = stack.getByRole("button", {
      name: /#43 Stack branch.*Show changed files for pull request #43/,
    });
    const trailingDisclosure = stack.getByRole("button", {
      name: "Show changed files for pull request #43",
    });
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(stack.getByRole("button", { name: "Copy PR URL #43" }), { key: "Enter" });
    await waitFor(() => expect(clipboardWrite).toHaveBeenLastCalledWith(branch.pr.url));
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    expect(trailingDisclosure.classList.contains("ws-stack-expand")).toBe(true);
    expect(
      trailingDisclosure.parentElement?.parentElement?.lastElementChild,
    ).toBe(trailingDisclosure.parentElement);
    fireEvent.keyDown(disclosure, { key: "Enter" });
    fireEvent.click(disclosure);
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    expect(trailingDisclosure.getAttribute("aria-expanded")).toBe("true");
    expect(stack.getByText("renamed.ts")).toBeTruthy();
    expect(
      stack.getAllByLabelText("2 lines added")
        .find((count) => count.classList.contains("ws-file-additions"))
        ?.textContent,
    ).toBe("+2");
    expect(
      stack.getAllByLabelText("1 line deleted")
        .find((count) => count.classList.contains("ws-file-deletions"))
        ?.textContent,
    ).toBe("−1");
    fireEvent.click(
      stack.getByRole("button", {
        name: "Open pull request diff for renamed.ts",
      }),
    );
    await waitFor(() =>
      expect(getPullRequestFileDiff).toHaveBeenCalledWith({
        threadId: "thr_changes",
        pullRequestNumber: 43,
        path: "renamed.ts",
      }),
    );
    const file = stack.getByRole("button", {
      name: "Open pull request diff for renamed.ts",
    });
    const close = stack.getByRole("button", {
      name: "Close diff for renamed.ts",
    });
    expect(file.compareDocumentPosition(close)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    stack.lifecycle.unmount();
  });

  it("uses the shared thread PR fact when the local Changes projection is stale", async () => {
    const staleCurrentPullRequest = {
      number: 44,
      title: "Review state convergence",
      url: "https://github.com/acme/repo/pull/44",
      state: "open",
      head: "feature/converged",
      base: "main",
      checks: {
        failedCount: 0,
        passedCount: 2,
        pendingCount: 0,
        state: "passing",
        totalCount: 2,
      },
      review: { reviewRequestCount: 0, state: "changes_requested" },
      attention: "changes_requested",
      mergeability: {
        mergeStateStatus: "CLEAN",
        mergeable: "MERGEABLE",
        state: "mergeable",
      },
      signal: {
        checks: "passing",
        review: "changes_requested",
        reviewCommentCount: 0,
      },
    };
    const slot = await changesSlot({
      getChanges: () =>
        changesResult(repository("available"), {
          currentPullRequest: staleCurrentPullRequest,
        }),
      threadPullRequests: {
        thr_changes: {
          ...staleCurrentPullRequest,
          review: { reviewRequestCount: 1, state: "review_required" },
          signal: {
            checks: "passing",
            review: "review_required",
            requestedReviewers: ["octocat"],
            reviewCommentCount: 0,
          },
          attention: "review_requested",
          stackNumber: null,
        },
      },
    });
    const disclosure = await slot.findByRole("button", {
      name: "Show changed files for pull request #44",
    });
    fireEvent.click(disclosure);
    expect(
      slot.getByText("Review: octocat · 2 checks passed · Mergeable"),
    ).toBeTruthy();
    slot.lifecycle.unmount();
  });

  it("treats a one-branch gh-stack projection as a standalone pull request with changed files", async () => {
    const currentPullRequest = {
      number: 1279,
      title: "Upgrade Pulumi",
      url: "https://github.com/acme/repo/pull/1279",
      state: "open",
      head: "deps/upgrade-pulumi",
      base: "main",
      checks: {
        failedCount: 1,
        passedCount: 99,
        pendingCount: 0,
        state: "failing",
        totalCount: 100,
      },
      review: { reviewRequestCount: 0, state: "changes_requested" },
      attention: "checks_failed",
      mergeability: {
        mergeStateStatus: "BLOCKED",
        mergeable: "MERGEABLE",
        state: "blocked",
      },
      signal: {
        checks: "failed",
        review: "changes_requested",
        reviewCommentCount: 0,
      },
    };
    const branch = {
      name: "deps/upgrade-pulumi",
      isCurrent: true,
      isMerged: false,
      isQueued: false,
      needsRebase: false,
      hasStash: false,
      stashCount: null,
      pr: {
        number: 1279,
        url: currentPullRequest.url,
        state: "open",
        title: currentPullRequest.title,
        isDraft: false,
        metadataStale: false,
      },
      diff: {
        additions: 382,
        deletions: 141,
        files: [
          {
            path: "infra/pyproject.toml",
            previousPath: null,
            status: "modified",
            additions: 1,
            deletions: 1,
          },
        ],
        truncated: true,
      },
      aheadOfRemote: 0,
      behindRemote: 0,
      checks: "failed",
      review: "changes_requested",
    };
    const slot = await changesSlot({
      getChanges: () =>
        changesResult(repository("available"), {
          currentPullRequest,
          stack: null,
          githubStack: {
            stack: {
              trunk: "main",
              currentBranch: branch.name,
              branches: [branch],
              trunkBehind: 0,
              prunableBranchCount: 0,
            },
            pending: null,
            error: null,
          },
        }),
    });

    await waitFor(() =>
      expect(slot.getByRole("button", { name: /#1279 Upgrade Pulumi/ })).toBeTruthy(),
    );
    expect(
      slot.queryByRole("list", { name: "GitHub Stack based on main" }),
    ).toBeNull();
    const disclosure = slot.getByRole("button", {
      name: "Show changed files for pull request #1279",
    });
    const row = disclosure.closest(".ws-stack-layer");
    expect(row).toBeTruthy();
    expect(slot.container.querySelector(".ws-current-pr-card")).toBeNull();
    expect(row?.querySelectorAll(".ws-stack-action-slot")).toHaveLength(3);
    expect(
      (slot.getByRole("button", { name: "Current branch" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(disclosure.querySelector("svg path")?.getAttribute("d")).toBe(
      "m9 18 6-6-6-6",
    );
    fireEvent.click(disclosure);
    expect(
      slot
        .getByRole("button", {
          name: "Hide changed files for pull request #1279",
        })
        .querySelector("svg path")
        ?.getAttribute("d"),
    ).toBe("m6 9 6 6 6-6");
    expect(slot.getByText("infra/pyproject.toml")).toBeTruthy();
    expect(slot.getByLabelText("1 line added").textContent).toBe("+1");
    expect(slot.getByLabelText("1 line deleted").textContent).toBe("−1");
    slot.lifecycle.unmount();
  });
  it("refreshes Changes exactly once without calling the legacy aggregate on manual refresh", async () => {
    const getChanges = vi.fn(() => changesResult());
    const getWorkContext = vi.fn(() => context);
    const getGitHubApiHealth = vi.fn(() => ({
      state: "available",
      scope: "unknown",
      message: null,
      retryAt: null,
    }));
    const slot = await changesSlot({
      getChanges,
      getWorkContext,
      getGitHubApiHealth,
    });
    await waitFor(() => expect(getChanges).toHaveBeenCalledTimes(3));
    expect(getWorkContext).not.toHaveBeenCalled();
    fireEvent.click(slot.getByRole("button", { name: "Refresh work context" }));
    await waitFor(() => expect(getChanges).toHaveBeenCalledTimes(6));
    await waitFor(() => expect(getGitHubApiHealth).toHaveBeenCalledTimes(2));
    expect(getChanges).toHaveBeenCalledTimes(6);
    expect(getWorkContext).not.toHaveBeenCalled();
    slot.lifecycle.unmount();
  });
  it("invalidates only the matching Changes thread and family", async () => {
    const getChanges = vi.fn(() => changesResult());
    const getWorkContext = vi.fn(() => context);
    const slot = await changesSlot({ getChanges, getWorkContext });
    await waitFor(() => expect(getChanges).toHaveBeenCalledTimes(3));
    expect(getWorkContext).not.toHaveBeenCalled();
    await slot.behavior.emitRealtime("work-sidebar:changed", {
      family: "changes",
      threadId: "thr_other",
    });
    expect(getChanges).toHaveBeenCalledTimes(3);
    await slot.behavior.emitRealtime("work-sidebar:changed", {
      family: "work",
      threadId: "thr_changes",
    });
    expect(getChanges).toHaveBeenCalledTimes(3);
    await slot.behavior.emitRealtime("work-sidebar:changed", {
      family: "changes",
      threadId: "thr_changes",
    });
    await waitFor(() => expect(getChanges).toHaveBeenCalledTimes(6));
    expect(getChanges).toHaveBeenCalledTimes(6);
    expect(getWorkContext).not.toHaveBeenCalled();
    slot.lifecycle.unmount();
  });
  it("renders Changes when the Work status query fails", async () => {
    const getChanges = vi.fn(() => changesResult(repository("available")));
    const getWorkStatus = vi.fn(() =>
      Promise.reject(new Error("Work unavailable")),
    );
    const slot = await changesSlot({ getChanges, getWorkStatus });
    await waitFor(() => expect(slot.getByText("Clean")).toBeTruthy());
    expect(slot.getByRole("tabpanel").textContent).toContain("main");
    expect(slot.queryByRole("heading", { name: "Changes" })).toBeNull();
    expect(getChanges).toHaveBeenCalledTimes(3);
    slot.lifecycle.unmount();
  });
  it("renders clean and dirty repository states through the registered panel and preserves global health", async () => {
    const getChanges = vi.fn(() =>
      changesResult(repository("available", true)),
    );
    const slot = await changesSlot({
      getChanges,
      getGitHubApiHealth: () => ({
        state: "rate_limited",
        scope: "graphql",
        message: "GitHub GraphQL is rate limited; using REST where possible.",
        retryAt: null,
        limits: {
          graphql: { limit: 5_000, remaining: 0, resetAt: null },
          rest: { limit: 5_000, remaining: 4_812, resetAt: null },
        },
      }),
    });
    await waitFor(() => expect(slot.getByText("Changed")).toBeTruthy());
    fireEvent.click(
      slot.getByRole("button", { name: "Show 3 working-tree files" }),
    );
    expect(slot.getByText("renamed.ts")).toBeTruthy();
    expect(slot.getByText("new.ts")).toBeTruthy();
    expect(slot.getByText("old.ts")).toBeTruthy();
    expect(
      slot.getByText("GraphQL limited · GQL 0/5,000 · REST 4,812/5,000"),
    ).toBeTruthy();
    const indicator = slot.container.querySelector(".ws-github-api-indicator");
    const tooltip = document.getElementById(
      indicator?.getAttribute("aria-describedby") ?? "",
    );
    expect(tooltip?.getAttribute("aria-label")?.length).toBeLessThanOrEqual(40);
    expect(getChanges).toHaveBeenCalledTimes(3);
    slot.lifecycle.unmount();
  });
  it("keeps checkout busy through success and failure, and lazily opens/closes isolated file previews", async () => {
    const checkout = deferred<{
      ok: boolean;
      message: string;
      tone?: "success" | "warning" | "error";
      detail: null;
    }>();
    let shouldFailCheckout = false;
    const getWorkingTreeFileDiff = vi.fn(({ path }: { path: string }) => ({
      kind: "binary" as const,
      path,
      patch: null,
      message: "This binary file cannot be shown as a text diff.",
    }));
    const branch = {
      name: "feature/checkout",
      isCurrent: false,
      isMerged: false,
      isQueued: false,
      needsRebase: false,
      hasStash: false,
      stashCount: null,
      pr: null,
      diff: { additions: 1, deletions: 0, files: [], truncated: false },
      aheadOfRemote: 0,
      behindRemote: 0,
    };
    const slot = await changesSlot({
      getChanges: () =>
        changesResult(repository("available", true), {
          stack: {
            number: 72,
            base: "main",
            currentPullRequest: 0,
            pullRequests: [],
          },
          githubStack: {
            stack: {
              trunk: "main",
              currentBranch: "main",
              branches: [branch],
              trunkBehind: 0,
              prunableBranchCount: 0,
            },
            pending: null,
            error: null,
          },
        }),
      checkoutStackBranch: () =>
        shouldFailCheckout
          ? {
              ok: false,
              message: "Checkout blocked",
              tone: "error",
              detail: null,
            }
          : checkout.promise,
      getWorkingTreeFileDiff,
    });

    await waitFor(() =>
      expect(
        slot.getByRole("button", { name: "Check out feature/checkout" }),
      ).toBeTruthy(),
    );
    fireEvent.click(
      slot.getByRole("button", { name: "Check out feature/checkout" }),
    );
    await waitFor(() =>
      expect(
        slot
          .getByRole("button", { name: "Checking out feature/checkout" })
          .hasAttribute("disabled"),
      ).toBe(true),
    );
    checkout.resolve({ ok: true, message: "Checked out", detail: null });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Checked out"),
    );
    shouldFailCheckout = true;
    fireEvent.click(
      slot.getByRole("button", { name: "Check out feature/checkout" }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Checkout blocked"),
    );
    expect(
      slot.inspection.rpcCalls.filter(
        (call) => call.method === "checkoutStackBranch",
      ),
    ).toHaveLength(2);

    fireEvent.click(
      slot.getByRole("button", { name: /(?:Show|Hide) 3 working-tree files/ }),
    );
    fireEvent.click(
      slot.getByRole("button", {
        name: "Open uncommitted diff for renamed.ts",
      }),
    );
    await waitFor(() =>
      expect(getWorkingTreeFileDiff).toHaveBeenCalledWith({
        threadId: "thr_changes",
        path: "renamed.ts",
      }),
    );
    await waitFor(() =>
      expect(
        slot.getByText("This binary file cannot be shown as a text diff."),
      ).toBeTruthy(),
    );
    fireEvent.click(
      slot.getByRole("button", { name: "Close diff for renamed.ts" }),
    );
    expect(
      slot.queryByRole("button", { name: "Close diff for renamed.ts" }),
    ).toBeNull();
    slot.lifecycle.unmount();
  });

  it("clears an opened file selection on panel unmount without disturbing another thread", async () => {
    const getWorkingTreeFileDiff = vi.fn(({ path }: { path: string }) => ({
      kind: "binary" as const,
      path,
      patch: null,
      message: "This binary file cannot be shown as a text diff.",
    }));
    const fixture = {
      getChanges: () => changesResult(repository("available", true)),
      getWorkingTreeFileDiff,
    };
    const slot = await changesSlot(fixture);
    await waitFor(() =>
      expect(
        slot.getByRole("button", { name: "Show 3 working-tree files" }),
      ).toBeTruthy(),
    );
    fireEvent.click(
      slot.getByRole("button", { name: "Show 3 working-tree files" }),
    );
    fireEvent.click(
      slot.getByRole("button", {
        name: "Open uncommitted diff for renamed.ts",
      }),
    );
    await waitFor(() =>
      expect(
        slot.getByRole("button", { name: "Close diff for renamed.ts" }),
      ).toBeTruthy(),
    );
    changesInteractionStore.getState().selectFile("thr_other", "other.ts");

    slot.lifecycle.unmount();
    expect(
      changesInteractionStore.getState().byThread.get("thr_changes")
        ?.selectedFilePath,
    ).toBeNull();
    expect(
      changesInteractionStore.getState().byThread.get("thr_other")
        ?.selectedFilePath,
    ).toBe("other.ts");

    const remounted = await changesSlot(fixture);
    await waitFor(() => expect(remounted.getByText("Changed")).toBeTruthy());
    expect(
      remounted.queryByRole("button", { name: "Close diff for renamed.ts" }),
    ).toBeNull();
    remounted.lifecycle.unmount();
  });
});

describe("R41 registered host refresh and selected head identity", () => {
  it("coalesces actual mounted duplicate realtime consumers but keeps a distinct successor", async () => {
    const gate = deferred<{ ok: boolean }>(); let calls = 0;
    const fixture = { getChanges: () => changesResult(repository("available"), { currentPullRequest: currentPr(42) }),
      invalidateChangesRemote: vi.fn(() => { calls++; return calls === 1 ? gate.promise : { ok: true }; }) };
    const first = await changesSlot(fixture);
    const app = await loadPluginApp(() => import("../../../app"));
    const second = renderSlot(app.threadPanelActions[0]!, { threadId: "thr_changes", params: null, environment: null }, { rpc: rpc(fixture) });
    await waitFor(() => expect(getPluginQueryClient().getQueryData(changesKeys.summary("thr_changes"))).toBeTruthy());
    const event = { family: "changes", threadId: "thr_changes" };
    await first.behavior.emitRealtime("work-sidebar:changed", event);
    await second.behavior.emitRealtime("work-sidebar:changed", event);
    await waitFor(() => expect(calls).toBe(1));
    await second.behavior.emitRealtime("work-sidebar:changed", { ...event });
    gate.reject(new Error("first refresh failed"));
    await waitFor(() => expect(calls).toBe(2));
    first.lifecycle.unmount(); second.lifecycle.unmount();
  });

  it("a selected sibling SHA change refetches its patch with current fingerprint unchanged", async () => {
    const member = currentPr(43);
    const fileDiff = { additions: 1, deletions: 0, files: [{ path: "sibling.ts", previousPath: null, status: "modified", additions: 1, deletions: 0 }], truncated: false };
    const layer = { ...member, draft: false, state: "open", checks: "passing", review: "approved", reviewCommentCount: 0 };
    const data = changesResult(repository("available"), { currentPullRequest: currentPr(42),
      stack: { number: 17, base: "main", currentPullRequest: 42, pullRequests: [layer] },
      githubStack: { pending: null, error: null, stack: { trunk: "main", currentBranch: "feature/42", trunkBehind: null, prunableBranchCount: null,
        branches: [{ name: member.head, isCurrent: false, isMerged: false, isQueued: false, needsRebase: false, hasStash: false, stashCount: null,
          pr: { number: 43, url: member.url, state: "open", title: member.title, isDraft: false, metadataStale: false }, diff: fileDiff, aheadOfRemote: null, behindRemote: null }] } },
    });
    const remote = { files: [{ url: member.url, head: member.head, base: member.base, headSha: "old", baseSha: "base", diff: fileDiff }] };
    const patches = vi.fn(({ path }: { path: string }) => ({ kind: "absent", path, patch: null, message: "No diff" }));
    const slot = await changesSlot({ getChanges: () => data, getChangesRemoteFiles: () => remote, getPullRequestFileDiff: patches });
    await waitFor(() => expect(slot.getByRole("button", { name: /#43 PR 43/ })).toBeTruthy());
    await waitFor(() => expect(getPluginQueryClient().getQueriesData({ queryKey: ["work-sidebar", "changes-remote"] }).some(([, value]) => Boolean(value))).toBe(true));
    fireEvent.click(slot.getByRole("button", { name: "Show changed files for pull request #43" }));
    fireEvent.click(slot.getByRole("button", { name: "Open pull request diff for sibling.ts" }));
    await waitFor(() => expect(patches).toHaveBeenCalledTimes(1));
    const key = getPluginQueryClient().getQueriesData({ queryKey: ["work-sidebar", "changes-remote"] }).find(([, value]) => Boolean(value))![0];
    getPluginQueryClient().setQueryData(key, { files: [{ ...remote.files[0], headSha: "new" }] });
    await waitFor(() => expect(patches).toHaveBeenCalledTimes(2));
    slot.lifecycle.unmount();
  });
});


describe("R41 registered refresh failure recovery", () => {
  it.each(["realtime", "manual", "fingerprint"])("%s refresh reports failure and permits a successful retry", async (trigger) => {
    let failed = true; let fingerprint = "one";
    const invalidate = vi.fn(async () => { if (failed) throw new Error("remote refresh failed"); return { ok: true }; });
    const fixture = {
      getChanges: () => changesResult(repository("available"), { currentPullRequest: currentPr(42) }),
      getChangesFingerprint: () => ({ fingerprint }),
      invalidateChangesRemote: invalidate,
    };
    const slot = await changesSlot(fixture);
    await waitFor(() => expect(getPluginQueryClient().getQueryData(changesKeys.summary("thr_changes"))).toBeTruthy());
    if (trigger === "realtime") await slot.behavior.emitRealtime("work-sidebar:changed", { family: "changes", threadId: "thr_changes" });
    else if (trigger === "manual") fireEvent.click(slot.getByRole("button", { name: "Refresh work context" }));
    else {
      await waitFor(() => expect(getPluginQueryClient().getQueryData(changesKeys.fingerprint("thr_changes", currentPr(42).url))).toBeTruthy());
      fingerprint = "two";
      await getPluginQueryClient().refetchQueries({ queryKey: changesKeys.fingerprint("thr_changes", currentPr(42).url) });
    }
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(trigger === "manual" ? "Could not refresh sidebar." : "Could not refresh Changes."));
    expect(invalidate).toHaveBeenCalledTimes(1);
    failed = false;
    fireEvent.click(slot.getByRole("button", { name: "Refresh work context" }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(slot.getByRole("button", { name: "Refresh work context" })).toHaveProperty("disabled", false));
    expect(toast.error).toHaveBeenCalledTimes(1);
    slot.lifecycle.unmount();
  });
});
