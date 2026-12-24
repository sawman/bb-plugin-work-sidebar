import { describe, expect, it, vi } from "vitest";
import { createServerLifecycle } from "../../../server-lifecycle";
import { withNativeStatusRpc } from "../../../tests/fixtures/native-status-rpc";
import { currentPr } from "../../changes/tests/latency-fixtures";
import { fetchGitHubStack, readGitHubSignals } from "../server-stack";
import { createThreadStackService } from "../server-thread-stack";

const head = "2fca32103b817de55c7f530faf87a858ce11957e";
const workflow = 417038984;
const event = "pull_request_target";

function run(runNumber: number, conclusion: string | null, options: {
  workflowId?: number;
  eventType?: string;
  status?: string;
} = {}) {
  return {
    __typename: "CheckRun",
    status: options.status ?? "COMPLETED",
    conclusion,
    checkSuite: { workflowRun: {
      runNumber, event: options.eventType ?? event, workflow: { databaseId: options.workflowId ?? workflow },
    } },
  };
}

const cancelled = run(4839, "CANCELLED");
const successful = run(4842, "SUCCESS");
const checks3291 = [
  cancelled, successful,
  ...Array.from({ length: 32 }, () => ({ ...successful, checkSuite: null })),
  ...Array.from({ length: 12 }, () => ({ ...successful, checkSuite: null, conclusion: "SKIPPED" })),
];

function rollup(nodes: unknown[], state = "FAILURE") {
  return { state, contexts: { nodes, totalCount: nodes.length, pageInfo: { hasNextPage: false } } };
}

function pullRequest(statusCheckRollup: unknown, options: { oid?: string; number?: number } = {}) {
  return {
    title: "Recovered GraphQL title", url: `https://github.com/acme/repo/pull/${options.number ?? 3291}`,
    state: "OPEN", isDraft: false,
    headRefName: "feature/checks", headRefOid: head, baseRefName: "main", baseRefOid: "base",
    reviewDecision: "APPROVED",
    commits: { nodes: [{ commit: { oid: options.oid ?? head, statusCheckRollup } }] },
  };
}

function response(repository: Record<string, unknown>, errors?: unknown[]) {
  return JSON.stringify({ data: { repository }, errors });
}

describe("workflow supersession at the shared GitHub signal boundary", () => {
  it("corrects #3291's 46-context rollup and preserves #3288 in one batch", async () => {
    const lifecycle = createServerLifecycle();
    const checksDemand = { client: "window", fingerprint: '["acme/repo#3291","checks"]', occurrence: 1 };
    const read = vi.fn(async (args, _buffer, policy) => {
      const query = args.join(" ");
      const limit = Number(query.match(/contexts\(first: (\d+)\)/)?.[1] ?? 0);
      const contextData = limit >= 46 && query.includes("workflowRun");
      policy.onValidation(1_000, lifecycle.nextObservationSequence());
      return response({
        p0: pullRequest(contextData ? rollup(checks3291) : { state: "FAILURE" }),
        p1: pullRequest({ state: "SUCCESS" }, { number: 3288 }),
      });
    });
    try {
      const signals = await readGitHubSignals("acme", "repo", [3291, 3288], lifecycle, read, { 3291: { checks: checksDemand } });
      expect(signals.get(3291)).toMatchObject({
        checks: "passing", review: "approved",
        observations: { checks: { headSha: head, satisfies: [checksDemand], validatedAt: 1_000 } },
      });
      expect(signals.get(3291)?.checkDetails).toBeUndefined();
      expect(signals.get(3291)?.observations?.checkCounts).toBeUndefined();
      expect(signals.get(3288)?.checks).toBe("passing");
      expect(read).toHaveBeenCalledOnce();
    } finally { lifecycle.dispose(); }
  });

  it.each([
    ["newer pending", [cancelled, run(4842, null, { status: "IN_PROGRESS" })], "pending"],
    ["newer unknown", [cancelled, run(4842, "UNKNOWN")], "unknown"],
    ["unrelated legacy error", [cancelled, successful, { __typename: "StatusContext", state: "ERROR" }], "failed"],
    ["unrelated workflow failure", [cancelled, successful, run(4841, "FAILURE", { workflowId: workflow + 1 })], "failed"],
    ["distinct event", [cancelled, run(4842, "SUCCESS", { eventType: "pull_request" })], "failed"],
    ["distinct workflow", [cancelled, run(4842, "SUCCESS", { workflowId: workflow + 1 })], "failed"],
    ["multiple jobs in the surviving run", [cancelled, successful, run(4842, "FAILURE")], "failed"],
    ["same run number", [cancelled, run(4839, "SUCCESS")], "failed"],
    ["newest run cancelled", [successful, run(4843, "CANCELLED")], "failed"],
    ["missing identity", [cancelled, { ...successful, checkSuite: null }], "failed"],
    ["independent check without a workflow", [cancelled, successful, { ...cancelled, checkSuite: null }], "failed"],
    ["unexplained aggregate failure", [successful, run(4839, "SUCCESS")], "failed"],
  ] as const)("keeps the correct state for %s", async (_case, contexts, expected) => {
    const lifecycle = createServerLifecycle();
    const read = vi.fn(async () => response({ p0: pullRequest(rollup([...contexts])) }));
    try {
      const signals = await readGitHubSignals("acme", "repo", [3291], lifecycle, read);
      expect(signals.get(3291)?.checks).toBe(expected);
      expect(read).toHaveBeenCalledOnce();
    } finally { lifecycle.dispose(); }
  });

  it.each([
    ["no contexts", { state: "FAILURE" }],
    ["another page", { state: "FAILURE", contexts: { ...rollup(checks3291).contexts, pageInfo: { hasNextPage: true } } }],
    ["short response", { state: "FAILURE", contexts: { ...rollup(checks3291).contexts, totalCount: 47 } }],
    ["missing page info", { state: "FAILURE", contexts: { nodes: checks3291, totalCount: 46 } }],
    ["missing node", rollup([...checks3291, null])],
  ])("retains the raw failure with %s", async (_case, incomplete) => {
    const lifecycle = createServerLifecycle();
    const read = vi.fn(async () => response({ p0: pullRequest(incomplete) }));
    try {
      expect((await readGitHubSignals("acme", "repo", [3291], lifecycle, read)).get(3291)?.checks).toBe("failed");
      expect(read).toHaveBeenCalledOnce();
    } finally { lifecycle.dispose(); }
  });

  it("does not correct a partial GraphQL response or attach check evidence to a different commit", async () => {
    const lifecycle = createServerLifecycle();
    const pr = pullRequest(rollup(checks3291));
    const read = vi.fn(async () => response(
      { p0: pr, p1: pullRequest(rollup(checks3291), { oid: "other-head" }), p2: pr },
      [{ message: "could not resolve workflowRun", path: ["repository", "p0", "commits"] }],
    ));
    try {
      const signals = await readGitHubSignals("acme", "repo", [3291, 3306, 3310], lifecycle, read);
      expect(signals.get(3291)?.checks).toBe("failed");
      expect(signals.get(3306)?.checks).toBe("unknown");
      expect(signals.get(3306)?.observations?.checks).toBeUndefined();
      expect(signals.get(3310)?.checks).toBe("passing");
    } finally { lifecycle.dispose(); }
  });

  it.each([120, 300])("keeps a %i-PR batch inside its context budget without adding calls", async (size) => {
    const lifecycle = createServerLifecycle();
    const numbers = Array.from({ length: size }, (_, index) => index + 1);
    const read = vi.fn(async (args: readonly string[]) => {
      const query = args.join(" ");
      const limit = Number(query.match(/contexts\(first: (\d+)\)/)?.[1] ?? 0);
      expect(limit * size).toBeLessThanOrEqual(480);
      const repository = Object.fromEntries(numbers.map((number, index) => [`p${index}`,
        pullRequest(limit ? {
          state: "FAILURE", contexts: { nodes: checks3291.slice(0, limit), totalCount: 46, pageInfo: { hasNextPage: true } },
        } : { state: "FAILURE" }, { number }),
      ]));
      return response(repository);
    });
    try {
      const signals = await readGitHubSignals("acme", "repo", numbers, lifecycle, read);
      expect(signals.size).toBe(size);
      expect([...signals.values()].every((signal) => signal.checks === "failed")).toBe(true);
      expect(read).toHaveBeenCalledOnce();
    } finally { lifecycle.dispose(); }
  });
});

describe("sparse Stack metadata recovery", () => {
  it("leaves metadata from a different head out of a review-only signal", async () => {
    const lifecycle = createServerLifecycle();
    const read = vi.fn(async (args: readonly string[]) => {
      const query = args.join(" ");
      if (query.includes("statusCheckRollup")) return response({ p0: {
        ...pullRequest(null), title: null, commits: undefined,
      } });
      if (query.includes("reviewThreads")) return response({});
      return JSON.stringify({
        title: "From another head",
        head: { ref: "feature/checks", sha: "new-head" }, base: { ref: "main", sha: "base" },
      });
    });
    try {
      const result = await fetchGitHubStack("acme", "repo", 3291, read, lifecycle, {
        number: 3293, base: "main",
        pullRequests: [{ number: 3291, state: "open", draft: false, title: "", url: "", base: "", head: "feature/checks", reviewCommentCount: 0 }],
      });
      const member = result?.pullRequests[0];
      expect(member?.title).toBe("");
      expect(member?.review).toBe("approved");
      expect(member?.observations?.review?.headSha).toBe(head);
      expect(member?.observations?.title).toBeUndefined();
      expect(read).toHaveBeenCalledTimes(3);
    } finally { lifecycle.dispose(); }
  });

  it("projects current and stacked changes from one signal batch for sparse topology", async () => {
    const lifecycle = createServerLifecycle();
    const numbers = [3288, 3291, 3306];
    const current = currentPr(3306);
    const bb = withNativeStatusRpc({ sdk: {
      threads: { get: async () => ({ environmentId: "env" }) },
      nativeStatus: { read: async () => ({
        outcome: "available",
        pullRequest: { ...current, headRefName: current.head, baseRefName: current.base },
      }) },
    } });
    const read = vi.fn(async (args: readonly string[]) => {
      const query = args.join(" ");
      if (query.includes("/stacks")) return JSON.stringify([{ number: 3293, base: { ref: "main" },
        pull_requests: numbers.map((number) => ({ number, state: "open", head: { ref: `feature/${number}` } })),
      }]);
      if (query.includes("statusCheckRollup")) return response(Object.fromEntries(
        [...query.matchAll(/(p\d+): pullRequest\(number: (\d+)\)/g)].map(([, alias, prNumber]) => {
          const number = Number(prNumber);
          return [alias, { ...pullRequest(number === 3288 ? { state: "SUCCESS" } : rollup(checks3291), { number }),
            headRefName: `feature/${number}` }];
        }),
      ));
      if (query.includes("reviewThreads")) return response({});
      throw new Error("Unexpected REST recovery");
    });
    try {
      const service = createThreadStackService(bb as never, lifecycle, read);
      const result = await service.summary("thr");
      expect(result.currentPullRequest).toMatchObject({
        number: 3306, checks: { state: "passing" }, review: { state: "approved" },
      });
      expect(result.currentPullRequest?.observations?.checkCounts).toBeUndefined();
      expect(result.stack?.pullRequests.map(({ number, checks }) => [number, checks])).toEqual(
        numbers.map((number) => [number, "passing"]),
      );
      expect(read.mock.calls.map(([args]) => args.join(" ")).filter((call) => call.includes("statusCheckRollup"))).toHaveLength(1);
      expect(read).toHaveBeenCalledTimes(3);
    } finally { lifecycle.dispose(); }
  });

  it.each(["available", "unavailable", "backoff", "partial"] as const)("recovers using the observed authority with GraphQL %s", async (availability) => {
    const lifecycle = createServerLifecycle();
    if (availability === "backoff") lifecycle.githubGraphqlBackoffUntil = Date.now() + 60_000;
    const read = vi.fn(async (args: readonly string[]) => {
      const query = args.join(" ");
      if (query.includes("statusCheckRollup")) {
        if (availability === "unavailable") throw new Error("GraphQL unavailable");
        const pr = pullRequest(rollup(checks3291));
        if (availability === "partial") return response({ p0: { ...pr, title: null } });
        return response({ p0: pr });
      }
      if (query.includes("reviewThreads")) return response({});
      if (query.includes("/reviews")) return JSON.stringify([{ state: "CHANGES_REQUESTED", user: { login: "reviewer" } }]);
      if (query.includes("/check-runs")) return JSON.stringify({ total_count: 2, check_runs: [
        { name: "Deployment dependencies", status: "completed", conclusion: "cancelled", head_sha: head },
        { name: "Deployment dependencies", status: "completed", conclusion: "success", head_sha: head },
      ] });
      if (query.includes("/status?")) return JSON.stringify({ total_count: 0, sha: head, statuses: [] });
      return JSON.stringify({
        title: "Recovered REST title", html_url: "https://github.com/acme/repo/pull/3291", state: "open", draft: false,
        head: { ref: "feature/checks", sha: head }, base: { ref: "main", sha: "base" },
      });
    });
    try {
      const result = await fetchGitHubStack("acme", "repo", 3291, read, lifecycle, {
        number: 3293, base: "main",
        pullRequests: [{ number: 3291, state: "open", draft: false, title: "", url: "", base: "", head: "feature/checks", reviewCommentCount: 0 }],
      });
      const observed = result?.pullRequests[0];
      const graphql = availability === "available" || availability === "partial";
      expect(observed).toMatchObject({
        number: 3291, head: "feature/checks", base: "main",
        title: availability === "available" ? "Recovered GraphQL title" : "Recovered REST title",
        checks: graphql ? "passing" : "failed",
        review: graphql ? "approved" : "changes_requested",
      });
      expect(observed?.checkDetails?.failedCount).toBe(graphql ? undefined : 1);
      const calls = read.mock.calls.map(([args]) => args.join(" "));
      expect(calls.filter((call) => call.includes("statusCheckRollup"))).toHaveLength(availability === "backoff" ? 0 : 1);
      expect(calls.filter((call) => call.includes("/check-runs"))).toHaveLength(graphql ? 0 : 1);
      expect(calls.filter((call) => call.includes("repos/acme/repo/pulls/3291") && !call.includes("/reviews"))).toHaveLength(
        availability === "available" ? 0 : availability === "partial" ? 1 : 2,
      );
    } finally { lifecycle.dispose(); }
  });
});
