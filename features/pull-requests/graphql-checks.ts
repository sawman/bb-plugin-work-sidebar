import type { GitHubSignal } from "./server-types.js";

const MAX_CHECK_CONTEXTS_PER_PR = 50;
const MAX_CHECK_CONTEXTS_PER_BATCH = 480;

export function graphQlCheckContextSelection(batchSize: number) {
  const limit = Math.min(MAX_CHECK_CONTEXTS_PER_PR, Math.floor(MAX_CHECK_CONTEXTS_PER_BATCH / batchSize));
  // A single context cannot establish supersession.
  if (limit < 2) return { commitFields: "statusCheckRollup { state }", fragment: "", extraBuffer: 0, limit: 0 };
  return {
    limit,
    commitFields: "oid statusCheckRollup { state ...WorkflowCheckContexts }",
    fragment: `fragment WorkflowCheckContexts on StatusCheckRollup {
      contexts(first: ${limit}) {
        totalCount pageInfo { hasNextPage }
        nodes {
          __typename
          ... on CheckRun { status conclusion checkSuite { workflowRun { runNumber event workflow { databaseId } } } }
          ... on StatusContext { state }
        }
      }
    }`,
    // Keep the existing response allowance for PR/review data plus room for
    // the bounded context payload. Contexts select no names, URLs or bodies.
    extraBuffer: batchSize * (128 + limit * 512),
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function checkWorkflowRun(context: Record<string, unknown>) {
  if (context.__typename !== "CheckRun") return null;
  const workflowRun = record(record(context.checkSuite)?.workflowRun);
  const workflowId = record(workflowRun?.workflow)?.databaseId;
  const event = workflowRun?.event;
  const runNumber = workflowRun?.runNumber;
  if (!positiveInteger(workflowId) || !positiveInteger(runNumber) || typeof event !== "string" || !event.trim()) return null;
  return { key: `${workflowId}:${event}`, runNumber };
}

function contextState(context: Record<string, unknown>): "failed" | "pending" | "passing" | "unknown" {
  if (context.__typename === "StatusContext") {
    switch (context.state) {
      case "FAILURE": case "ERROR": return "failed";
      case "EXPECTED": case "PENDING": return "pending";
      case "SUCCESS": return "passing";
      default: return "unknown";
    }
  }
  if (context.__typename !== "CheckRun") return "unknown";
  switch (context.status) {
    case "QUEUED": case "REQUESTED": case "WAITING": case "PENDING": case "IN_PROGRESS": return "pending";
    case "COMPLETED": break;
    default: return "unknown";
  }
  switch (context.conclusion) {
    case "FAILURE": case "ERROR": case "CANCELLED": case "TIMED_OUT":
    case "ACTION_REQUIRED": case "STARTUP_FAILURE": case "STALE": return "failed";
    case "SUCCESS": case "NEUTRAL": case "SKIPPED": return "passing";
    default: return "unknown";
  }
}

/** Apply BB's workflow/run supersession only when it explains a failed rollup. */
export function graphQlChecks(commit: Record<string, unknown> | null, headSha: string | null, contextLimit: number): GitHubSignal["checks"] {
  const rollup = record(commit?.statusCheckRollup);
  const raw = rollup?.state;
  if (raw === "SUCCESS") return "passing";
  if (raw !== "FAILURE" && raw !== "ERROR") return raw ? "pending" : "none";
  if (!contextLimit || !headSha || commit?.oid !== headSha) return "failed";

  const contexts = record(rollup?.contexts);
  if (!Array.isArray(contexts?.nodes) || contexts.nodes.length !== contexts.totalCount
    || contexts.nodes.length > contextLimit || record(contexts.pageInfo)?.hasNextPage !== false) return "failed";

  const runs = [];
  const latest = new Map<string, number>();
  for (const node of contexts.nodes) {
    const check = record(node);
    if (!check) return "failed";
    const workflow = checkWorkflowRun(check);
    runs.push({ state: contextState(check), workflow });
    if (workflow) latest.set(workflow.key, Math.max(latest.get(workflow.key) ?? 0, workflow.runNumber));
  }
  let supersededFailure = false;
  const surviving = new Set<ReturnType<typeof contextState>>();
  for (const { state, workflow } of runs) {
    if (workflow && workflow.runNumber !== latest.get(workflow.key)) {
      if (state === "failed") supersededFailure = true;
    } else {
      surviving.add(state);
    }
  }
  if (!supersededFailure || surviving.has("failed")) return "failed";
  if (surviving.has("pending")) return "pending";
  if (surviving.has("unknown")) return "unknown";
  return "passing";
}
