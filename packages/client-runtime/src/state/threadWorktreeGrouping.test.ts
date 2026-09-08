import { describe, expect, it } from "vite-plus/test";

import {
  clusterThreadsByWorktree,
  deriveThreadWorktreeGroup,
  selectWorktreeSiblingThreads,
  worktreeDisplayName,
} from "./threadWorktreeGrouping.ts";

const group = (worktreePath: string | null, projectKey = "env-1:project-1") =>
  deriveThreadWorktreeGroup({ projectKey, projectLabel: "t3code", worktreePath });

describe("deriveThreadWorktreeGroup", () => {
  it("labels threads with no worktree after the project's own checkout", () => {
    expect(group(null)).toEqual({ key: "env-1:project-1::checkout", label: "t3code" });
  });

  it("keeps two projects' main checkouts apart", () => {
    expect(group(null, "env-1:project-1").key).not.toBe(group(null, "env-2:project-1").key);
  });

  it("groups threads that share a worktree and splits ones that do not", () => {
    const one = group("/home/dev/.t3/worktrees/t3code/feature-a");
    const same = group("/home/dev/.t3/worktrees/t3code/feature-a/");
    const other = group("/home/dev/.t3/worktrees/t3code/feature-b");
    expect(one.key).toBe(same.key);
    expect(one.label).toBe("feature-a");
    expect(other.key).not.toBe(one.key);
  });

  it("ignores Windows case and separator differences", () => {
    expect(group("C:\\Users\\dev\\.t3\\worktrees\\t3code\\Feature-A").key).toBe(
      group("c:/users/dev/.t3/worktrees/t3code/feature-a").key,
    );
  });

  it("does not merge a worktree into the checkout group", () => {
    expect(group("/home/dev/.t3/worktrees/t3code/feature-a").key).not.toBe(group(null).key);
  });
});

describe("worktreeDisplayName", () => {
  it("falls back to the input when there is no final segment", () => {
    expect(worktreeDisplayName("/")).toBe("/");
    expect(worktreeDisplayName("  ")).toBe("  ");
  });
});

describe("clusterThreadsByWorktree", () => {
  const thread = (id: string, worktreePath: string | null) => ({ id, worktreePath });
  const describeThread = (input: { readonly worktreePath: string | null }) =>
    group(input.worktreePath);

  it("keeps cluster order and in-cluster order from the incoming list", () => {
    const clusters = clusterThreadsByWorktree(
      [
        thread("a", "/wt/feature-a"),
        thread("b", null),
        thread("c", "/wt/feature-a"),
        thread("d", null),
      ],
      describeThread,
    );
    expect(clusters.map((cluster) => cluster.label)).toEqual(["feature-a", "t3code"]);
    expect(clusters.map((cluster) => cluster.threads.map((entry) => entry.id))).toEqual([
      ["a", "c"],
      ["b", "d"],
    ]);
  });

  it("promotes a worktree when one of its threads moves to the top", () => {
    const clusters = clusterThreadsByWorktree(
      [thread("d", null), thread("a", "/wt/feature-a"), thread("c", "/wt/feature-a")],
      describeThread,
    );
    expect(clusters.map((cluster) => cluster.label)).toEqual(["t3code", "feature-a"]);
  });

  it("preserves every thread exactly once", () => {
    const threads = [
      thread("a", "/wt/feature-a"),
      thread("b", null),
      thread("c", "/wt/feature-b"),
      thread("d", "/wt/feature-a"),
    ];
    expect(
      clusterThreadsByWorktree(threads, describeThread).flatMap((cluster) => cluster.threads),
    ).toHaveLength(threads.length);
  });

  it("returns nothing for an empty list", () => {
    expect(clusterThreadsByWorktree([], describeThread)).toEqual([]);
  });
});

describe("selectWorktreeSiblingThreads", () => {
  const thread = (
    id: string,
    worktreePath: string | null,
    overrides: { readonly createdAt?: string; readonly archivedAt?: string | null } = {},
  ) => ({
    id,
    environmentId: "env-1",
    worktreePath,
    createdAt: overrides.createdAt ?? "2026-06-01T00:00:00.000Z",
    archivedAt: overrides.archivedAt ?? null,
  });

  it("returns the shared-worktree threads oldest first, including the active one", () => {
    const newer = thread("b", "/wt/feature-a", { createdAt: "2026-06-03T00:00:00.000Z" });
    const older = thread("a", "/wt/feature-a", { createdAt: "2026-06-02T00:00:00.000Z" });
    const siblings = selectWorktreeSiblingThreads({
      threads: [newer, older, thread("c", "/wt/feature-b")],
      activeThread: newer,
    });
    expect(siblings.map((entry) => entry.id)).toEqual(["a", "b"]);
  });

  it("gives no tabs to a thread alone in its worktree", () => {
    const only = thread("a", "/wt/feature-a");
    expect(
      selectWorktreeSiblingThreads({ threads: [only, thread("b", null)], activeThread: only }),
    ).toEqual([]);
  });

  it("gives no tabs to a thread in the project's own checkout", () => {
    const main = thread("a", null);
    expect(
      selectWorktreeSiblingThreads({ threads: [main, thread("b", null)], activeThread: main }),
    ).toEqual([]);
  });

  it("drops settled siblings, which is what closing a tab does", () => {
    const active = thread("a", "/wt/feature-a");
    const settled = { ...thread("b", "/wt/feature-a"), settledOverride: "settled" as const };
    expect(
      selectWorktreeSiblingThreads({ threads: [active, settled], activeThread: active }),
    ).toEqual([]);
  });

  it("keeps the active thread's own tab after it settles", () => {
    const active = { ...thread("a", "/wt/feature-a"), settledOverride: "settled" as const };
    const other = thread("b", "/wt/feature-a");
    expect(
      selectWorktreeSiblingThreads({ threads: [active, other], activeThread: active }).map(
        (entry) => entry.id,
      ),
    ).toEqual(["a", "b"]);
  });

  it("ignores archived threads, including when they are the only sibling", () => {
    const active = thread("a", "/wt/feature-a");
    const archived = thread("b", "/wt/feature-a", { archivedAt: "2026-06-05T00:00:00.000Z" });
    expect(
      selectWorktreeSiblingThreads({ threads: [active, archived], activeThread: active }),
    ).toEqual([]);
  });

  it("never crosses environments for the same path", () => {
    const active = thread("a", "/wt/feature-a");
    const elsewhere = { ...thread("b", "/wt/feature-a"), environmentId: "env-2" };
    expect(
      selectWorktreeSiblingThreads({ threads: [active, elsewhere], activeThread: active }),
    ).toEqual([]);
  });

  it("matches paths that differ only by Windows case or separator", () => {
    const active = { ...thread("a", "C:\\Users\\dev\\wt\\Feature-A") };
    const other = thread("b", "c:/users/dev/wt/feature-a");
    expect(
      selectWorktreeSiblingThreads({ threads: [active, other], activeThread: active }).map(
        (entry) => entry.id,
      ),
    ).toEqual(["a", "b"]);
  });
});
