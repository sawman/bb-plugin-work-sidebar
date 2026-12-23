import { describe, expect, it, vi } from "vitest";
import { createServerLifecycle } from "../../../server-lifecycle";
import { createWorkContextRegistration } from "../server-registration";

function timelineFixture(status: "active" | "paused" | "blocked" | "usageLimited" | "budgetLimited" | "complete" = "active") {
  return {
    rows: [
      {
        kind: "conversation",
        role: "user",
        text: "Run the focused suite",
        createdAt: 100,
      },
    ],
    extensionStates: { "provider-codex/goal": {
      objective: "Ship the snapshot",
      status,
      tokensUsed: 12,
      tokenBudget: 100,
      timeUsedSeconds: 3,
    } },
    pendingTodos: {
      items: [
        { id: "one", text: "Add tests", status: "in_progress" as const },
      ],
    },
    activeBackgroundCommands: [
      {
        id: "watch",
        description: "Watch tests",
        summary: null,
        error: null,
        taskType: "monitor",
        taskStatus: "running" as const,
        startedAt: 100,
        completedAt: null,
        model: "gpt-5.6-terra",
        workflowName: null,
      },
    ],
    activeWorkflows: [
      {
        id: "checks",
        description: "Run checks",
        summary: null,
        error: null,
        taskType: "workflow",
        taskStatus: "running" as const,
        startedAt: 200,
        completedAt: null,
        model: null,
        workflowName: "CI checks",
        presentation: { title: "Verify build", detail: "Integration tests" },
      },
    ],
  };
}

function registration(status: Parameters<typeof timelineFixture>[0] = "active") {
  const eventHandlers = new Map<string, (event: { thread: { id: string } }) => void>();
  const timeline = vi.fn(async (_input: { threadId: string }) =>
    timelineFixture(status),
  );
  const lifecycle = createServerLifecycle();
  const work = createWorkContextRegistration({
    bb: {
      events: {
        on: vi.fn((event, handler) => {
          eventHandlers.set(event, handler);
        }),
      },
      realtime: { publish: vi.fn() },
      storage: { kv: { get: vi.fn(), set: vi.fn() } },
      sdk: {
        threads: {
          timeline,
          get: vi.fn(async () => ({
            status: "active",
            runtime: { displayStatus: "active" },
          })),
          output: vi.fn(async () => ({ output: "Focused suite is green" })),
        },
        system: { providerStates: vi.fn(), usageLimits: vi.fn() },
      },
    } as never,
    lifecycle,
    tasks: {} as never,
  });
  return { eventHandlers, lifecycle, timeline, work };
}

describe("registered Work timeline selectors", () => {
  it.each(["active", "paused", "blocked", "usageLimited", "budgetLimited", "complete"] as const)("preserves the public Goal state %s", async (status) => {
    const { work } = registration(status);
    await expect(work.getWorkGoal({ threadId: "thr_one" })).resolves.toEqual({
      objective: "Ship the snapshot", status, tokensUsed: 12, tokenBudget: 100, timeUsedSeconds: 3,
    });
  });

  it("shares full reads while keeping the five-second background read narrow", async () => {
    const { timeline, work } = registration();

    const [goal, plan, background, activity] = await Promise.all([
      work.getWorkGoal({ threadId: "thr_child" }),
      work.getWorkPlan({ threadId: "thr_child" }),
      work.getWorkBackgroundJobs({ threadId: "thr_child" }),
      work.getLatestActivity({ threadId: "thr_child" }),
    ]);

    expect(timeline).toHaveBeenCalledTimes(2);
    expect(timeline).toHaveBeenCalledWith({ threadId: "thr_child" });
    expect(timeline).toHaveBeenCalledWith({
      threadId: "thr_child",
      segmentLimit: 1,
      deferContent: true,
      includeNestedRows: false,
    });
    expect(goal).toMatchObject({ objective: "Ship the snapshot" });
    expect(plan).toEqual({
      items: [{ id: "one", text: "Add tests", status: "in_progress" }],
    });
    expect(background.items).toEqual([
      {
        id: "watch", kind: "command", title: "Watch tests", detail: null,
        taskType: "monitor", status: "running", startedAt: 100, completedAt: null,
        model: "gpt-5.6-terra",
      },
      {
        id: "checks", kind: "workflow", title: "Verify build", detail: "Integration tests",
        taskType: "workflow", status: "running", startedAt: 200, completedAt: null,
        model: null,
      },
    ]);
    expect(activity).toMatchObject({
      latest: { text: "Focused suite is green", kind: "assistant" },
      lastUser: { text: "Run the focused suite", kind: "user" },
    });

    await work.getWorkGoal({ threadId: "thr_root" });
    expect(timeline).toHaveBeenCalledTimes(3);
    expect(timeline).toHaveBeenLastCalledWith({ threadId: "thr_root" });
  });

  it("invalidates only the announced thread and disposes with the server lifecycle", async () => {
    const { eventHandlers, lifecycle, timeline, work } = registration();
    await Promise.all([
      work.getWorkGoal({ threadId: "thr_one" }),
      work.getWorkBackgroundJobs({ threadId: "thr_one" }),
      work.getWorkGoal({ threadId: "thr_two" }),
      work.getWorkBackgroundJobs({ threadId: "thr_two" }),
    ]);
    expect(timeline).toHaveBeenCalledTimes(4);

    eventHandlers.get("thread.idle")!({ thread: { id: "thr_one" } });
    await Promise.all([
      work.getWorkPlan({ threadId: "thr_one" }),
      work.getWorkPlan({ threadId: "thr_two" }),
      work.getWorkBackgroundJobs({ threadId: "thr_one" }),
      work.getWorkBackgroundJobs({ threadId: "thr_two" }),
    ]);
    expect(timeline).toHaveBeenCalledTimes(6);
    expect(
      timeline.mock.calls.filter(([input]) => input.threadId === "thr_one"),
    ).toHaveLength(4);
    expect(
      timeline.mock.calls.filter(([input]) => input.threadId === "thr_two"),
    ).toHaveLength(2);

    lifecycle.dispose();
    await expect(
      work.getWorkBackgroundJobs({ threadId: "thr_one" }),
    ).rejects.toThrow("Work timeline snapshot service is disposed.");

    eventHandlers.get("thread.idle")!({ thread: { id: "thr_one" } });
    expect(timeline).toHaveBeenCalledTimes(6);
  });
});
