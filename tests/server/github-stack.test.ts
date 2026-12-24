import { withNativeStatusRpc } from "../fixtures/native-status-rpc";
import { factFromThreadPullRequest } from "../../features/pull-requests/facts";
import { describe, expect, it, vi } from "vitest";
import {
  fetchGitHubStack,
  GITHUB_SIGNAL_CACHE_MS,
  readGitHubReviewCommentCounts,
  readGitHubPullRequestFilePatch,
  readGitHubSignals,
  readGitHubPullRequestDiff,
  resolveReviewState,
} from "../../features/pull-requests/server-stack.js";
import { createThreadStackService } from "../../features/pull-requests/server-thread-stack.js";
import { fetchGitHubStack as serverEntrypointFetchGitHubStack } from "../../server.js";
import { createServerLifecycle } from "../../server-lifecycle.js";
import { reviewLifecycleCorpus } from "../../features/pull-requests/tests/review-lifecycle-fixtures.js";

describe("GitHub Stack enrichment ownership", () => {
  it.each(["failed", "pending"] as const)("publishes passing enrichment without stale %s counters overriding it during hydration", async (oldState) => {
    const bb = { sdk: {
      threads: { get: async () => ({ environmentId: "env_current" }) },
      nativeStatus: { read: async () => ({ outcome: "available", pullRequest: {
        number: 1402, title: "Checks transition", url: "https://github.com/acme/repo/pull/1402", state: "open",
        headRefName: "feature/current", baseRefName: "main",
        checks: { failedCount: oldState === "failed" ? 1 : 0, passedCount: 0, pendingCount: oldState === "pending" ? 1 : 0,
          state: oldState === "failed" ? "failing" : "pending", totalCount: 1 },
        review: { reviewRequestCount: 0, state: "none" }, attention: oldState === "failed" ? "checks_failed" : "checks_pending",
        mergeability: { mergeStateStatus: "CLEAN", mergeable: "MERGEABLE", state: "mergeable" },
      } }) },
    } };
    const read = vi.fn(async (args: readonly string[]) => {
      if (args[3]?.includes("stacks")) return "[]";
      if (args[1] === "graphql") return JSON.stringify({ data: { repository: { p0: {
        headRefName: "feature/current", baseRefName: "main", reviewDecision: "APPROVED",
        reviewRequests: { totalCount: 0, nodes: [] }, reviews: { totalCount: 0, nodes: [] },
        commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
      } } } });
      throw new Error(`Unexpected request: ${args.join(" ")}`);
    });
    const lifecycle = createServerLifecycle();
    const service = createThreadStackService(withNativeStatusRpc(bb) as never, lifecycle, read);
    try {
      const result = await service.sidebarThreadPullRequests({ threadIds: ["thr_current"] });
      const entry = result.pullRequests.thr_current!;
      expect(result.available).toBe(true);
      expect(entry.signal).toMatchObject({ checks: "passing", review: "approved" });
      expect(entry.checks.failedCount).toBe(0);
      expect(entry.checks.pendingCount).toBe(0);
      // Aggregate-only GraphQL cannot manufacture how many checks passed.
      expect(entry.checks.totalCount).toBe(0);
      expect(entry.checks.passedCount).toBe(0);
      expect(factFromThreadPullRequest(entry).signal).toMatchObject({ checks: "passing", review: "approved" });
    } finally { lifecycle.dispose(); }
  });

  it("splits complete review-thread comment totals by resolution", async () => {
    const run = vi.fn(async (_args: readonly string[]) => JSON.stringify({
      data: {
        repository: {
          p0: {
            reviewThreads: {
              totalCount: 3,
              nodes: [
                { isResolved: false, comments: { totalCount: 2 } },
                { isResolved: true, comments: { totalCount: 4 } },
                { isResolved: false, comments: { totalCount: 1 } },
              ],
            },
          },
          p1: {
            reviewThreads: {
              totalCount: 101,
              nodes: [{ isResolved: true, comments: { totalCount: 1 } }],
            },
          },
        },
      },
    }));

    const counts = await readGitHubReviewCommentCounts(
      "acme",
      "repo",
      [12, 13],
      run,
    );

    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0]?.[0].join(" ")).toContain(
      "reviewThreads(first: 100)",
    );
    expect(counts.get(12)).toEqual({ unresolved: 3, resolved: 4 });
    expect(counts.has(13)).toBe(false);
  });

  it.each(reviewLifecycleCorpus)("classifies the recorded GitHub corpus: $name", ({ decision, requested, reviewerStates, expected }) => {
    expect(resolveReviewState({
      reviewDecision: decision,
      requestedReviewers: requested,
      reviewerStates: new Map(reviewerStates),
    })).toBe(expected);
  });

  it("evicts the oldest signal deterministically at the bounded cache limit", () => {
    const lifecycle = createServerLifecycle();
    const signal = { checks: "passing" as const, review: "approved" as const };

    for (let index = 0; index < 300; index += 1)
      lifecycle.cacheGitHubPullRequestSignal(`repo#${index}`, signal, Infinity);
    lifecycle.cacheGitHubPullRequestSignal("repo#300", signal, Infinity);

    expect(lifecycle.githubPullRequestSignalCache).toHaveLength(300);
    expect(lifecycle.githubPullRequestSignalCache.has("repo#0")).toBe(false);
    expect(lifecycle.githubPullRequestSignalCache.has("repo#1")).toBe(true);
    expect(lifecycle.githubPullRequestSignalCache.has("repo#300")).toBe(true);
  });

  it("refreshes a cached pending review before the next active Changes poll", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-22T00:00:00Z"));
    const lifecycle = createServerLifecycle();
    let decision = "REVIEW_REQUIRED";
    const run = vi.fn(async () =>
      JSON.stringify({
        data: {
          repository: {
            p0: {
              reviewDecision: decision,
              reviewRequests: { totalCount: 0, nodes: [] },
              reviews: { totalCount: 0, nodes: [] },
              commits: { nodes: [] },
            },
          },
        },
      }),
    );

    await expect(readGitHubSignals("acme", "repo", [42], lifecycle, run)).resolves.toMatchObject(
      new Map([[42, { review: "review_required" }]]),
    );
    decision = "APPROVED";
    await expect(readGitHubSignals("acme", "repo", [42], lifecycle, run)).resolves.toMatchObject(
      new Map([[42, { review: "review_required" }]]),
    );
    expect(run).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(GITHUB_SIGNAL_CACHE_MS);

    await expect(readGitHubSignals("acme", "repo", [42], lifecycle, run)).resolves.toMatchObject(
      new Map([[42, { review: "approved" }]]),
    );
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("keeps the entrypoint export pointed at the PR-owned Stack service", () => {
    expect(serverEntrypointFetchGitHubStack).toBe(fetchGitHubStack);
  });

  it("requires the caller lifecycle and enriches each layer through that generation", async () => {
    const lifecycle = createServerLifecycle();
    const run = async (args: readonly string[]) => {
      if (args[1] === "graphql") {
        return JSON.stringify({
          data: {
            repository: {
              p0: {
                reviewDecision: "APPROVED",
                reviewRequests: { totalCount: 0 },
                reviews: {
                  nodes: [{
                    author: { login: "reviewer-b" },
                    state: "APPROVED",
                    submittedAt: "2026-09-03T08:00:22Z",
                  }, {
                    // A later comment is not a new review
                    // decision and must not erase the earlier approval.
                    author: { login: "reviewer-b" },
                    state: "COMMENTED",
                    submittedAt: "2026-09-03T09:00:22Z",
                  }],
                },
                commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
              },
            },
          },
        });
      }
      return JSON.stringify([{
        number: 7,
        base: { ref: "main" },
        pull_requests: [{
          number: 7, state: "open", draft: false, title: "Lifecycle", html_url: "https://github.com/acme/work/pull/7",
          head: { ref: "feature/lifecycle" }, base: { ref: "main" },
        }],
      }]);
    };

    const stack = await fetchGitHubStack("acme", "work", 7, async (args, _maxBuffer) => run(args), lifecycle);
    expect(stack?.pullRequests).toEqual([expect.objectContaining({
      number: 7,
      checks: "passing",
      review: "approved",
      approvers: ["reviewer-b"],
    })]);
    expect(lifecycle.githubReadCache.size).toBe(0);
  });

  it("uses the re-requested-review corpus in the authored PR signal read", async () => {
    const lifecycle = createServerLifecycle();
    const run = vi.fn(async (_args: readonly string[], _maxBuffer: number) =>
      JSON.stringify({
        data: {
          repository: {
            p0: {
              headRefName: "feature/authored-row",
              baseRefName: "main",
              reviewDecision: "CHANGES_REQUESTED",
              reviewRequests: {
                totalCount: 2,
                nodes: [
                  { requestedReviewer: { login: "reviewer-a" } },
                  { requestedReviewer: { slug: "platform-team" } },
                ],
              },
              reviews: {
                nodes: [
                  {
                    author: { login: "reviewer-a" },
                    state: "CHANGES_REQUESTED",
                    submittedAt: "2026-09-03T15:21:11Z",
                  },
                  {
                    // Later comment-only reviews must not erase reviewer-a's
                    // change request.
                    author: { login: "commenter" },
                    state: "COMMENTED",
                    submittedAt: "2026-09-03T16:49:15Z",
                  },
                ],
              },
              commits: {
                nodes: [
                  { commit: { statusCheckRollup: { state: "SUCCESS" } } },
                ],
              },
            },
          },
        },
      }),
    );

    const signals = await readGitHubSignals(
      "acme",
      "repo",
      [91],
      lifecycle,
      run,
    );

    const { observations, ...signal } = signals.get(91)!;
    expect(observations?.review).toMatchObject({ source: "github", validatedAt: null, epoch: lifecycle.observationEpoch });
    expect(signal).toEqual({
      head: "feature/authored-row",
      base: "main",
      checks: "passing",
      review: "review_required",
      changeRequesters: ["reviewer-a"],
      approvers: [],
      reviewRequestCount: 2,
      requestedReviewers: ["reviewer-a", "platform-team"],
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[0].join(" ")).toContain(
      "headRefName baseRefName",
    );
    expect(run.mock.calls[0]?.[0].join(" ")).toContain(
      "requestedReviewer",
    );
    expect(run.mock.calls[0]?.[0].join(" ")).toContain(
      "reviewRequests(first: 100)",
    );
    expect(run.mock.calls[0]?.[0].join(" ")).toContain(
      "reviews(last: 100)",
    );
    expect(run.mock.calls[0]?.[0].join(" ")).toContain("totalCount");
  });

  it("uses paginated REST rather than truncating a review-heavy PR corpus", async () => {
    const lifecycle = createServerLifecycle();
    const run = vi.fn(async (args: readonly string[]) => {
      if (args[1] === "graphql") {
        return JSON.stringify({
          data: {
            repository: {
              p0: {
                reviews: { totalCount: 101, nodes: [{ author: { login: "reviewer-a" }, state: "CHANGES_REQUESTED" }] },
              },
            },
          },
        });
      }
      if (args.some((value) => value.endsWith("/reviews?per_page=100"))) {
        return JSON.stringify([[
          { user: { login: "reviewer-a" }, state: "CHANGES_REQUESTED" },
          { user: { login: "commenter" }, state: "COMMENTED" },
        ]]);
      }
      return JSON.stringify({
        head: { ref: "feature/review-heavy", sha: null },
        base: { ref: "main" },
        requested_reviewers: [{ login: "reviewer-a" }],
        requested_teams: [],
      });
    });

    const signals = await readGitHubSignals("acme", "repo", [93], lifecycle, run);
    const { observations, ...signal } = signals.get(93)!;
    expect([...signals.keys()]).toEqual([93]);
    expect(observations?.review).toMatchObject({ source: "github", validatedAt: null, epoch: lifecycle.observationEpoch });
    expect(signal).toEqual({
        head: "feature/review-heavy",
        base: "main",
        checks: "unknown",
        review: "review_required",
        changeRequesters: ["reviewer-a"],
        approvers: [],
        reviewRequestCount: 1,
        requestedReviewers: ["reviewer-a"],
      });
    expect(
      run.mock.calls.some(([args]) =>
        (args as readonly string[]).some((value) => value.endsWith("/reviews?per_page=100")),
      ),
    ).toBe(true);
  });

  it("retains branch metadata when authored PR signals fall back to REST", async () => {
    const lifecycle = createServerLifecycle();
    const run = vi.fn(async (args: readonly string[]) => {
      if (args[1] === "graphql") throw new Error("GraphQL unavailable");
      if (args.some((value) => value.endsWith("/reviews?per_page=100"))) {
        return JSON.stringify([{
          user: { login: "reviewer-one" },
          state: "CHANGES_REQUESTED",
        }]);
      }
      return JSON.stringify({
        head: { ref: "feature/rest-fallback", sha: null },
        base: { ref: "main" },
        requested_reviewers: [{ login: "reviewer-one" }],
        requested_teams: [{ slug: "platform-team" }],
      });
    });

    const signals = await readGitHubSignals(
      "acme",
      "repo",
      [92],
      lifecycle,
      run,
    );

    const { observations, ...signal } = signals.get(92)!;
    expect(observations?.review).toMatchObject({ source: "github", validatedAt: null, epoch: lifecycle.observationEpoch });
    expect(signal).toEqual({
      head: "feature/rest-fallback",
      base: "main",
      checks: "unknown",
      review: "review_required",
      changeRequesters: ["reviewer-one"],
      approvers: [],
      reviewRequestCount: 2,
      requestedReviewers: ["reviewer-one", "platform-team"],
    });
    expect(run).toHaveBeenCalledTimes(3);
    expect(
      run.mock.calls.find(([args]) =>
        (args as readonly string[]).some((value) => value.endsWith("/reviews?per_page=100")),
      )?.[0],
    ).toEqual(expect.arrayContaining(["--paginate", "--slurp"]));
  });

  it("uses one REST recovery snapshot for incomplete stack PR metadata and signals", async () => {
    const lifecycle = createServerLifecycle();
    const run = vi.fn(async (args: readonly string[]) => {
      if (args.some((value) => value.endsWith("/stacks"))) {
        return JSON.stringify([{ number: 12, base: { ref: "main" }, pull_requests: [{
          number: 12, state: "open", draft: false, title: "", html_url: "",
        }] }]);
      }
      if (args.some((value) => value.endsWith("/reviews?per_page=100")))
        return JSON.stringify([{ user: { login: "reviewer" }, state: "APPROVED" }]);
      if (args.some((value) => value.includes("/check-runs?per_page=100")))
        return JSON.stringify({ total_count: 1, check_runs: [{ status: "completed", conclusion: "success", head_sha: "abc" }] });
      if (args.some((value) => value.includes("/status?per_page=100")))
        return JSON.stringify({ total_count: 0, sha: "abc", statuses: [] });
      if (args[1] === "graphql")
        return JSON.stringify({ data: { repository: { p0: {
          reviewThreads: {
            totalCount: 2,
            nodes: [
              { isResolved: false, comments: { totalCount: 1 } },
              { isResolved: true, comments: { totalCount: 3 } },
            ],
          },
        } } } });
      return JSON.stringify({
        title: "Recovered title",
        html_url: "https://github.com/acme/repo/pull/12",
        state: "open",
        draft: false,
        head: { ref: "feature/recovered", sha: "abc" },
        base: { ref: "main" },
        requested_reviewers: [{ login: "reviewer" }],
        requested_teams: [],
        review_comments: 4,
      });
    });

    const stack = await fetchGitHubStack("acme", "repo", 12, run, lifecycle);

    expect(stack?.pullRequests).toEqual([expect.objectContaining({
      number: 12,
      title: "Recovered title",
      url: "https://github.com/acme/repo/pull/12",
      head: "feature/recovered",
      base: "main",
      checks: "passing",
      review: "approved",
      requestedReviewers: ["reviewer"],
      reviewCommentCounts: { unresolved: 1, resolved: 3 },
    })]);
    const graphqlCalls = run.mock.calls.filter(
      ([args]) => (args as readonly string[])[1] === "graphql",
    );
    expect(graphqlCalls).toHaveLength(2);
    expect(graphqlCalls.some(([args]) => args.join(" ").includes("statusCheckRollup"))).toBe(true);
    expect(graphqlCalls.some(([args]) => args.join(" ").includes("reviewThreads(first: 100)"))).toBe(true);
    expect(run.mock.calls.filter(([args]) => args.some((arg) => arg.includes("/check-runs?per_page=100")))).toHaveLength(1);
    expect(run.mock.calls.filter(([args]) => args.some((arg) => arg.endsWith("/reviews?per_page=100")))).toHaveLength(1);
  });

  it("recovers a missing stack-layer diff from the pull request files endpoint", async () => {
    const run = vi.fn(async () =>
      JSON.stringify([
        {
          filename: "infra/load_balancer.py",
          previous_filename: null,
          status: "modified",
          additions: 18,
          deletions: 3,
        },
        {
          filename: "infra/old_policy.py",
          previous_filename: "infra/policy.py",
          status: "renamed",
          additions: 2,
          deletions: 1,
        },
      ]),
    );

    await expect(
      readGitHubPullRequestDiff("example-org", "example-repo", 1184, run),
    ).resolves.toEqual({
      additions: 20,
      deletions: 4,
      files: [
        {
          path: "infra/load_balancer.py",
          previousPath: null,
          status: "modified",
          additions: 18,
          deletions: 3,
        },
        {
          path: "infra/old_policy.py",
          previousPath: "infra/policy.py",
          status: "renamed",
          additions: 2,
          deletions: 1,
        },
      ],
      truncated: false,
    });
    expect(run).toHaveBeenCalledWith(
      [
        "api",
        "--method",
        "GET",
        "repos/example-org/example-repo/pulls/1184/files?per_page=100",
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "X-GitHub-Api-Version: 2026-03-10",
      ],
      4_000_000,
    );
  });

  it("loads only the selected pull request file patch on demand", async () => {
    const run = vi.fn(async () =>
      JSON.stringify([
        {
          filename: "src/selected.ts",
          status: "modified",
          patch: "@@ -1 +1 @@\n-old\n+new",
        },
        {
          filename: "src/other.ts",
          status: "modified",
          patch: "@@ -1 +1 @@\n-before\n+after",
        },
      ]),
    );

    await expect(
      readGitHubPullRequestFilePatch(
        "acme",
        "repo",
        42,
        "src/selected.ts",
        run,
      ),
    ).resolves.toEqual({
      kind: "patch",
      path: "src/selected.ts",
      patch: "@@ -1 +1 @@\n-old\n+new",
      message: null,
    });
    await expect(
      readGitHubPullRequestFilePatch(
        "acme",
        "repo",
        42,
        "src/missing.ts",
        run,
      ),
    ).resolves.toMatchObject({
      kind: "absent",
      path: "src/missing.ts",
    });
    expect(run).toHaveBeenCalledWith(
      [
        "api",
        "--method",
        "GET",
        "repos/acme/repo/pulls/42/files?per_page=100",
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "X-GitHub-Api-Version: 2026-03-10",
      ],
      4_000_000,
    );
  });

  it("projects standalone pull request files without a gh-stack payload", async () => {
    const bb = {
      sdk: {
        threads: {
          get: vi.fn(async () => ({ environmentId: "env_pulumi" })),
        },
        nativeStatus: {
          read: vi.fn(async () => ({
            outcome: "available",
            pullRequest: {
              number: 1279,
              title: "Upgrade Pulumi",
              url: "https://github.com/example-org/example-repo/pull/1279",
              state: "open",
              headRefName: "deps/upgrade-pulumi",
              baseRefName: "main",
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
            },
          })),
        },
        plugins: {
          callRpc: vi.fn(async () => ({
            stack: null,
            pending: null,
            error: null,
            fetchedAt: Date.now(),
          })),
        },
      },
    };
    const read = vi.fn(async (args: readonly string[]) =>
      args.some((value) => value.endsWith("/stacks"))
        ? "[]"
        : args[1] === "graphql"
          ? JSON.stringify({ data: { repository: { p0: {
            headRefName: "deps/upgrade-pulumi",
            baseRefName: "main",
            reviewDecision: "REVIEW_REQUIRED",
            reviewRequests: { totalCount: 0, nodes: [] },
            reviews: { nodes: [] },
            commits: { nodes: [{ commit: { statusCheckRollup: { state: "FAILURE" } } }] },
          } } } })
        : JSON.stringify([
            {
              filename: ".github/workflows/ci_pulumi_preview.yml",
              status: "modified",
              additions: 4,
              deletions: 2,
            },
          ]),
    );
    const service = createThreadStackService(
      withNativeStatusRpc(bb) as never,
      createServerLifecycle(),
      read,
    );

    const result = await service.projection("thr_pulumi");

    expect(result.currentPullRequest).toMatchObject({
      checks: { state: "failing" },
      review: { state: "review_required" },
      signal: { checks: "failed", review: "review_required" },
    });
    expect(result.githubStack?.stack?.branches).toHaveLength(1);
    expect(result.githubStack?.stack?.branches[0]).toMatchObject({
      name: "deps/upgrade-pulumi",
      isCurrent: true,
      pr: { number: 1279 },
      diff: {
        additions: 4,
        deletions: 2,
        files: [
          {
            path: ".github/workflows/ci_pulumi_preview.yml",
            status: "modified",
          },
        ],
      },
    });
  });

  it.each([
    ["changes_requested", "SUCCESS", "review_requested"],
    ["queued", "SUCCESS", "queued"],
    ["queued", "CHANGES", "changes_requested"],
    ["queued", "PENDING", "queued"],
    ["queued", "FAILURE", "checks_failed"],
    ["conflicts", "FAILURE", "conflicts"],
  ] as const)("overlays %s with %s checks as %s", async (attention, checkState, expectedAttention) => {
    const bb = {
      sdk: {
        threads: { get: vi.fn(async () => ({ environmentId: "env_current" })) },
        nativeStatus: {
          read: vi.fn(async () => ({
            outcome: "available",
            pullRequest: {
              number: 1402,
              title: "Fresh review state",
              url: "https://github.com/acme/repo/pull/1402",
              state: "open",
              headRefName: "feature/current",
              baseRefName: "main",
              checks: { failedCount: 0, passedCount: 1, pendingCount: 0, state: "passing", totalCount: 1 },
              review: { reviewRequestCount: 0, state: "changes_requested" },
              attention,
              mergeability: { mergeStateStatus: "CLEAN", mergeable: "MERGEABLE", state: "mergeable" },
            },
          })),
        },
      },
    };
    const read = vi.fn(async (args: readonly string[]) => {
      if (args.some((value) => value.endsWith("/stacks"))) {
        return JSON.stringify([{ number: 1402, base: { ref: "main" }, pull_requests: [{
          number: 1402, state: "open", draft: false, title: "Fresh review state",
          html_url: "https://github.com/acme/repo/pull/1402",
          head: { ref: "feature/current" }, base: { ref: "main" },
        }] }]);
      }
      if (args[1] === "graphql") {
        return JSON.stringify({ data: { repository: { p0: {
          headRefName: "feature/current", baseRefName: "main",
          reviewDecision: attention === "queued" && checkState !== "CHANGES" ? "APPROVED" : "CHANGES_REQUESTED",
          reviewRequests: { totalCount: attention === "queued" ? 0 : 1, nodes: attention === "queued" ? [] : [{ requestedReviewer: { login: "octocat" } }] },
          reviews: { nodes: [{ author: { login: "octocat" }, state: attention === "queued" && checkState !== "CHANGES" ? "APPROVED" : "CHANGES_REQUESTED", submittedAt: "2026-09-04T00:00:00Z" }] },
          commits: { nodes: [{ commit: { statusCheckRollup: { state: checkState === "CHANGES" ? "SUCCESS" : checkState } } }] },
        } } } });
      }
      throw new Error(`Unexpected GitHub request: ${args.join(" ")}`);
    });
    const service = createThreadStackService(withNativeStatusRpc(bb) as never, createServerLifecycle(), read);

    const result = await service.sidebarThreadPullRequests({ threadIds: ["thr_current"] });

    expect(result.pullRequests.thr_current).toMatchObject({
      review: { reviewRequestCount: attention === "queued" ? 0 : 1, state: attention === "queued" ? checkState === "CHANGES" ? "changes_requested" : "approved" : "review_required" },
      attention: expectedAttention,
      signal: {
        checks: checkState === "FAILURE" ? "failed" : checkState === "PENDING" ? "pending" : "passing",
        review: attention === "queued" ? checkState === "CHANGES" ? "changes_requested" : "approved" : "review_required",
        ...(attention === "queued" && checkState !== "CHANGES" ? { approvers: ["octocat"] } : { changeRequesters: ["octocat"] }),
        ...(attention === "queued" ? {} : { requestedReviewers: ["octocat"] }),
      },
    });
  });

  it("normalizes an incomplete current PR through the same REST recovery path", async () => {
    const bb = {
      sdk: {
        threads: { get: vi.fn(async () => ({ environmentId: "env_recovery" })) },
        nativeStatus: {
          read: vi.fn(async () => ({
            outcome: "available",
            pullRequest: {
              number: 1280,
              title: "",
              url: "https://github.com/acme/repo/pull/1280",
              state: "open",
              headRefName: "",
              baseRefName: "",
              checks: { failedCount: 0, passedCount: 0, pendingCount: 0, state: "unknown", totalCount: 0 },
              review: { reviewRequestCount: 0, state: "none" },
              attention: "none",
              mergeability: { mergeStateStatus: "UNKNOWN", mergeable: "UNKNOWN", state: "unknown" },
            },
          })),
        },
        plugins: {
          callRpc: vi.fn(async () => ({
            stack: {
              trunk: "main",
              currentBranch: "feature/current",
              branches: [{
                name: "feature/current",
                isCurrent: true,
                isMerged: false,
                isQueued: false,
                needsRebase: false,
                hasStash: false,
                stashCount: null,
                pr: { number: 1280, url: "https://github.com/acme/repo/pull/1280", state: "open", title: null, isDraft: false, metadataStale: false },
                diff: null,
                aheadOfRemote: null,
                behindRemote: null,
              }],
              trunkBehind: null,
              prunableBranchCount: null,
            },
            pending: null,
            error: null,
            fetchedAt: Date.now(),
          })),
        },
      },
    };
    const read = vi.fn(async (args: readonly string[]) => {
      if (args.some((value) => value.endsWith("/stacks"))) {
        return JSON.stringify([{ number: 1280, base: { ref: "main" }, pull_requests: [{
          number: 1280, state: "open", draft: false, title: "", html_url: "",
        }] }]);
      }
      if (args.some((value) => value.endsWith("/reviews?per_page=100"))) return "[]";
      if (args.some((value) => value.includes("/check-runs?per_page=100")))
        return JSON.stringify({ total_count: 1, check_runs: [{ status: "completed", conclusion: "success", head_sha: "def" }] });
      if (args.some((value) => value.includes("/status?per_page=100")))
        return JSON.stringify({ total_count: 0, sha: "def", statuses: [] });
      if (args.some((value) => value.includes("/files?per_page=100"))) return "[]";
      return JSON.stringify({
        title: "Recovered current title",
        html_url: "https://github.com/acme/repo/pull/1280",
        state: "open",
        draft: false,
        head: { ref: "feature/current", sha: "def" },
        base: { ref: "main" },
        requested_reviewers: [],
        requested_teams: [],
        review_comments: 3,
      });
    });
    const service = createThreadStackService(withNativeStatusRpc(bb) as never, createServerLifecycle(), read);

    const result = await service.projection("thr_recovery");

    expect(result.currentPullRequest).toMatchObject({
      title: "Recovered current title",
      head: "feature/current",
      base: "main",
      checks: { passedCount: 1, state: "passing", totalCount: 1 },
      review: { reviewRequestCount: 0, state: "none" },
      signal: { checks: "passing", review: "none", reviewCommentCount: 3 },
    });
    expect(result.githubStack?.stack?.branches[0]?.pr).toMatchObject({
      title: "Recovered current title",
      url: "https://github.com/acme/repo/pull/1280",
      state: "open",
    });
  });
});
