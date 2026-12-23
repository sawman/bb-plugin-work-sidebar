// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type PropsWithChildren } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "../../../query-runtime";
import { trackerKeys } from "../../tracker/model";
import { normalizeThreadGroups } from "../model";
import { threadPreferenceSchemas } from "../schemas";
import {
  BRANCH_DIVERGENCE_REFRESH_MS,
  QUEUED_MESSAGE_REFRESH_MS,
  threadQueryKeys,
  threadQueryPolicies,
  saveThreadGroups,
  saveSidebarAppearance,
  useArchivedThreadsQuery,
  useQueuedMessagesQuery,
  useSidebarBranchDivergenceQuery,
  useThreadHierarchyMutation,
  type ThreadsRpc,
} from "../queries";

function queryWrapper(client: QueryClient) {
  return function QueryWrapper({ children }: PropsWithChildren) {
    return createElement(QueryClientProvider, { client }, children);
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

afterEach(() => vi.useRealTimers());

describe("R9 Threads query ownership", () => {
  it("shares one roster divergence read and polls only while Threads is visible", async () => {
    expect(threadQueryPolicies.branchDivergence).toMatchObject({
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
    });
    vi.useFakeTimers();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const rpc = {
      call: vi.fn(async () => ({
        divergences: {
          thr_one: { upstream: "origin/feature/one", ahead: 2, behind: 1 },
        },
      })),
    };
    const targets = [
      { threadId: "thr_one", environmentId: "env_one", branchName: "feature/one" },
    ];
    const view = renderHook(
      ({ active }: { active: boolean }) =>
        useSidebarBranchDivergenceQuery(
          rpc as unknown as ThreadsRpc,
          targets,
          active,
        ),
      { initialProps: { active: false }, wrapper: queryWrapper(client) },
    );
    expect(rpc.call).not.toHaveBeenCalled();
    view.rerender({ active: true });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(rpc.call).toHaveBeenCalledWith("sidebarBranchDivergence", { targets });
    expect(view.result.current.data?.thr_one).toEqual({
      upstream: "origin/feature/one",
      ahead: 2,
      behind: 1,
    });
    await act(async () => vi.advanceTimersByTimeAsync(BRANCH_DIVERGENCE_REFRESH_MS));
    expect(rpc.call).toHaveBeenCalledTimes(2);
    view.rerender({ active: false });
    await act(async () => vi.advanceTimersByTimeAsync(BRANCH_DIVERGENCE_REFRESH_MS * 2));
    expect(rpc.call).toHaveBeenCalledTimes(2);
    view.unmount();
    client.clear();
    vi.useRealTimers();
  });

  it("reads an oversized roster sequentially and retains its merged data when a later batch fails", async () => {
    const client = new QueryClient();
    const targets = Array.from({ length: 201 }, (_, index) => ({
      threadId: `thr_${index}`,
      environmentId: `env_${index}`,
      branchName: `feature/${index}`,
    }));
    const firstBatch = deferred<void>();
    const divergenceSchema = threadPreferenceSchemas.sidebarBranchDivergence;
    const initialDivergences = Object.fromEntries(
      targets.map(({ threadId, branchName }, index) => [
        threadId,
        index === 199
          ? null
          : { upstream: `origin/${branchName}`, ahead: index, behind: 1 },
      ]),
    );
    const refreshError = new Error("last divergence batch failed");
    let refreshing = false;
    const rpc = {
      call: vi.fn(async (method: string, input: { targets: typeof targets }) => {
        expect(method).toBe("sidebarBranchDivergence");
        const { targets: batch } = divergenceSchema.input.parse(input);
        if (batch.length === 200) await firstBatch.promise;
        if (refreshing && batch.length === 1) throw refreshError;
        return divergenceSchema.output.parse({
          divergences: Object.fromEntries(
            batch.map(({ threadId }) => {
              const value = initialDivergences[threadId];
              return [threadId, refreshing && value ? { ...value, ahead: 999 } : value];
            }),
          ),
        });
      }),
    };
    const reversedTargets = [...targets].reverse();
    const wrapper = queryWrapper(client);
    const view = renderHook(
      () => ({
        roster: useSidebarBranchDivergenceQuery(
          rpc as unknown as ThreadsRpc,
          targets,
          true,
        ),
        reordered: useSidebarBranchDivergenceQuery(
          rpc as unknown as ThreadsRpc,
          reversedTargets,
          true,
        ),
      }),
      { wrapper },
    );

    const expectedCalls = [
      ["sidebarBranchDivergence", { targets: targets.slice(0, 200) }],
      ["sidebarBranchDivergence", { targets: targets.slice(200) }],
    ];
    expect(rpc.call.mock.calls.map(([, input]) => input.targets.length)).toEqual([200]);
    expect(view.result.current.roster.data).toBeUndefined();
    await act(async () => firstBatch.resolve());
    await waitFor(() => {
      expect(view.result.current.roster.data).toEqual(initialDivergences);
      expect(view.result.current.reordered.data).toBe(view.result.current.roster.data);
    });
    expect(rpc.call.mock.calls).toEqual(expectedCalls);

    refreshing = true;
    await act(async () => {
      await expect(view.result.current.roster.refetch({ throwOnError: true }))
        .rejects.toBe(refreshError);
    });
    expect(view.result.current.roster.data).toEqual(initialDivergences);
    expect(rpc.call.mock.calls).toEqual([...expectedCalls, ...expectedCalls]);
    view.unmount();
    client.clear();
  });

  it("observes queued messages only while the Work tab is active", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rpc = {
      call: vi.fn(async () => ({
        messages: [
          {
            threadId: "thr_retry",
            count: 1,
            nextSendAt: 1_800_000_000_000,
            waitingLabel: "Retry: Provider overloaded",
            retryReason: "Provider overloaded",
          },
        ],
      })),
    };
    const view = renderHook(
      ({ active }: { active: boolean }) =>
        useQueuedMessagesQuery(rpc as unknown as ThreadsRpc, active),
      { initialProps: { active: false }, wrapper: queryWrapper(client) },
    );
    expect(view.result.current.fetchStatus).toBe("idle");
    expect(rpc.call).not.toHaveBeenCalled();
    view.rerender({ active: true });
    await waitFor(() => expect(rpc.call).toHaveBeenCalledWith(
      "sidebarQueuedMessages",
      null,
    ));
    await waitFor(() =>
      expect(view.result.current.data).toEqual([
        expect.objectContaining({ threadId: "thr_retry" }),
      ]),
    );
    view.unmount();
    client.clear();
  });

  it("safety-refreshes queued messages every two seconds only while active", async () => {
    vi.useFakeTimers();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rpc = {
      call: vi.fn().mockResolvedValue({ messages: [] }),
    };
    const view = renderHook(
      ({ active }: { active: boolean }) =>
        useQueuedMessagesQuery(rpc as unknown as ThreadsRpc, active),
      { initialProps: { active: true }, wrapper: queryWrapper(client) },
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(rpc.call).toHaveBeenCalledTimes(1);
    await act(async () =>
      vi.advanceTimersByTimeAsync(QUEUED_MESSAGE_REFRESH_MS),
    );
    expect(rpc.call).toHaveBeenCalledTimes(2);
    view.rerender({ active: false });
    await act(async () =>
      vi.advanceTimersByTimeAsync(QUEUED_MESSAGE_REFRESH_MS * 2),
    );
    expect(rpc.call).toHaveBeenCalledTimes(2);
    view.unmount();
    client.clear();
    vi.useRealTimers();
  });
  it("round-trips text scale through the shared typed appearance query", async () => {
    const client = new QueryClient();
    const rpc = {
      call: vi.fn(async (method: string, input: unknown) => {
        expect(method).toBe("saveSidebarAppearance");
        expect(input).toEqual({ textScale: 1.1 });
        return { rowHeight: 40, textScale: 1.1 };
      }),
    };
    await expect(
      saveSidebarAppearance(
        client,
        rpc as unknown as ThreadsRpc,
        { textScale: 1.1 },
      ),
    ).resolves.toEqual({ rowHeight: 40, textScale: 1.1 });
    expect(client.getQueryData(threadQueryKeys.appearance())).toEqual({
      rowHeight: 40,
      textScale: 1.1,
    });
    client.clear();
  });

  it("keeps preferences/groups/order in typed Query and normalizes groups without importing server.ts", async () => {
    expect(
      normalizeThreadGroups({
        groups: [
          { id: "group_later", name: "Later", threadIds: ["thr_1", "thr_1"] },
        ],
      }),
    ).toEqual([{ id: "group_later", name: "Later", threadIds: ["thr_1"] }]);
    expect(threadQueryKeys.groups()).toEqual([
      "work-sidebar",
      "sidebar",
      "threads",
      "groups",
    ]);
    expect(threadQueryPolicies.groups).toMatchObject({
      staleTime: Infinity,
      retry: false,
    });
    const client = new QueryClient();
    const rpc = {
      call: async (method: string, input: unknown) => ({
        groups:
          input && method === "saveThreadGroups"
            ? (input as { groups: unknown[] }).groups
            : [],
      }),
    };
    await saveThreadGroups(client, rpc as unknown as ThreadsRpc, [
      { id: "group_later", name: "Later", threadIds: ["thr_1"] },
    ]);
    expect(client.getQueryData(threadQueryKeys.groups())).toEqual({
      groups: [
        { id: "group_later", name: "Later", threadIds: ["thr_1"] },
      ],
      activeGroupPosition: 0,
      disclosures: {},
    });
  });

  it("caches archive reads while collapsed and refreshes them when the active roster changes", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rpc = {
      call: vi.fn(async () => ({
        available: true,
        threads: [{ id: "thr_archived" }],
      })),
    };
    const view = renderHook(
      ({ roster }: { roster: string }) =>
        useArchivedThreadsQuery(rpc as unknown as ThreadsRpc, roster),
      {
        initialProps: { roster: "thr_active" },
        wrapper: queryWrapper(client),
      },
    );
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(rpc.call).toHaveBeenCalledTimes(1));
    view.rerender({ roster: "thr_active" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(rpc.call).toHaveBeenCalledTimes(1);
    view.rerender({ roster: "thr_active" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(rpc.call).toHaveBeenCalledTimes(1);
    view.rerender({ roster: "thr_changed" });
    await waitFor(() => expect(rpc.call).toHaveBeenCalledTimes(2));
    view.rerender({ roster: "thr_changed" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(rpc.call).toHaveBeenCalledTimes(2);
    view.rerender({ roster: "thr_changed" });
    view.rerender({ roster: "thr_changed" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(rpc.call).toHaveBeenCalledTimes(2);
    view.unmount();
    client.clear();
  });

  it("keeps populated archive data visible through an error and supports one explicit retry", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rpc = {
      call: vi
        .fn()
        .mockResolvedValueOnce({
          available: true,
          threads: [{ id: "thr_archived" }],
        })
        .mockRejectedValueOnce(new Error("archive unavailable"))
        .mockRejectedValueOnce(new Error("archive unavailable"))
        .mockResolvedValueOnce({
          available: true,
          threads: [{ id: "thr_retried" }],
        }),
    };
    const view = renderHook(
      () => useArchivedThreadsQuery(rpc as unknown as ThreadsRpc, "stable"),
      {
        wrapper: queryWrapper(client),
      },
    );
    await waitFor(() =>
      expect(view.result.current.archive.data).toEqual([
        { id: "thr_archived" },
      ]),
    );
    let failed!: Awaited<
      ReturnType<typeof view.result.current.archive.refetch>
    >;
    await act(async () => {
      failed = await view.result.current.archive.refetch();
    });
    expect(failed.isError).toBe(true);
    expect(view.result.current.archive.data).toEqual([{ id: "thr_archived" }]);
    await act(async () => {
      await view.result.current.archive.refetch();
    });
    await waitFor(() =>
      expect(view.result.current.archive.data).toEqual([{ id: "thr_retried" }]),
    );
    expect(rpc.call).toHaveBeenCalledTimes(4);
    view.unmount();
    client.clear();
  });

  it("reroots every affected Work projection and refreshes the shared task families", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rpc = {
      call: vi.fn(async () => ({
        threadId: "thr_child",
        parentThreadId: null,
        oldRootThreadId: "thr_root",
        newRootThreadId: "thr_child",
        affectedThreadIds: ["thr_child", "thr_nested"],
      })),
    };
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const view = renderHook(
      () => useThreadHierarchyMutation(rpc as unknown as ThreadsRpc),
      { wrapper: queryWrapper(client) },
    );

    await act(async () => {
      await view.result.current.mutateAsync({
        threadId: "thr_child",
        parentThreadId: null,
      });
    });

    expect(rpc.call).toHaveBeenCalledWith("moveSidebarThread", {
      threadId: "thr_child",
      parentThreadId: null,
    });
    const workKeys = (threadId: string) => [
      queryKeys.work.status(threadId),
      queryKeys.work.activity(threadId),
      queryKeys.work.backgroundJobs(threadId),
      queryKeys.work.outcome(threadId),
      queryKeys.work.goal(threadId),
      queryKeys.work.plan(threadId),
      queryKeys.work.itemQueue(threadId),
      trackerKeys.context(threadId),
    ];
    expect(invalidate.mock.calls).toEqual([
      [{ queryKey: threadQueryKeys.root }],
      ...workKeys("thr_child").map((queryKey) => [{ queryKey }]),
      ...workKeys("thr_nested").map((queryKey) => [{ queryKey }]),
      [{ queryKey: queryKeys.sidebar.tasks.list() }],
      [{ queryKey: queryKeys.sidebar.tasks.links() }],
    ]);
  });

  it("starts all affected thread invalidations as one batch", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rpc = {
      call: vi.fn(async () => ({
        threadId: "thr_child",
        parentThreadId: null,
        oldRootThreadId: "thr_root",
        newRootThreadId: "thr_child",
        affectedThreadIds: ["thr_child", "thr_nested"],
      })),
    };
    const rootInvalidation = deferred<void>();
    const cardInvalidation = deferred<void>();
    const invalidate = vi
      .spyOn(client, "invalidateQueries")
      .mockImplementation((filters) =>
        JSON.stringify(filters?.queryKey) === JSON.stringify(threadQueryKeys.root)
          ? rootInvalidation.promise
          : cardInvalidation.promise,
      );
    const view = renderHook(
      () => useThreadHierarchyMutation(rpc as unknown as ThreadsRpc),
      { wrapper: queryWrapper(client) },
    );

    let mutation!: Promise<unknown>;
    await act(async () => {
      mutation = view.result.current.mutateAsync({
        threadId: "thr_child",
        parentThreadId: null,
      });
      rootInvalidation.resolve();
      await Promise.resolve();
    });

    expect(invalidate).toHaveBeenCalledTimes(1 + 2 * (7 + 1));
    cardInvalidation.resolve();
    await act(async () => {
      await mutation;
    });
    expect(invalidate).toHaveBeenCalledTimes(1 + 2 * (7 + 1) + 2);
    view.unmount();
    client.clear();
  });
});
