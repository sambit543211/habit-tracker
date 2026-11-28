import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore, useUI } from '../store';
import { addDays, formatDay } from '../lib/date';
import { clock } from '../lib/receipts';
import { CAT_COLORS, byCategory, counted, dueRepeats, inr, merchantKey, monthBudget, monthLabel, monthOf, moneyOf, samePaymentPairs, shiftMonth, spentByDay, sum } from '../lib/money';
import { parseBankSms } from '../lib/intent';
import { CategoryPicker } from '../components/CategoryPicker';
import { planImport, readSheet } from '../lib/mmImport';
import type { Expense, MoneyCategory } from '../types';
import { Sheet } from '../components/Sheet';
import { haptic } from '../lib/feedback';
import { PlusIcon } from '../components/icons';

const useMoney = () => moneyOf(useStore((s) => s.profile.money));

function MonthSwitch({ month, setMonth, today }: { month: string; setMonth: (m: string) => void; today: string }) {
  const isNow = month === monthOf(today);
  return (
    <div className="flex items-center justify-between">
      <button onClick={() => setMonth(shiftMonth(month, -1))} className="grid size-11 place-items-center rounded-full text-[22px] text-muted" aria-label="Previous month">
        ‹
      </button>
      <span className="text-[16px] font-semibold">{monthLabel(month)}</span>
      <button
        onClick={() => setMonth(shiftMonth(month, 1))}
        disabled={isNow}
        className="grid size-11 place-items-center rounded-full text-[22px] text-muted disabled:opacity-20"
        aria-label="Next month"
      >
        ›
      </button>
    </div>
  );
}

/** "₹2,140 more than this point last month" */
function Pace({ expenses, month, today }: { expenses: Expense[]; month: string; today: string }) {
  if (month !== monthOf(today)) return null;
  const d = Number(today.slice(8));
  const now = spentByDay(expenses, month, d);
  const before = spentByDay(expenses, shiftMonth(month, -1), d);
  if (!before) return null;
  const diff = Math.round(now - before);
  return (
    <p className="mt-1 text-[13px] text-muted">
      {diff > 0 ? (
        <span className="text-miss">↑ {inr(diff)} more</span>
      ) : (
        <span className="text-habit">↓ {inr(-diff)} less</span>
      )}{' '}
      than this point last month ({inr(before)})
    </p>
  );
}

// ---------- Daily ----------

/** The month at a glance: what's left of your budget (with where "today" sits), or what you've spent so far. */
function LeftCard({ expenses, month, today, budget }: { expenses: Expense[]; month: string; today: string; budget: number }) {
  const setTab = useUI((s) => s.setTab);
  const spent = sum(expenses.filter((e) => monthOf(e.day) === month));
  const todaySpent = sum(expenses.filter((e) => e.day === today));
  const isNow = month === monthOf(today);
  const daysIn = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const dayFrac = isNow ? Number(today.slice(8)) / daysIn : 1;
  if (!budget)
    return (
      <section className="card px-4 py-4">
        <div className="text-[13px] font-semibold tracking-wide text-muted uppercase">Spent in {monthLabel(month)}</div>
        <div className="mt-1 text-[34px] leading-none font-bold tracking-[-0.02em] tabular">{inr(spent)}</div>
        <Pace expenses={expenses} month={month} today={today} />
        <div className="mt-2 flex items-center justify-between text-[13px]">
          {isNow ? <span className="text-faint">Today {inr(todaySpent)}</span> : <span />}
          <button onClick={() => setTab('budget')} className="font-medium text-plan">
            Set a monthly budget →
          </button>
        </div>
      </section>
    );
  const left = Math.round((budget - spent) * 100) / 100;
  const used = spent / budget;
  const ahead = isNow && used > dayFrac + 0.05;
  const color = left < 0 ? 'var(--miss)' : ahead ? 'var(--part)' : 'var(--habit)';
  return (
    <section className="card px-4 py-4">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-semibold tracking-wide text-muted uppercase">{left < 0 ? 'Over budget' : `Left in ${monthLabel(month).split(' ')[0]}`}</span>
        {isNow && <span className="text-[12.5px] text-faint">Today {inr(todaySpent)}</span>}
      </div>
      <div className="mt-1 text-[34px] leading-none font-bold tracking-[-0.02em] tabular" style={{ color: left < 0 ? 'var(--miss)' : undefined }}>
        {inr(Math.abs(left))}
      </div>
      {/* Bar: what you've used; the tick is where the month is today */}
      <div className="relative mt-3 h-2.5 rounded-full bg-surface-2">
        <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, used * 100)}%` }} />
        {isNow && (
          <span className="absolute -top-1 h-[18px] w-0.5 rounded-full bg-text/70" style={{ left: `${dayFrac * 100}%` }} aria-hidden>
            <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[10px] font-semibold text-muted">today</span>
          </span>
        )}
      </div>
      <p className="mt-2 text-[13px] text-muted tabular">
        Spent {inr(spent)} of {inr(budget)}
        {isNow && (left < 0 ? '' : ahead ? ' · spending faster than the month' : ' · on track')}
      </p>
    </section>
  );
}

/** Missed an SMS? Copy it in Messages, tap here — Sky reads it like the automation would. */
function PasteSms({ today }: { today: string }) {
  const showToast = useUI((s) => s.showToast);
  const paste = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      return showToast('Allow paste to read the copied SMS', { tone: 'miss' });
    }
    const sms = parseBankSms(text);
    if (!sms) return showToast("That doesn't look like a payment SMS. Copy the whole message.", { tone: 'miss' });
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.trim())));
    const ref = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    const { expenses, addExpense } = useStore.getState();
    if (expenses.some((e) => e.smsRef === ref)) return showToast('Already in Sky ✓', { tone: 'plan' });
    const day = sms.date && sms.date <= today && sms.date >= addDays(today, -31) ? sms.date : today;
    addExpense({ amount: sms.amount, day, payee: sms.merchant, mode: sms.mode ?? 'UPI', source: 'sms', smsRef: ref });
    haptic(10);
    showToast(`${inr(sms.amount)}${sms.merchant ? ` to ${sms.merchant}` : ''} added — pick what it was`, { tone: 'plan' });
  };
  return (
    <button onClick={paste} className="min-h-9 shrink-0 rounded-full px-2 text-[12.5px] font-medium text-faint">
      📋 Paste SMS
    </button>
  );
}

export function MoneyDaily({ today }: { today: string }) {
  const expenses = useStore((s) => s.expenses);
  const money = useMoney();
  const { updateExpense, removeExpense, setMoney } = useStore();
  const openExpense = useUI((s) => s.openExpense);
  const [month, setMonth] = useState(monthOf(today));
  const [show, setShow] = useState<'all' | 'mine' | 'bank'>('all');
  const fabHidden = useHideOnScroll();
  // Monthly favourites (rent, subscriptions) add themselves once their day comes.
  useEffect(() => {
    const due = dueRepeats(money, expenses, today);
    if (!due.length) return;
    const add = useStore.getState().addExpense;
    for (const r of due) add({ id: r.id, amount: r.f.amount, category: r.f.category, note: r.f.note, mode: r.f.mode, day: r.day, source: 'app' });
    useUI.getState().showToast(due.length === 1 ? `↻ Added this month's ${due[0].f.note ?? cat(due[0].f.category)?.name}` : `↻ Added ${due.length} monthly expenses`, { tone: 'plan' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, money.favorites?.length]);
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('sky-not-same') ?? '[]');
    } catch {
      return [];
    }
  });
  const cat = (id?: string) => money.categories.find((c) => c.id === id);

  // Everything you've logged this month (incl. "don't count"), filtered by where it came from.
  const listed = expenses.filter(
    (e) => monthOf(e.day) === month && (e.category || e.excluded) && (show === 'all' || (show === 'bank' ? e.source === 'sms' : e.source !== 'sms')),
  );
  const toSort = expenses.filter((e) => !e.category && !e.excluded).sort((a, b) => b.at - a.at);
  const pairs = samePaymentPairs(expenses).filter((p) => !dismissed.includes(`${p.mine.id}|${p.bank.id}`));
  const days = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of [...listed].sort((a, b) => b.at - a.at)) m.set(e.day, [...(m.get(e.day) ?? []), e]);
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [listed]);
  const counts = {
    mine: expenses.filter((e) => monthOf(e.day) === month && e.source !== 'sms' && (e.category || e.excluded)).length,
    bank: expenses.filter((e) => monthOf(e.day) === month && e.source === 'sms' && (e.category || e.excluded)).length,
  };
  const notSame = (key: string) => {
    const next = [...dismissed, key];
    setDismissed(next);
    try {
      localStorage.setItem('sky-not-same', JSON.stringify(next.slice(-200)));
    } catch {
      /* private mode */
    }
  };
  // Same payment: keep your entry (your category and note) with the bank's exact amount and payee; drop the bank copy.
  const merge = (mine: Expense, bank: Expense) => {
    haptic(12);
    updateExpense(mine.id, { amount: bank.amount, payee: bank.payee, linked: true, mode: mine.mode ?? bank.mode });
    removeExpense(bank.id);
    useUI.getState().showToast(`Kept once: ${inr(bank.amount)} ✓`, { tone: 'plan' });
  };
  // Quick picks for sorting: the categories you use most.
  const top = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of expenses) if (e.category) n.set(e.category, (n.get(e.category) ?? 0) + 1);
    return [...money.categories].sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0));
  }, [expenses, money.categories]);

  const [picking, setPicking] = useState<Expense | null>(null);
  // Three quick picks per payment: what this payee was last time, then your most used.
  const suggest = (e: Expense) => {
    const hint = money.merchants[merchantKey(e.payee ?? e.note)];
    const first = hint ? top.filter((c) => c.id === hint) : [];
    return [...first, ...top.filter((c) => c.id !== hint)].slice(0, 3);
  };
  const sortInto = (e: Expense, c: MoneyCategory) => {
    haptic(10);
    updateExpense(e.id, { category: c.id });
    const key = merchantKey(e.payee ?? e.note);
    if (key) setMoney({ merchants: { ...money.merchants, [key]: c.id } });
  };

  return (
    <div className="flex flex-col gap-3">
      <MonthSwitch month={month} setMonth={setMonth} today={today} />
<LeftCard expenses={counted(expenses)} month={month} today={today} budget={monthBudget(money)} />

      {/* Favourites: one tap adds today's entry */}
      {month === monthOf(today) && (money.favorites?.length ?? 0) > 0 && (
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 no-scrollbar" aria-label="Favourites">
          {money.favorites!.map((f) => {
            const c = cat(f.category);
            return (
              <motion.button
                key={f.id}
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  haptic(10);
                  const id = useStore.getState().addExpense({ amount: f.amount, category: f.category, note: f.note, mode: f.mode, day: today, source: 'app' });
                  useUI.getState().showToast(`${inr(f.amount)} · ${c?.emoji} ${f.note ?? c?.name}`, { tone: 'plan', undo: () => removeExpense(id) });
                }}
                className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-medium"
              >
                <span aria-hidden>{c?.emoji ?? '⭐'}</span>
                {f.note ?? c?.name} <span className="text-muted tabular">{inr(f.amount)}</span>
                {f.monthlyDay && <span className="text-[11px] text-faint">↻</span>}
              </motion.button>
            );
          })}
        </div>
      )}

      {toSort.length > 0 && (
        <section className="card border-gold/40 px-4 py-3">
          <div className="text-[13px] font-semibold tracking-wide text-gold uppercase">To sort · {toSort.length}</div>
          <ul className="mt-2 flex flex-col gap-3">
            {toSort.map((e) => (
              <li key={e.id} className="list-none">
                <div className="flex items-center gap-2">
                  <span className="text-[16px] font-semibold tabular">{inr(e.amount)}</span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px] text-muted">
                    {e.payee ?? e.note ?? 'Bank payment'} · {formatDay(e.day, { day: 'numeric', month: 'short' })}
                    {e.source === 'sms' && ' · 📩'}
                  </span>
                  <button onClick={() => updateExpense(e.id, { excluded: true })} className="shrink-0 rounded-full px-2 py-1 text-[12px] font-medium text-faint" aria-label="Don't count this payment">
                    Don't count
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {suggest(e).map((c: MoneyCategory) => (
                    <button key={c.id} onClick={() => sortInto(e, c)} className="min-h-9 rounded-full bg-surface-2 px-3 text-[13px] font-medium">
                      {c.emoji} {c.name}
                    </button>
                  ))}
                  <button onClick={() => setPicking(e)} className="min-h-9 rounded-full border border-line px-3 text-[13px] font-semibold text-plan">
                    All categories ▾
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[12px] text-faint">What was it? Sky remembers the shop next time.</p>
        </section>
      )}
      <CategoryPicker
        open={!!picking}
        title={picking ? `${inr(picking.amount)}${picking.payee ? ` · ${picking.payee}` : ''}` : ''}
        categories={top}
        onClose={() => setPicking(null)}
        onPick={(c) => {
          if (picking) sortInto(picking, c);
          setPicking(null);
        }}
      />

      {pairs.slice(0, 1).map(({ mine, bank }) => (
        <section key={`${mine.id}|${bank.id}`} className="card border-plan/40 px-4 py-3">
          <div className="flex justify-between gap-2 text-[13px] font-semibold tracking-wide text-plan uppercase">
            <span>Same payment twice?</span>
            {pairs.length > 1 && <span className="text-faint normal-case tracking-normal">1 of {pairs.length}</span>}
          </div>
          <div className="mt-1.5 flex flex-col gap-1 text-[13.5px]">
            <span>
              ✍️ You: <b className="tabular">{inr(mine.amount)}</b> · {cat(mine.category)?.name ?? 'To sort'}
              {mine.note ? ` · ${mine.note}` : ''} · {formatDay(mine.day, { day: 'numeric', month: 'short' })}, {clock(mine.at)}
            </span>
            <span>
              📩 Bank: <b className="tabular">{inr(bank.amount)}</b>
              {bank.payee ? ` to ${bank.payee}` : ''} · {formatDay(bank.day, { day: 'numeric', month: 'short' })}, {clock(bank.at)}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button onClick={() => merge(mine, bank)} className="min-h-10 rounded-xl bg-plan text-[13.5px] font-semibold text-white">
              Yes, same — keep one
            </button>
            <button onClick={() => notSame(`${mine.id}|${bank.id}`)} className="min-h-10 rounded-xl bg-surface-2 text-[13.5px] font-semibold">
              No, both count
            </button>
          </div>
        </section>
      ))}

      <div className="flex items-center justify-between gap-2">
      <div className="flex gap-1 rounded-full bg-surface-2 p-0.5 self-start" role="radiogroup" aria-label="Show">
        {(
          [
            ['all', 'All'],
            ['mine', `✍️ ${counts.mine}`],
            ['bank', `📩 ${counts.bank}`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="radio"
            aria-checked={show === k}
            onClick={() => setShow(k)}
            aria-label={k === 'all' ? 'All' : k === 'mine' ? `Logged by you: ${counts.mine}` : `From bank SMS: ${counts.bank}`}
            className={`min-h-8 rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap ${show === k ? 'bg-surface text-text shadow-sm' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>
        <PasteSms today={today} />
      </div>

      {days.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-line-strong/50 px-5 py-8 text-center">
          <div className="text-[15px] font-medium">No spends logged{month === monthOf(today) ? ' yet' : ''}</div>
          <p className="mt-1 text-[13.5px] text-muted">Tap + or say “Hey Siri, Sky — 25 rupees groceries”.</p>
        </div>
      ) : (
        days.map(([day, list]) => (
          <section key={day} className="card px-4 py-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[15px] font-semibold">
                {day === today ? 'Today' : formatDay(day, { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
              <span className="text-[14px] font-semibold text-muted tabular">{inr(sum(list.filter((e) => !e.excluded)))}</span>
            </div>
            <ul className="mt-1 flex flex-col">
              {list.map((e) => {
                const c = cat(e.category);
                return (
                  <li key={e.id} className="list-none">
                    <button onClick={() => openExpense(e.id)} className={`flex min-h-11 w-full items-center gap-2.5 text-left ${e.excluded ? 'opacity-45' : ''}`}>
                      <span className="w-6 shrink-0 text-center text-[18px]" aria-hidden>
                        {c?.emoji ?? '❓'}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14.5px]">
                        <span className="font-medium">{c?.name ?? (e.category ? 'Other' : 'Not sorted')}</span>
                        {(e.note ?? e.payee) && <span className="text-faint"> · {e.note ?? e.payee}</span>}
                      </span>
                      <span className="shrink-0 text-[11.5px] text-faint tabular">
                        {e.source === 'sms' ? '📩 ' : e.source === 'voice' ? '🎙 ' : ''}
                        {e.receipt ? '📎 ' : ''}
                        {clock(e.at)}
                      </span>
                      <span className={`w-[76px] shrink-0 text-right text-[15px] font-semibold tabular ${e.excluded ? 'line-through' : ''}`}>{inr(e.amount)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      <motion.button
        whileTap={{ scale: 0.92 }}
        onClick={() => openExpense('new')}
        animate={{ y: fabHidden ? 120 : 0, opacity: fabHidden ? 0 : 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 34 }}
        className="fixed right-4 bottom-[calc(max(env(safe-area-inset-bottom),10px)+80px)] z-30 grid size-13 place-items-center rounded-full bg-plan text-white shadow-lg shadow-plan/30"
        aria-label="Add expense"
      >
        <PlusIcon size={26} strokeWidth={2.4} />
      </motion.button>
    </div>
  );
}

// ---------- Stats ----------

function Donut({ parts }: { parts: { value: number; color: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const r = 70;
  const C = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 180 180" className="mx-auto size-44" aria-hidden>
      <circle cx="90" cy="90" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="26" />
      {total > 0 &&
        parts.map((p, i) => {
          const len = (p.value / total) * C;
          const el = (
            <motion.circle
              key={i}
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth="26"
              strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 90 90)"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.04 }}
            />
          );
          offset += len;
          return el;
        })}
    </svg>
  );
}

export function MoneyStats({ today }: { today: string }) {
  const expenses = counted(useStore((s) => s.expenses));
  const money = useMoney();
  const openExpense = useUI((s) => s.openExpense);
  const [month, setMonth] = useState(monthOf(today));
  const [open, setOpen] = useState<string | null>(null);
  const rows = byCategory(expenses, month);
  const last = new Map(byCategory(expenses, shiftMonth(month, -1)).map((r) => [r.id, r.amount]));
  const total = sum(expenses.filter((e) => monthOf(e.day) === month));
  const colorOf = (id: string) => CAT_COLORS[Math.max(0, money.categories.findIndex((c) => c.id === id)) % CAT_COLORS.length];

  return (
    <div className="flex flex-col gap-3">
      <MonthSwitch month={month} setMonth={setMonth} today={today} />
      <section className="card px-4 py-4">
        <div className="relative">
          <Donut parts={rows.map((r) => ({ value: r.amount, color: colorOf(r.id) }))} />
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="text-[12px] text-muted">Spent</div>
              <div className="text-[20px] font-bold tabular">{inr(Math.round(total))}</div>
            </div>
          </div>
        </div>
        <Pace expenses={expenses} month={month} today={today} />
      </section>

      {rows.length > 0 && (
        <section className="card px-2 py-2">
          <ul className="flex flex-col">
            {rows.map((r) => {
              const c = money.categories.find((x) => x.id === r.id);
              const pct = total ? Math.round((r.amount / total) * 100) : 0;
              const prev = last.get(r.id) ?? 0;
              const list = expenses.filter((e) => e.category === r.id && monthOf(e.day) === month).sort((a, b) => b.at - a.at);
              return (
                <li key={r.id} className="list-none">
                  <button onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} className="flex min-h-13 w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left">
                    <span className="w-11 shrink-0 rounded-md py-0.5 text-center text-[12.5px] font-bold text-black/80 tabular" style={{ background: colorOf(r.id) }}>
                      {pct}%
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-medium">
                        {c?.emoji} {c?.name ?? 'Other'}
                      </span>
                      {prev > 0 && (
                        <span className={`block text-[12px] ${r.amount > prev ? 'text-miss' : 'text-habit'}`}>
                          {r.amount > prev ? '↑' : '↓'} {inr(Math.abs(Math.round(r.amount - prev)))} vs last month
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-[15px] font-semibold tabular">{inr(r.amount)}</span>
                  </button>
                  {open === r.id && (
                    <ul className="mb-2 ml-14 flex flex-col">
                      {list.map((e) => (
                        <li key={e.id} className="list-none">
                          <button onClick={() => openExpense(e.id)} className="flex min-h-10 w-full items-center gap-2 pr-2 text-left text-[13.5px]">
                            <span className="w-14 shrink-0 text-faint">{formatDay(e.day, { day: 'numeric', month: 'short' })}</span>
                            <span className="min-w-0 flex-1 truncate text-muted">{e.note ?? e.payee ?? e.mode ?? ''}</span>
                            <span className="shrink-0 tabular">{inr(e.amount)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <SpendCalendar expenses={expenses} month={month} today={today} />
    </div>
  );
}

// ---------- Budget ----------

const barColor = (p: number) => (p > 1 ? 'var(--miss)' : p >= 0.8 ? 'var(--part)' : 'var(--habit)');

function Gauge({ spent, limit }: { spent: number; limit: number }) {
  const p = Math.min(1, spent / limit);
  const over = spent > limit;
  const L = Math.PI * 80;
  return (
    <div className="relative mx-auto w-56">
      <svg viewBox="0 0 200 110" className="w-full" aria-hidden>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--surface-2)" strokeWidth="16" strokeLinecap="round" />
        <motion.path
          d="M20 100 A80 80 0 0 1 180 100"
          fill="none"
          stroke={barColor(spent / limit)}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={L}
          initial={{ strokeDashoffset: L }}
          animate={{ strokeDashoffset: L * (1 - p) }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className={`text-[12px] font-semibold uppercase ${over ? 'text-miss' : 'text-muted'}`}>{over ? '⚠ Over by' : 'Left'}</div>
        <div className="text-[24px] font-bold tabular">{inr(Math.abs(Math.round(limit - spent)))}</div>
      </div>
    </div>
  );
}

export function MoneyBudget({ today }: { today: string }) {
  const expenses = counted(useStore((s) => s.expenses));
  const money = useMoney();
  const setMoney = useStore((s) => s.setMoney);
  const [month, setMonth] = useState(monthOf(today));
  const [editing, setEditing] = useState<MoneyCategory | 'new' | null>(null);
  const [allCats, setAllCats] = useState(false);
  const spent = new Map(byCategory(expenses, month).map((r) => [r.id, r.amount]));
  const budgeted = money.categories.filter((c) => c.budget);
  // One overall monthly budget if you set it; otherwise your category budgets added up.
  const limit = monthBudget(money);
  const used = money.budget ? sum(expenses.filter((e) => monthOf(e.day) === month)) : budgeted.reduce((n, c) => n + (spent.get(c.id) ?? 0), 0);
  const isNow = month === monthOf(today);
  const daysIn = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const dayNo = isNow ? Number(today.slice(8)) : daysIn;
  // Sorted: budgets first (most used first), then the rest by spend.
  const rows = [...money.categories].sort((a, b) => {
    if (!!a.budget !== !!b.budget) return a.budget ? -1 : 1;
    if (a.budget && b.budget) return (spent.get(b.id) ?? 0) / b.budget - (spent.get(a.id) ?? 0) / a.budget;
    return (spent.get(b.id) ?? 0) - (spent.get(a.id) ?? 0);
  });
  // Unused categories without a budget stay folded away until you need them.
  const active = rows.filter((c) => c.budget || spent.get(c.id));
  const quiet = rows.length - active.length;
  const shown = allCats || active.length === 0 ? rows : active;

  return (
    <div className="flex flex-col gap-3">
      <MonthSwitch month={month} setMonth={setMonth} today={today} />
      <section className="card px-4 py-4">
        {limit > 0 ? (
          <>
            <Gauge spent={used} limit={limit} />
            <div className="mt-2 flex justify-between text-[13px] text-muted tabular">
              <span>Spent {inr(Math.round(used))}</span>
              <span>Budget {inr(limit)}</span>
            </div>
            {isNow && (
              <p className="mt-2 text-[13px] text-muted">
                Day {dayNo} of {daysIn}:{' '}
                {used / limit > dayNo / daysIn + 0.1 ? (
                  <span className="text-part">spending faster than the month — slow down on extras.</span>
                ) : (
                  <span className="text-habit">on track.</span>
                )}
              </p>
            )}
          </>
        ) : (
          <div className="py-1 text-center">
            <div className="text-[16px] font-semibold">How much for the whole month?</div>
            <p className="mt-1 text-[13.5px] text-muted">One number is enough. Daily then shows what's left. You can also give single categories a limit below.</p>
          </div>
        )}
        <MonthlyBudget value={money.budget} sumOfCategories={budgeted.reduce((n, c) => n + (c.budget ?? 0), 0)} onChange={(budget) => setMoney({ budget })} />
      </section>

      <section className="card px-2 py-2">
        <ul className="flex flex-col">
          {shown.map((c) => {
            const s = spent.get(c.id) ?? 0;
            const p = c.budget ? s / c.budget : 0;
            return (
              <li key={c.id} className="list-none">
                <button onClick={() => setEditing(c)} className="w-full rounded-2xl px-2 py-2.5 text-left">
                  <div className="flex items-center gap-2">
                    <span className="text-[18px]" aria-hidden>
                      {c.emoji}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{c.name}</span>
                    {c.budget ? (
                      <span className="shrink-0 text-[13px] tabular">
                        <span className="font-semibold" style={{ color: barColor(p) }}>
                          {inr(Math.round(s))}
                        </span>
                        <span className="text-faint"> / {inr(c.budget)}</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-[13px] text-faint tabular">
                        {s ? inr(Math.round(s)) : ''} <span className="text-plan">Set budget</span>
                      </span>
                    )}
                  </div>
                  {c.budget ? (
                    <>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                        <motion.div className="h-full rounded-full" style={{ background: barColor(p) }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, p * 100)}%` }} />
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-faint tabular">
                        {p > 1 ? `Over by ${inr(Math.round(s - c.budget))}` : `${Math.round(p * 100)}% used · ${inr(Math.round(c.budget - s))} left`}
                      </div>
                    </>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        {quiet > 0 && shown !== rows && (
          <button onClick={() => setAllCats(true)} className="min-h-11 w-full text-[14px] font-medium text-plan">
            {quiet} more categories
          </button>
        )}
        {(allCats || shown === rows) && (
          <button onClick={() => setEditing('new')} className="mt-1 min-h-11 w-full rounded-2xl border border-dashed border-line-strong/60 text-[14px] font-medium text-muted">
            + New category
          </button>
        )}
      </section>

      <FavoritesCard />

      <ModesCard modes={money.modes} onChange={(modes) => setMoney({ modes })} />

      <ImportCard today={today} />

      <CategorySheet
        target={editing}
        onClose={() => setEditing(null)}
        onSave={(c) => {
          const exists = money.categories.some((x) => x.id === c.id);
          setMoney({ categories: exists ? money.categories.map((x) => (x.id === c.id ? c : x)) : [...money.categories, c] });
          setEditing(null);
        }}
        onDelete={(id) => {
          setMoney({ categories: money.categories.filter((x) => x.id !== id) });
          setEditing(null);
        }}
      />
    </div>
  );
}

/** The one number: your budget for the whole month. */
function MonthlyBudget({ value, sumOfCategories, onChange }: { value?: number; sumOfCategories: number; onChange: (v: number | undefined) => void }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState('');
  if (!edit)
    return (
      <button
        onClick={() => {
          setText(value ? String(value) : '');
          setEdit(true);
        }}
        className="mt-3 flex min-h-11 w-full items-center justify-between rounded-2xl bg-surface-2 px-4 text-[14px]"
      >
        <span className="text-muted">Monthly budget</span>
        <span className="font-semibold text-plan tabular">{value ? inr(value) : sumOfCategories ? `${inr(sumOfCategories)} (categories)` : 'Set'}</span>
      </button>
    );
  const save = () => {
    const n = Math.round(Number(text.replace(/[^\d.]/g, '')));
    onChange(n > 0 ? n : undefined);
    setEdit(false);
  };
  return (
    <div className="mt-3 flex gap-2">
      <input
        autoFocus
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/[^\d,]/g, ''))}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        placeholder="e.g. 40,000"
        aria-label="Monthly budget in rupees"
        className="min-w-0 flex-1 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-[16px] tabular outline-none focus:border-line-strong"
      />
      <button onClick={save} className="rounded-2xl bg-plan px-4 text-[14px] font-semibold text-white">
        Save
      </button>
    </div>
  );
}

/** Favourites you can tap from Daily; the monthly ones add themselves. */
function FavoritesCard() {
  const money = useMoney();
  const setMoney = useStore((s) => s.setMoney);
  const favs = money.favorites ?? [];
  if (!favs.length)
    return (
      <p className="px-1 text-[12.5px] text-faint">
        Tip: when adding an expense you repeat often (rent, maid, auto), tap More → ⭐ Favourite. It becomes a one-tap button on Daily.
      </p>
    );
  const cat = (id: string) => money.categories.find((c) => c.id === id);
  return (
    <section className="card px-4 py-3">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">Favourites</h2>
      <ul className="mt-1 flex flex-col divide-y divide-line">
        {favs.map((f) => (
          <li key={f.id} className="flex list-none items-center gap-2.5 py-2">
            <span className="text-[18px]" aria-hidden>
              {cat(f.category)?.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">
                {f.note ?? cat(f.category)?.name} · {inr(f.amount)}
              </span>
              <button
                onClick={() => setMoney({ favorites: favs.map((x) => (x.id === f.id ? { ...x, monthlyDay: x.monthlyDay ? undefined : 1 } : x)) })}
                className="text-[12.5px] text-faint"
              >
                {f.monthlyDay ? `↻ Every month on the ${f.monthlyDay}${f.monthlyDay === 1 ? 'st' : 'th'} · stop` : 'Make it monthly'}
              </button>
            </span>
            <button onClick={() => setMoney({ favorites: favs.filter((x) => x.id !== f.id) })} className="grid size-9 place-items-center text-faint" aria-label="Remove favourite">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ModesCard({ modes, onChange }: { modes: string[]; onChange: (m: string[]) => void }) {
  const [adding, setAdding] = useState('');
  return (
    <section className="card px-4 py-3">
      <div className="text-[13px] font-semibold tracking-wide text-muted uppercase">Paid with</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {modes.map((m) => (
          <span key={m} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-surface-2 pr-1 pl-3 text-[13.5px]">
            {m}
            {modes.length > 1 && (
              <button onClick={() => onChange(modes.filter((x) => x !== m))} className="grid size-7 place-items-center text-faint" aria-label={`Remove ${m}`}>
                ✕
              </button>
            )}
          </span>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = adding.trim();
            if (v && !modes.includes(v)) onChange([...modes, v]);
            setAdding('');
          }}
        >
          <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="+ Add (e.g. HDFC card)" className="min-h-9 w-40 rounded-full bg-surface-2 px-3 text-[13.5px] outline-none placeholder:text-faint" />
        </form>
      </div>
    </section>
  );
}

function CategorySheet({
  target,
  onClose,
  onSave,
  onDelete,
}: {
  target: MoneyCategory | 'new' | null;
  onClose: () => void;
  onSave: (c: MoneyCategory) => void;
  onDelete: (id: string) => void;
}) {
  const c = target && target !== 'new' ? target : null;
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('');
  const [budget, setBudget] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const id = c?.id ?? 'new';
  if (target && key !== id) {
    setKey(id);
    setName(c?.name ?? '');
    setEmoji(c?.emoji ?? '🏷️');
    setBudget(c?.budget ? String(c.budget) : '');
  }
  if (!target && key) setKey(null);
  const b = Math.round(Number(budget.replace(/,/g, '')));
  const field = 'mt-1.5 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3.5 outline-none focus:border-line-strong placeholder:text-faint';
  return (
    <Sheet open={!!target} onClose={onClose}>
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{c ? `${c.emoji} ${c.name}` : 'New category'}</h2>
      <label className="mt-4 block text-[13px] font-medium text-muted">Monthly budget</label>
      <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-line bg-surface-2 px-4">
        <span className="text-[18px] text-muted">₹</span>
        <input value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d,]/g, ''))} inputMode="numeric" placeholder="No budget" className="w-full bg-transparent py-3.5 text-[18px] font-semibold tabular outline-none placeholder:text-faint placeholder:font-normal" />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[1000, 2000, 5000, 10000].map((v) => (
          <button key={v} onClick={() => setBudget(String(v))} className="min-h-9 rounded-full bg-surface-2 px-3 text-[13px] font-medium tabular">
            {inr(v)}
          </button>
        ))}
        {budget && (
          <button onClick={() => setBudget('')} className="min-h-9 rounded-full px-3 text-[13px] font-medium text-faint">
            Remove budget
          </button>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <div className="w-20">
          <label className="block text-[13px] font-medium text-muted">Emoji</label>
          <input value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 4))} className={`${field} text-center text-[20px]`} aria-label="Emoji" />
        </div>
        <div className="flex-1">
          <label className="block text-[13px] font-medium text-muted">Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pets" className={field} />
        </div>
      </div>
      <button
        onClick={() => name.trim() && onSave({ id: c?.id ?? crypto.randomUUID().slice(0, 8), name: name.trim(), emoji: emoji.trim() || '🏷️', budget: b > 0 ? b : undefined })}
        disabled={!name.trim()}
        className="mt-6 w-full rounded-2xl bg-plan py-4 text-[16px] font-semibold text-white disabled:opacity-30"
      >
        Save
      </button>
      {c && c.id !== 'other' && (
        <button onClick={() => onDelete(c.id)} className="mt-2 w-full py-3 text-[14px] font-medium text-faint">
          Remove category (past spends move to Other)
        </button>
      )}
    </Sheet>
  );
}

/** True while you scroll down through the list (the + gets out of the way), false when you scroll back up. */
function useHideOnScroll() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setHidden(y > last && y > 120);
      last = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return hidden;
}

/** Bring in your Money Manager history (its Excel / CSV export). Only expenses, only before you started using Sky. */
function ImportCard({ today }: { today: string }) {
  const expenses = useStore((s) => s.expenses);
  const money = useMoney();
  const showToast = useUI((s) => s.showToast);
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [onlyBefore, setOnlyBefore] = useState(true);
  const [busy, setBusy] = useState(false);
  // The first day you logged anything in Sky (imports stop there, so nothing is counted twice).
  const firstSky = useMemo(() => expenses.filter((e) => e.source !== 'import').map((e) => e.day).sort()[0] ?? today, [expenses, today]);
  const plan = useMemo(
    () => (rows ? planImport(rows, money.categories, onlyBefore ? firstSky : null) : null),
    [rows, money.categories, onlyBefore, firstSky],
  );
  return (
    <section className="card px-4 py-4">
      <h2 className="text-[15px] font-semibold">Bring in your Money Manager history</h2>
      {!plan ? (
        <>
          <p className="mt-0.5 text-[13px] text-muted">In Money Manager: More → Backup → Export to Excel. Then pick that file here.</p>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center rounded-2xl bg-surface-2 text-[14px] font-semibold text-plan">
            {busy ? 'Reading…' : 'Choose file'}
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              hidden
              onChange={async (ev) => {
                const f = ev.target.files?.[0];
                ev.target.value = '';
                if (!f) return;
                setBusy(true);
                try {
                  const r = await readSheet(f);
                  if (!r.length) throw new Error('empty');
                  setRows(r);
                } catch {
                  showToast("Couldn't read that file. Use the Excel export from Money Manager.", { tone: 'miss' });
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
        </>
      ) : (
        <>
          <p className="mt-1 text-[14px]">
            <b className="tabular">{plan.expenses.length.toLocaleString('en-IN')}</b> expenses · <b className="tabular">{inr(plan.total)}</b>
            {plan.from && (
              <span className="text-muted">
                {' '}
                · {formatDay(plan.from, { month: 'short', year: 'numeric' })} – {formatDay(plan.to!, { month: 'short', year: 'numeric' })}
              </span>
            )}
          </p>
          {plan.newCategories.length > 0 && (
            <p className="mt-1 text-[12.5px] text-muted">New categories: {plan.newCategories.map((c) => `${c.emoji} ${c.name}`).join(', ')}</p>
          )}
          <p className="text-[12.5px] text-faint">{plan.skipped} rows skipped (income, transfers{onlyBefore ? ', or from your Sky days' : ''}).</p>
          <label className="mt-2 flex items-center justify-between gap-3 text-[13.5px]">
            <span>Only before {formatDay(firstSky, { day: 'numeric', month: 'short' })}, when you started Sky (no double counting)</span>
            <input type="checkbox" checked={onlyBefore} onChange={(e) => setOnlyBefore(e.target.checked)} className="size-5 accent-[var(--plan)]" />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button onClick={() => setRows(null)} className="min-h-11 rounded-2xl bg-surface-2 text-[14px] font-semibold">
              Cancel
            </button>
            <button
              disabled={!plan.expenses.length}
              onClick={() => {
                const st = useStore.getState();
                if (plan.newCategories.length) st.setMoney({ categories: [...money.categories, ...plan.newCategories] });
                const n = st.addExpenses(plan.expenses);
                setRows(null);
                showToast(n ? `Imported ${n.toLocaleString('en-IN')} expenses ✓` : 'Already imported ✓', { tone: 'plan' });
              }}
              className="min-h-11 rounded-2xl bg-plan text-[14px] font-semibold text-white disabled:opacity-30"
            >
              Import
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** The month as a calendar: how much went out each day (darker = more). */
function SpendCalendar({ expenses, month, today }: { expenses: Expense[]; month: string; today: string }) {
  const byDay = new Map<string, number>();
  for (const e of expenses) if (monthOf(e.day) === month) byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.amount);
  const max = Math.max(1, ...byDay.values());
  const first = new Date(`${month}-01T12:00:00`);
  const lead = (first.getDay() + 6) % 7; // weeks start Monday
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));
  return (
    <section className="card px-3 py-4">
      <h2 className="px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">By day</h2>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="text-[11px] text-faint">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: daysIn }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, '0')}`;
          const n = byDay.get(day) ?? 0;
          const future = day > today;
          return (
            <div
              key={day}
              className={`flex aspect-square flex-col items-center justify-center rounded-lg ${day === today ? 'ring-1 ring-plan' : ''}`}
              style={{ background: n ? `color-mix(in srgb, var(--plan) ${Math.round(12 + (n / max) * 60)}%, transparent)` : 'var(--surface-2)', opacity: future ? 0.35 : 1 }}
            >
              <span className="text-[11px] leading-none text-muted">{i + 1}</span>
              {n > 0 && <span className="mt-0.5 text-[10.5px] leading-none font-semibold tabular">{short(n)}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
