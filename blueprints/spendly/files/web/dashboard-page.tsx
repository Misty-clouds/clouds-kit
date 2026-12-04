"use client";
// Spendly dashboard. App-owned: it replaced the blueprint's example home page. The figures come from
// the generated records hooks (lib/expenses/hooks.ts) and the pure functions in lib/dashboard.ts.
// Amounts use Intl.NumberFormat with the browser's locale and no currency symbol: the records
// store plain numbers, so the app does not guess a currency.
import Link from "next/link";
import { useMemo, useState } from "react";
import { useSession } from "@/lib/auth/hooks";
import { EXPENSE_SUBJECT } from "@/lib/attachments";
import { monthOf, monthSummary, shiftMonth } from "@/lib/dashboard";
import { useDocuments } from "@/lib/documents/hooks";
import { useRecords } from "@/lib/expenses/hooks";

export default function Dashboard() {
  const { data: user } = useSession();
  const expenses = useRecords();
  const thisMonth = monthOf(new Date());
  const [month, setMonth] = useState(thisMonth);
  const amount = useMemo(() => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), []);
  const monthLabel = useMemo(() => new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }), []);
  if (!user) return null;

  const [year, m] = month.split("-").map(Number);
  const label = monthLabel.format(new Date(year!, m! - 1, 1));

  return (
    <main>
      <header className="page-header">
        <div>
          <h1>Hi, {user.name.split(" ")[0]}</h1>
          <p className="muted">Where your money went {month === thisMonth ? "this month" : `in ${label}`}.</p>
        </div>
        <Link href="/expenses" className="button">
          Add an expense
        </Link>
      </header>

      {expenses.isPending ? (
        <p className="muted" aria-busy="true">
          Loading your expenses…
        </p>
      ) : expenses.isError ? (
        <p role="alert">Could not load your expenses: {expenses.error.message}</p>
      ) : (
        <MonthView
          summary={monthSummary(expenses.data, month)}
          label={label}
          format={(n) => amount.format(n)}
          onPrevious={() => setMonth(shiftMonth(month, -1))}
          onNext={month < thisMonth ? () => setMonth(shiftMonth(month, 1)) : undefined}
          empty={expenses.data.length === 0}
        />
      )}
    </main>
  );
}

function MonthView({
  summary,
  label,
  format,
  onPrevious,
  onNext,
  empty,
}: {
  summary: ReturnType<typeof monthSummary>;
  label: string;
  format: (n: number) => string;
  onPrevious: () => void;
  onNext?: () => void;
  empty: boolean;
}) {
  const largest = summary.categories[0]?.amount ?? 0;
  return (
    <div className="grid">
      <section className="card total">
        <div className="month-nav">
          <button type="button" className="secondary" aria-label="Previous month" onClick={onPrevious}>
            ‹
          </button>
          <span className="stat-label">{label}</span>
          <button type="button" className="secondary" aria-label="Next month" onClick={onNext} disabled={!onNext}>
            ›
          </button>
        </div>
        <strong className="stat-value">{format(summary.total)}</strong>
        <span className="muted">
          {summary.count} {summary.count === 1 ? "expense" : "expenses"}
          {summary.categories.length ? ` in ${summary.categories.length} ${summary.categories.length === 1 ? "category" : "categories"}` : ""}
        </span>
        <ReceiptsCount />
      </section>

      <section className="card">
        <h2>By category</h2>
        {summary.categories.length === 0 ? (
          <div className="empty">
            <p>{empty ? "No expenses yet." : `Nothing spent in ${label}.`}</p>
            <Link href="/expenses">Record an expense →</Link>
          </div>
        ) : (
          <ul className="bars">
            {summary.categories.map((category) => (
              <li key={category.category}>
                <div className="bar-head">
                  <span>{category.category}</span>
                  <span className="bar-amount">
                    {format(category.amount)} <span className="muted">· {Math.round(category.share * 100)}%</span>
                  </span>
                </div>
                <div className="bar-track" aria-hidden="true">
                  <div className="bar-fill" style={{ width: `${largest > 0 ? Math.max(2, (category.amount / largest) * 100) : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Receipts kept on expenses (documents with subject "expense"): a one-item page, read `total`. */
function ReceiptsCount() {
  const receipts = useDocuments({ subjectType: EXPENSE_SUBJECT, limit: 1 });
  if (!receipts.isSuccess) return null;
  const total = receipts.data.total;
  return (
    <Link className="muted" href="/expenses">
      {total} {total === 1 ? "receipt" : "receipts"} on file
    </Link>
  );
}
