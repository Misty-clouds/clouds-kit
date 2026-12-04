"use client";
// TaskFlow dashboard. App-owned: it replaced the blueprint's example home page. The counts come from
// the generated records hooks (lib/tasks/hooks.ts) and the pure functions in lib/dashboard.ts.
import Link from "next/link";
import { useSession } from "@/lib/auth/hooks";
import { TASK_SUBJECT } from "@/lib/attachments";
import { dueTasks, localIsoDate, taskSummary } from "@/lib/dashboard";
import { useDocuments } from "@/lib/documents/hooks";
import { useRecords } from "@/lib/tasks/hooks";

function formatDue(due: string, today: string): string {
  if (due === today) return "Due today";
  return `Overdue since ${new Date(`${due}T00:00:00`).toLocaleDateString()}`;
}

export default function Dashboard() {
  const { data: user } = useSession();
  const tasks = useRecords();
  if (!user) return null;

  const today = localIsoDate(new Date());

  return (
    <main>
      <header className="page-header">
        <div>
          <h1>Good to see you, {user.name.split(" ")[0]}</h1>
          <p className="muted">Here is how your work stands today.</p>
        </div>
        <Link href="/tasks" className="button">
          Open tasks
        </Link>
      </header>

      {tasks.isPending ? (
        <p className="muted" aria-busy="true">
          Loading your tasks…
        </p>
      ) : tasks.isError ? (
        <p role="alert">Could not load your tasks: {tasks.error.message}</p>
      ) : tasks.data.length === 0 ? (
        <section className="empty">
          <h2>No tasks yet</h2>
          <p className="muted">Add your first task and TaskFlow keeps count for you.</p>
          <Link href="/tasks" className="button">
            Add a task
          </Link>
        </section>
      ) : (
        <TaskOverview tasks={tasks.data} today={today} />
      )}
    </main>
  );
}

function TaskOverview({ tasks, today }: { tasks: Parameters<typeof taskSummary>[0]; today: string }) {
  const summary = taskSummary(tasks, today);
  const due = dueTasks(tasks, today);
  return (
    <>
      <div className="stats">
        <section className="card stat">
          <span className="stat-label">Open</span>
          <strong className="stat-value">{summary.open}</strong>
          <span className="muted">of {summary.total} tasks</span>
        </section>
        <section className="card stat">
          <span className="stat-label">Done</span>
          <strong className="stat-value">{summary.done}</strong>
          <span className="muted">{summary.total ? Math.round((summary.done / summary.total) * 100) : 0}% complete</span>
        </section>
        <section className={`card stat${summary.dueOrOverdue ? " stat-alert" : ""}`}>
          <span className="stat-label">Due or overdue</span>
          <strong className="stat-value">{summary.dueOrOverdue}</strong>
          <span className="muted">{summary.overdue ? `${summary.overdue} overdue` : "nothing overdue"}</span>
        </section>
        <AttachmentsStat />
      </div>

      <section className="card">
        <h2>Needs attention</h2>
        {due.length === 0 ? (
          <p className="muted">Nothing is due today. Nice.</p>
        ) : (
          <ul className="due-list">
            {due.map((task) => (
              <li key={task.id}>
                <span>{String(task.title)}</span>
                <span className={task.due === today ? "muted" : "overdue"}>{formatDue(String(task.due), today)}</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/tasks">Manage tasks →</Link>
      </section>
    </>
  );
}

/** Total files attached to tasks: one-item page, read `total`. Stays quiet if documents are unavailable. */
function AttachmentsStat() {
  const attachments = useDocuments({ subjectType: TASK_SUBJECT, limit: 1 });
  return (
    <section className="card stat">
      <span className="stat-label">Attachments</span>
      <strong className="stat-value">{attachments.isSuccess ? attachments.data.total : "—"}</strong>
      <span className="muted">{attachments.isError ? "files unavailable" : "files on your tasks"}</span>
    </section>
  );
}
