import { normalizeProjectPathForComparison } from "@t3tools/shared/path";

/**
 * The checkout a thread's work actually happens in. Worktree paths are derived
 * from the branch, so threads that share a path share a branch and a working
 * tree: they are one unit of parallel work. Threads with no worktree run in the
 * project's own checkout and group under the project itself.
 *
 * Keys are scoped by `projectKey` so two projects' main checkouts never merge,
 * and normalized so Windows case and separator differences do not split a
 * worktree in two.
 */
export function deriveThreadWorktreeGroup(input: {
  readonly projectKey: string;
  readonly projectLabel: string;
  readonly worktreePath: string | null | undefined;
}): { readonly key: string; readonly label: string } {
  const worktreePath = input.worktreePath?.trim();
  if (!worktreePath) {
    return { key: `${input.projectKey}::checkout`, label: input.projectLabel };
  }
  return {
    key: `${input.projectKey}::worktree:${normalizeProjectPathForComparison(worktreePath)}`,
    label: worktreeDisplayName(worktreePath),
  };
}

/** Final segment of a worktree directory, which git names after the branch. */
export function worktreeDisplayName(worktreePath: string): string {
  const trimmed = worktreePath.trim();
  if (!trimmed) {
    return worktreePath;
  }

  const normalized = trimmed.replace(/\\/g, "/").replace(/\/+$/, "");
  const parts = normalized.split("/");
  const lastPart = parts[parts.length - 1]?.trim() ?? "";
  return lastPart.length > 0 ? lastPart : trimmed;
}

export interface ThreadWorktreeCluster<TThread> {
  readonly key: string;
  readonly label: string;
  readonly threads: ReadonlyArray<TThread>;
}

/**
 * Regroups an already-ordered thread list so threads sharing a worktree sit
 * together, without resorting either level: clusters keep the order of their
 * first thread and threads keep their order inside a cluster. Whatever put a
 * thread on top (recency, a manual drag) therefore still puts its worktree on
 * top.
 */
export function clusterThreadsByWorktree<TThread>(
  threads: ReadonlyArray<TThread>,
  describe: (thread: TThread) => { readonly key: string; readonly label: string },
): ReadonlyArray<ThreadWorktreeCluster<TThread>> {
  const clusters: ThreadWorktreeCluster<TThread>[] = [];
  const byKey = new Map<string, TThread[]>();
  for (const thread of threads) {
    const { key, label } = describe(thread);
    const existing = byKey.get(key);
    if (existing) {
      existing.push(thread);
      continue;
    }
    const group: TThread[] = [thread];
    byKey.set(key, group);
    clusters.push({ key, label, threads: group });
  }
  return clusters;
}

interface WorktreeSiblingThread {
  readonly id: string;
  readonly environmentId: string;
  readonly worktreePath: string | null | undefined;
  readonly createdAt: string;
  readonly archivedAt?: string | null | undefined;
  readonly settledOverride?: "settled" | "active" | null | undefined;
}

/**
 * The threads that share the active thread's worktree, including it, oldest
 * first — empty when the thread runs in the project's own checkout or is the
 * only thread in its worktree.
 *
 * Creation order, not activity order: these render as tabs, and a tab that
 * moves when an agent replies is a tab you cannot aim at. New threads append
 * on the right and stay put. The project checkout is deliberately excluded —
 * every thread without a worktree shares it, which is a list, not a workspace.
 *
 * Settled threads drop out, so settling is what closing a tab means. The
 * active thread is the one exception: it stays until you navigate away, or
 * closing the tab you are looking at would leave the strip without it.
 */
export function selectWorktreeSiblingThreads<TThread extends WorktreeSiblingThread>(input: {
  readonly threads: ReadonlyArray<TThread>;
  readonly activeThread: WorktreeSiblingThread;
}): ReadonlyArray<TThread> {
  const worktreePath = input.activeThread.worktreePath?.trim();
  if (!worktreePath) {
    return [];
  }
  const target = normalizeProjectPathForComparison(worktreePath);
  const siblings = input.threads.filter(
    (thread) =>
      thread.environmentId === input.activeThread.environmentId &&
      (thread.archivedAt ?? null) === null &&
      (thread.settledOverride !== "settled" || thread.id === input.activeThread.id) &&
      thread.worktreePath != null &&
      normalizeProjectPathForComparison(thread.worktreePath.trim()) === target,
  );
  return siblings.length > 1
    ? siblings.toSorted(
        (left, right) =>
          Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
          left.id.localeCompare(right.id),
      )
    : [];
}
