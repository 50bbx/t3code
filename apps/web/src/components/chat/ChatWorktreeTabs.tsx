import { memo, useCallback, useMemo } from "react";
import { useAtomValue } from "@effect/atom-react";
import { FolderGit2Icon, PlusIcon, XIcon } from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  selectWorktreeSiblingThreads,
  worktreeDisplayName,
} from "@t3tools/client-runtime/state/thread-worktree-grouping";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";

import { useThreadShells } from "../../state/entities";
import { environmentServerConfigsAtom } from "../../state/server";
import { useThreadActions } from "../../hooks/useThreadActions";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { useClientSettings } from "../../hooks/useSettings";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { startNewThreadInWorktree } from "../../lib/chatThreadActions";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { cn } from "~/lib/utils";
import { resolveSidebarThreadStatus, type SidebarThreadStatus } from "../Sidebar.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Same hues the sidebar and the mobile widgets use, so a thread reads the
    same everywhere it surfaces. Ready gets no dot: it is the resting state. */
const STATUS_DOT_CLASS: Partial<Record<SidebarThreadStatus, string>> = {
  working: "bg-sky-500 dark:bg-sky-400",
  monitoring: "bg-sky-500 dark:bg-sky-400",
  approval: "bg-amber-500 dark:bg-amber-300",
  input: "bg-indigo-500 dark:bg-indigo-300",
  failed: "bg-red-500 dark:bg-red-400",
};

const STATUS_LABEL: Partial<Record<SidebarThreadStatus, string>> = {
  working: "Working",
  monitoring: "Monitoring",
  approval: "Needs approval",
  input: "Needs input",
  failed: "Failed",
};

/**
 * Threads that share the active thread's git worktree, as tabs over the
 * conversation. They share a branch and a working tree, so switching between
 * them is moving around one workspace rather than opening unrelated work —
 * this is the affordance that makes that cheap.
 *
 * Subscribes to thread shells itself instead of taking them as a prop: the
 * strip is small, and letting the whole chat view re-render on every shell
 * event would be a real regression on a busy fleet.
 */
export const ChatWorktreeTabs = memo(function ChatWorktreeTabs(props: {
  readonly activeThread: Pick<
    EnvironmentThreadShell,
    "id" | "environmentId" | "projectId" | "worktreePath" | "branch" | "createdAt"
  >;
}) {
  const router = useRouter();
  const groupByWorktree = useClientSettings((s) => s.sidebarThreadGroupingMode) === "worktree";
  const threads = useThreadShells();
  // The handler alone, not the whole useHandleNewThread context: the strip has
  // the thread it needs from its own props and does not want that hook's
  // project-ordering and draft-store subscriptions.
  const handleNewThread = useNewThreadHandler();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const serverConfigs = useAtomValue(environmentServerConfigsAtom);
  const { settleThread } = useThreadActions();
  const siblings = useMemo(
    () =>
      groupByWorktree
        ? selectWorktreeSiblingThreads({ threads, activeThread: props.activeThread })
        : [],
    [groupByWorktree, threads, props.activeThread],
  );

  const activeThread = props.activeThread;
  const openNewThreadInWorktree = useCallback(() => {
    void startNewThreadInWorktree({ thread: activeThread, handleNewThread });
  }, [activeThread, handleNewThread]);

  // Closing a tab settles the thread, which is what drops it from the strip.
  // Closing the tab you are looking at moves to the neighbour it leaves
  // behind, the way closing a browser tab does; only a failed settle keeps you
  // where you were, so you can see that nothing happened.
  const closeThread = useCallback(
    async (target: EnvironmentThreadShell) => {
      const isActive = target.id === activeThread.id;
      // The tab on the right, or the one on the left when closing the last —
      // the same neighbour a browser hands you.
      const closedIndex = siblings.findIndex((thread) => thread.id === target.id);
      const neighbour = isActive
        ? (siblings[closedIndex + 1] ?? siblings[closedIndex - 1] ?? null)
        : null;
      const result = await settleThread(scopeThreadRef(target.environmentId, target.id));
      if (result._tag === "Failure") {
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Failed to settle thread",
              description: error instanceof Error ? error.message : "An error occurred.",
            }),
          );
        }
        return;
      }
      if (neighbour) {
        void router.navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(neighbour.environmentId, neighbour.id)),
        });
      }
    },
    [activeThread.id, router, settleThread, siblings],
  );

  if (siblings.length === 0) return null;
  const worktreePath = props.activeThread.worktreePath ?? "";
  const newThreadShortcut = shortcutLabelForCommand(keybindings, "chat.newInWorktree");
  const settlementSupported =
    serverConfigs.get(activeThread.environmentId)?.environment.capabilities.threadSettlement ===
    true;

  return (
    <nav
      aria-label="Threads in this worktree"
      data-chat-worktree-tabs
      className="flex min-w-0 items-stretch gap-2 border-b border-border bg-background ps-3 pe-2"
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="flex shrink-0 items-center gap-1.5 py-1.5 text-xs text-muted-foreground/70" />
          }
        >
          <FolderGit2Icon aria-hidden className="size-3.5 shrink-0" />
          <span className="max-w-40 truncate font-medium">{worktreeDisplayName(worktreePath)}</span>
        </TooltipTrigger>
        <TooltipPopup side="bottom">{worktreePath}</TooltipPopup>
      </Tooltip>
      <span aria-hidden className="my-1.5 w-px shrink-0 bg-border" />
      {/* Horizontal overflow, never wrap: the strip must not grow a second row
          and push the conversation down as threads accumulate. The New thread
          button lives inside the scroller so it trails the last tab instead of
          floating at the far edge, the way a browser tab bar behaves. */}
      <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ul className="flex items-stretch gap-0.5">
          {siblings.map((thread) => {
            const isActive = thread.id === props.activeThread.id;
            const status = resolveSidebarThreadStatus(thread);
            const dotClass = STATUS_DOT_CLASS[status];
            const statusLabel = STATUS_LABEL[status];
            return (
              <li
                key={thread.id}
                className={cn(
                  "group/worktree-tab flex min-w-0 list-none items-stretch rounded-md pe-1 transition-colors",
                  isActive ? "bg-accent" : "hover:bg-accent/60",
                )}
              >
                <button
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => {
                    if (isActive) return;
                    void router.navigate({
                      to: "/$environmentId/$threadId",
                      params: buildThreadRouteParams(
                        scopeThreadRef(thread.environmentId, thread.id),
                      ),
                    });
                  }}
                  className={cn(
                    "flex min-w-0 max-w-52 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                    isActive
                      ? "font-medium text-foreground"
                      : "text-muted-foreground group-hover/worktree-tab:text-foreground",
                  )}
                >
                  {dotClass ? (
                    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dotClass)} />
                  ) : null}
                  <span className="min-w-0 truncate">{thread.title}</span>
                  {statusLabel ? <span className="sr-only">{statusLabel}</span> : null}
                </button>
                {settlementSupported ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`Close ${thread.title}`}
                          onClick={() => void closeThread(thread)}
                          // Reserving no width at rest would reflow every tab
                          // on hover, so the slot is always there and only its
                          // contents fade in. Keyboard users get it on focus.
                          className={cn(
                            "flex size-5 shrink-0 cursor-pointer items-center justify-center self-center rounded text-icon-muted opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring group-hover/worktree-tab:opacity-100",
                            isActive && "opacity-100",
                          )}
                        />
                      }
                    >
                      <XIcon className="size-3" />
                    </TooltipTrigger>
                    <TooltipPopup side="bottom">Close (settles the thread)</TooltipPopup>
                  </Tooltip>
                ) : null}
              </li>
            );
          })}
        </ul>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label="New thread in this worktree"
                onClick={openNewThreadInWorktree}
                className="ms-0.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-icon-muted hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              />
            }
          >
            <PlusIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="bottom">
            {newThreadShortcut
              ? `New thread in this worktree (${newThreadShortcut})`
              : "New thread in this worktree"}
          </TooltipPopup>
        </Tooltip>
      </div>
    </nav>
  );
});
