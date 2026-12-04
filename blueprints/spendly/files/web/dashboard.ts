// Spendly, app-owned. Pure dashboard computations over the generated records model, so they are
// unit-tested (test/dashboard.test.ts) and run by `clouds-kit doctor --verify`.
import type { RecordView } from "./expenses/model";

export interface CategoryTotal {
  category: string;
  amount: number;
  count: number;
  /** Share of the month's total, 0–1. */
  share: number;
}

export interface MonthSummary {
  /** YYYY-MM */
  month: string;
  total: number;
  count: number;
  /** Largest amount first. */
  categories: CategoryTotal[];
}

export const UNCATEGORIZED = "Uncategorized";

/** A month as YYYY-MM in the local time zone. */
export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** The month `delta` months from `month` (YYYY-MM). */
export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  return monthOf(new Date(year!, m! - 1 + delta, 1));
}

/**
 * This month's total and a per-category breakdown. An expense belongs to the month of its
 * `spentOn` date (YYYY-MM-DD). Categories group case-insensitively, keeping the spelling of the oldest expense.
 */
export function monthSummary(expenses: readonly RecordView[], month: string): MonthSummary {
  const groups = new Map<string, CategoryTotal>();
  let total = 0;
  let count = 0;
  // Oldest first, so a category keeps the spelling it was first entered with (the API lists newest first).
  const ordered = [...expenses].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const expense of ordered) {
    if (typeof expense.spentOn !== "string" || !expense.spentOn.startsWith(`${month}-`)) continue;
    const amount = typeof expense.amount === "number" && Number.isFinite(expense.amount) ? expense.amount : 0;
    const label = typeof expense.category === "string" && expense.category.trim() ? expense.category.trim() : UNCATEGORIZED;
    const key = label.toLocaleLowerCase();
    const group = groups.get(key) ?? { category: label, amount: 0, count: 0, share: 0 };
    group.amount += amount;
    group.count += 1;
    groups.set(key, group);
    total += amount;
    count += 1;
  }
  const categories = [...groups.values()]
    .map((group) => ({ ...group, share: total > 0 ? group.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
  return { month, total, count, categories };
}
