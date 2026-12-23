import { dateKey, type Workspace } from "./model";

export function reportWorkspaceThrough(workspace: Workspace, cutoff: string): Workspace {
  if (!cutoff) return workspace;

  const entries = workspace.entries.flatMap((entry) => {
    if (entry.date > cutoff) return [];
    if (entry.action === "maintenance" && entry.completed && entry.completedAt && entry.completedAt > cutoff) {
      return [{ ...entry, completed: false, completedAt: undefined, maintenanceStage: "Under repair" as const }];
    }
    return [entry];
  });
  return { ...workspace, entries };
}

export function reportDatePresets(today = new Date()) {
  const to = dateKey(today);
  return [
    { name: "Today", from: to, to },
    { name: "Last 7 days", from: dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)), to },
    { name: "This month", from: dateKey(new Date(today.getFullYear(), today.getMonth(), 1)), to },
  ];
}
