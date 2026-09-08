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
