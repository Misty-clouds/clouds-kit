// TaskFlow, app-owned. Pure dashboard computations over the generated records model, so they are
// unit-tested (test/dashboard.test.ts) and run by `clouds-kit doctor --verify`.
import type { RecordView } from "./tasks/model";

export interface TaskSummary {
  total: number;
  open: number;
  done: number;
  /** Open tasks whose due date is today or earlier. */
  dueOrOverdue: number;
  /** Of those, the ones due before today. */
  overdue: number;
}

/** A date as YYYY-MM-DD in the local time zone (the format the API stores dates in). */
export function localIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Counts for the dashboard. `today` is YYYY-MM-DD; ISO dates compare correctly as strings. */
export function taskSummary(tasks: readonly RecordView[], today: string): TaskSummary {
  const summary: TaskSummary = { total: tasks.length, open: 0, done: 0, dueOrOverdue: 0, overdue: 0 };
  for (const task of tasks) {
    if (task.done === true) {
      summary.done += 1;
      continue;
    }
    summary.open += 1;
    if (typeof task.due === "string" && task.due <= today) {
      summary.dueOrOverdue += 1;
      if (task.due < today) summary.overdue += 1;
    }
  }
  return summary;
}

/** Open tasks due today or earlier, oldest due date first. */
export function dueTasks(tasks: readonly RecordView[], today: string): RecordView[] {
  return tasks
    .filter((task) => task.done !== true && typeof task.due === "string" && task.due <= today)
    .sort((a, b) => String(a.due).localeCompare(String(b.due)));
}
