import { strict as assert } from "node:assert";
import { test } from "node:test";
import { monthOf, monthSummary, shiftMonth, UNCATEGORIZED } from "../lib/dashboard";
import type { RecordView } from "../lib/expenses/model";

let next = 0;
function expense(title: string, amount: number, category: string, spentOn: string): RecordView {
  next += 1;
  return { id: `e${next}`, createdAt: "2026-12-01T09:00:00.000Z", updatedAt: "2026-12-01T09:00:00.000Z", title, amount, category, spentOn };
}

test("monthSummary: no expenses means a zero total and no categories", () => {
  assert.deepEqual(monthSummary([], "2026-12"), { month: "2026-12", total: 0, count: 0, categories: [] });
});

test("monthSummary: totals only the month, grouped by category, largest first", () => {
  const expenses = [
    expense("Groceries", 42.5, "Food", "2026-12-03"),
    expense("Train", 12.25, "Transport", "2026-12-01"),
    expense("Lunch", 17.5, "food", "2026-12-31"),
    expense("Rent", 900, "Home", "2026-11-30"),
    expense("Next year", 5, "Food", "2027-01-01"),
  ];
  const summary = monthSummary(expenses, "2026-12");
  assert.equal(summary.total, 72.25);
  assert.equal(summary.count, 3);
  assert.deepEqual(
    summary.categories.map((c) => [c.category, c.amount, c.count]),
    [
      ["Food", 60, 2],
      ["Transport", 12.25, 1],
    ]
  );
  assert.equal(summary.categories[0]!.share, 60 / 72.25);
});

test("monthSummary: a category keeps the spelling of its oldest expense, whatever the list order", () => {
  const older = { ...expense("Groceries", 10, "Food", "2026-12-01"), createdAt: "2026-12-01T08:00:00.000Z" };
  const newer = { ...expense("Lunch", 5, "food", "2026-12-02"), createdAt: "2026-12-02T08:00:00.000Z" };
  assert.equal(monthSummary([newer, older], "2026-12").categories[0]!.category, "Food");
});

test("monthSummary: blank categories are grouped as Uncategorized; ties sort by name", () => {
  const expenses = [expense("a", 10, "  ", "2026-12-02"), expense("b", 10, "Books", "2026-12-02")];
  assert.deepEqual(
    monthSummary(expenses, "2026-12").categories.map((c) => c.category),
    ["Books", UNCATEGORIZED]
  );
});

test("monthOf and shiftMonth: local months, across year boundaries", () => {
  assert.equal(monthOf(new Date(2026, 11, 31, 23, 59)), "2026-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-05", 0), "2026-05");
});
