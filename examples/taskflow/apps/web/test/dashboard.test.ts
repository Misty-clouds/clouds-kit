import { strict as assert } from "node:assert";
import { test } from "node:test";
import { dueTasks, localIsoDate, taskSummary } from "../lib/dashboard";
import type { RecordView } from "../lib/tasks/model";

let next = 0;
function task(values: { title: string; done: boolean; due: string | null }): RecordView {
  next += 1;
  return { id: `t${next}`, createdAt: "2026-12-01T09:00:00.000Z", updatedAt: "2026-12-01T09:00:00.000Z", ...values };
}

const TODAY = "2026-12-04";

test("taskSummary: an empty list counts nothing", () => {
  assert.deepEqual(taskSummary([], TODAY), { total: 0, open: 0, done: 0, dueOrOverdue: 0, overdue: 0 });
});

test("taskSummary: open, done, and open tasks due today or earlier", () => {
  const tasks = [
    task({ title: "overdue", done: false, due: "2026-12-01" }),
    task({ title: "due today", done: false, due: TODAY }),
    task({ title: "tomorrow", done: false, due: "2026-12-05" }),
    task({ title: "no due date", done: false, due: null }),
    task({ title: "done but overdue", done: true, due: "2026-11-30" }),
    task({ title: "done", done: true, due: null }),
  ];
  assert.deepEqual(taskSummary(tasks, TODAY), { total: 6, open: 4, done: 2, dueOrOverdue: 2, overdue: 1 });
});

test("taskSummary: dates compare across months and years", () => {
  const tasks = [task({ title: "last year", done: false, due: "2025-12-31" }), task({ title: "next year", done: false, due: "2027-01-01" })];
  assert.equal(taskSummary(tasks, TODAY).dueOrOverdue, 1);
});

test("dueTasks: open tasks due by today, oldest first", () => {
  const tasks = [
    task({ title: "today", done: false, due: TODAY }),
    task({ title: "oldest", done: false, due: "2026-11-02" }),
    task({ title: "future", done: false, due: "2026-12-24" }),
    task({ title: "done", done: true, due: "2026-11-01" }),
  ];
  assert.deepEqual(
    dueTasks(tasks, TODAY).map((t) => t.title),
    ["oldest", "today"]
  );
});

test("localIsoDate: local calendar date, zero-padded", () => {
  assert.equal(localIsoDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(localIsoDate(new Date(2026, 11, 4, 0, 0)), "2026-12-04");
});
