export type SyncDirection = "git-to-notion" | "notion-to-git";

export interface SyncPlan {
  readonly direction: SyncDirection;
  readonly notionId: string;
}
