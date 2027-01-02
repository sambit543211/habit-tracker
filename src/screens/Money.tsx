import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore, useUI } from '../store';
import { addDays, formatDay } from '../lib/date';
import { CAT_COLORS, incomeCat, incomeIn, isIncome, byCategory, counted, dueRepeats, inr, merchantKey, monthBudget, monthLabel, monthOf, moneyOf, samePaymentPairs, shiftMonth, spentByDay, sum } from '../lib/money';
import { CategoryPicker, emojiFor } from '../components/CategoryPicker';
import { SPEND_WORDS, parseBankSms } from '../lib/intent';
import type { Expense, MoneyCategory } from '../types';
import { Sheet } from '../components/Sheet';
import { haptic } from '../lib/feedback';

const useMoney = () => moneyOf(useStore((s) => s.profile.money));
/** "Mr RANJEET KUMAR" → "Mr Ranjeet Kumar" (bank SMS names often come in capitals) */
const niceName = (s: string) =>
  // Only when the name is shouted in capitals ("MANAS SUBHASH"); a lone acronym like "MMRDA" stays.
  (s.match(/\b[A-Z]{2,}\b/g) ?? []).length >= 2 ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s;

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


/** Money Manager style: three numbers in one flat strip. */
function SummaryBar({ expenses, month, today, budget, income = 0 }: { expenses: Expense[]; month: string; today: string; budget: number; income?: number }) {
  const setTab = useUI((s) => s.setTab);
  const spent = sum(expenses.filter((e) => monthOf(e.day) === month));
  const isNow = month === monthOf(today);
  const daysIn = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  // Days you've actually been tracking this month: someone who starts on the 15th shouldn't have their average split over 15 days.
  const firstDay = expenses.reduce((m, e) => (e.day < m ? e.day : m), today);
  const startDay = monthOf(firstDay) === month ? Number(firstDay.slice(8)) : 1;
  const daysSoFar = isNow ? Math.max(1, Number(today.slice(8)) - startDay + 1) : daysIn;
  const left = Math.round((budget - spent) * 100) / 100;
  const used = budget ? spent / budget : 0;
  const ahead = isNow && budget > 0 && used > Number(today.slice(8)) / daysIn + 0.05;
  const balance = Math.round((income - spent) * 100) / 100;
  // Once you log money coming in, the strip reads like a wallet: in, out, what's left.
  const cols: [string, string, string | undefined, (() => void)?][] = income > 0
    ? [
        ['Income', inr(income), '#38bdf8'],
        ['Spent', inr(spent), spent > 0 ? 'var(--miss)' : undefined],
        ['Balance', `${balance < 0 ? '−' : ''}${inr(Math.abs(balance))}`, balance < 0 ? 'var(--miss)' : 'var(--habit)'],
      ]
    : budget
    ? [
        ['Spent', inr(spent), spent > 0 ? 'var(--miss)' : undefined],
        ['Budget', inr(budget), 'var(--plan)', () => setTab('budget')],
        [left < 0 ? 'Over' : 'Left', inr(Math.abs(left)), left < 0 ? 'var(--miss)' : ahead ? 'var(--part)' : 'var(--habit)'],
      ]
    : [
        ['Spent', inr(spent), spent > 0 ? 'var(--miss)' : undefined],
        [isNow ? 'Today' : 'Days', isNow ? inr(sum(expenses.filter((e) => e.day === today))) : String(daysIn), undefined],
        ['Per day', inr(Math.round(spent / Math.max(1, daysSoFar))), undefined],
      ];
  return (
    <section className="overflow-hidden rounded-2xl bg-surface">
      <div className="grid grid-cols-3 divide-x divide-line py-2.5 text-center">
        {cols.map(([label, value, color, onClick]) => (
          <button key={label} onClick={onClick} disabled={!onClick} className="min-w-0 px-1 disabled:cursor-default">
            <div className="text-[12px] text-muted">{label}</div>
            <div className="truncate text-[16px] font-semibold tabular" style={{ color }}>
              {value}
            </div>
          </button>
        ))}
      </div>
      {budget > 0 && (
        <div className="h-1 bg-surface-2">
          <motion.div className="h-full" style={{ background: left < 0 ? 'var(--miss)' : ahead ? 'var(--part)' : 'var(--habit)' }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, used * 100)}%` }} />
        </div>
      )}
    </section>
  );
}

type MoneyView = 'daily' | 'calendar' | 'monthly';
/** Daily | Calendar | Monthly, underlined like Money Manager. */
function ViewTabs({ view, setView }: { view: MoneyView; setView: (v: MoneyView) => void }) {
  return (
    <div className="flex border-b border-line" role="tablist" aria-label="View">
      {(['daily', 'calendar', 'monthly'] as const).map((v) => (
        <button
          key={v}
          role="tab"
          aria-selected={view === v}
          onClick={() => setView(v)}
          className={`relative min-h-10 flex-1 text-[14px] font-medium capitalize ${view === v ? 'text-text' : 'text-muted'}`}
        >
          {v}
          {view === v && <motion.span layoutId="money-view" className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-miss" />}
        </button>
      ))}
    </div>
  );
}

const WEEKDAY_TONE = (day: string) => {
  const w = new Date(`${day}T12:00:00`).getDay();
  return w === 0 ? 'bg-miss/15 text-miss' : w === 6 ? 'bg-sky-500/15 text-sky-500' : 'bg-surface-2 text-muted';
};

/** One day, Money Manager style: big date, weekday tag, total; then one flat line per spend. */
function DayGroup({ day, list, today, cat, onOpen }: { day: string; list: Expense[]; today: string; cat: (id?: string) => MoneyCategory | undefined; onOpen: (id: string) => void }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <span className="text-[22px] leading-none font-bold tabular">{Number(day.slice(8))}</span>
        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${WEEKDAY_TONE(day)}`}>{formatDay(day, { weekday: 'short' })}</span>
        {day === today && <span className="text-[12px] font-medium text-plan">Today</span>}
        <span className="ml-auto flex items-baseline gap-3 tabular">
          {list.some(isIncome) && <span className="text-[14px] font-semibold text-sky-400">+{inr(sum(list.filter(isIncome)))}</span>}
          <span className="text-[15px] font-semibold text-miss">{inr(sum(list.filter((e) => !e.excluded)))}</span>
        </span>
      </div>
      <ul className="divide-y divide-line">
        {list.map((e) => {
          const inc = isIncome(e);
          const c = inc ? incomeCat(e.category) : cat(e.category);
          return (
            <li key={e.id} className="list-none">
              <button onClick={() => onOpen(e.id)} className={`flex min-h-12 w-full items-center gap-2 px-4 text-left ${e.excluded && !inc ? 'opacity-45' : ''}`}>
                <span className="flex w-[7.2rem] shrink-0 items-center gap-1.5 text-[13px] text-muted">
                  <span className="text-[16px]" aria-hidden>
                    {c?.emoji ?? '❓'}
                  </span>
                  <span className="truncate">{c?.name ?? (e.category ? 'Other' : 'Not sorted')}</span>
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px]">
                  {e.note ?? (e.payee ? niceName(e.payee) : '')}
                  <span className="text-faint">
                    {e.note ?? e.payee ? ' · ' : ''}
                    {e.mode ?? ''}
                    {e.source === 'sms' ? ' 📩' : e.source === 'voice' ? ' 🎙' : ''}
                    {e.receipt ? ' 📎' : ''}
                  </span>
                </span>
                <span className={`shrink-0 text-right text-[15px] font-semibold tabular ${inc ? 'text-sky-400' : e.excluded ? 'text-muted line-through' : 'text-miss'}`}>{inc ? '+' : ''}{inr(e.amount)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The month as a calendar: each day's total in its square; tap a day to see what went out. */
function CalendarView({ expenses, month, today, cat, onOpen }: { expenses: Expense[]; month: string; today: string; cat: (id?: string) => MoneyCategory | undefined; onOpen: (id: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const counting = expenses.filter((e) => monthOf(e.day) === month && e.category && !e.excluded);
  const byDay = new Map<string, number>();
  for (const e of counting) byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.amount);
  const first = new Date(`${month}-01T12:00:00`);
  const lead = first.getDay(); // Sunday first, like the calendar on your phone
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((lead + daysIn) / 7) * 7;
  const short = (n: number) => (n >= 100000 ? `${(n / 100000).toFixed(1)}L` : n >= 10000 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString('en-IN'));
  const sel = picked && monthOf(picked) === month ? picked : null;
  const selList = sel ? expenses.filter((e) => e.day === sel && (e.category || e.excluded)).sort((a, b) => b.at - a.at) : [];
  return (
    <>
      <section className="overflow-hidden rounded-2xl bg-surface">
        <div className="grid grid-cols-7 border-b border-line py-1.5 text-center text-[11.5px] font-medium">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
            <span key={d} className={i === 0 ? 'text-miss' : i === 6 ? 'text-sky-500' : 'text-muted'}>
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-line">
          {Array.from({ length: cells }, (_, i) => {
            const n = i - lead + 1;
            if (n < 1 || n > daysIn) return <span key={i} className="min-h-14 bg-surface" />;
            const day = `${month}-${String(n).padStart(2, '0')}`;
            const amt = byDay.get(day) ?? 0;
            const w = i % 7;
            return (
              <button
                key={i}
                onClick={() => setPicked(sel === day ? null : day)}
                aria-label={`${formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${inr(amt)}`}
                className={`flex min-h-14 flex-col justify-between p-1 text-left ${sel === day ? 'bg-plan/15' : 'bg-surface'} ${day > today ? 'opacity-40' : ''}`}
              >
                <span className={`text-[12px] tabular ${day === today ? 'grid size-5 place-items-center rounded-full bg-plan font-semibold text-white' : w === 0 ? 'text-miss' : w === 6 ? 'text-sky-500' : 'text-muted'}`}>{n}</span>
                {amt > 0 && <span className="self-end text-[10.5px] font-semibold text-miss tabular">{short(amt)}</span>}
              </button>
            );
          })}
        </div>
      </section>
      {sel ? (
        selList.length ? (
          <DayGroup day={sel} list={selList} today={today} cat={cat} onOpen={onOpen} />
        ) : (
          <p className="py-3 text-center text-[13.5px] text-muted">Nothing spent on {formatDay(sel, { weekday: 'short', day: 'numeric', month: 'short' })}.</p>
        )
      ) : (
        <p className="text-center text-[12.5px] text-faint">Tap a day to see what went out.</p>
      )}
    </>
  );
}

/** The year by month; the open month splits into weeks (Mon–Sun). */
function MonthlyView({ expenses, month, setMonth, today }: { expenses: Expense[]; month: string; setMonth: (m: string) => void; today: string }) {
  const year = month.slice(0, 4);
  const counting = expenses.filter((e) => e.category && !e.excluded);
  const last = year === today.slice(0, 4) ? Number(today.slice(5, 7)) : 12;
  const months = Array.from({ length: last }, (_, i) => `${year}-${String(last - i).padStart(2, '0')}`);
  const yearTotal = sum(counting.filter((e) => e.day.startsWith(year)));
  const weeksOf = (m: string) => {
    const daysIn = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
    const out: { from: string; to: string }[] = [];
    let d = new Date(`${m}-01T12:00:00`);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
    const end = `${m}-${String(daysIn).padStart(2, '0')}`;
    while (d.toISOString().slice(0, 10) <= end) {
      const from = d.toISOString().slice(0, 10);
      const to = addDays(from, 6);
      out.push({ from, to });
      d = new Date(`${addDays(from, 7)}T12:00:00`);
    }
    return out.reverse();
  };
  const dm = (k: string) => `${k.slice(8)}/${k.slice(5, 7)}`;
  return (
    <section className="overflow-hidden rounded-2xl bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-[14px] font-semibold">{year}</span>
        <span className="text-[14px] font-semibold text-miss tabular">{inr(yearTotal)}</span>
      </div>
      <ul className="divide-y divide-line">
        {months.map((m) => {
          const total = sum(counting.filter((e) => monthOf(e.day) === m));
          const open = m === month;
          return (
            <li key={m} className="list-none">
              <button onClick={() => setMonth(m)} className="flex min-h-14 w-full items-center px-4 text-left" aria-expanded={open}>
                <span className="flex-1">
                  <span className="block text-[15px] font-semibold">{monthLabel(m).split(' ')[0]}</span>
                  <span className="block text-[12px] text-faint">{dm(`${m}-01`)} ~ {dm(`${m}-${new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()}`)}</span>
                </span>
                <span className={`text-[15px] font-semibold tabular ${total ? 'text-miss' : 'text-faint'}`}>{inr(total)}</span>
              </button>
              {open && (
                <ul className="bg-surface-2/50">
                  {weeksOf(m).filter(({ from }) => from <= today).map(({ from, to }) => {
                    const wk = sum(counting.filter((e) => e.day >= from && e.day <= to && monthOf(e.day) === m));
                    const now = today >= from && today <= to;
                    return (
                      <li key={from} className={`flex min-h-11 list-none items-center px-4 pl-8 text-[13.5px] ${now ? 'bg-miss/10' : ''}`}>
                        <span className="flex-1 tabular">
                          {dm(from)} ~ {dm(to)}
                          {now && <span className="ml-2 text-[11.5px] font-semibold text-miss">this week</span>}
                        </span>
                        <span className={`font-medium tabular ${wk ? 'text-miss' : 'text-faint'}`}>{inr(wk)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------- Daily ----------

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
  const [view, setView] = useState<MoneyView>('daily');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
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
  // Search looks across every month: "what did I pay the plumber in October?"
  const q = query.trim().toLowerCase();
  const matches = (e: Expense) =>
    !q ||
    [e.note, e.payee && niceName(e.payee), cat(e.category)?.name, String(e.amount), e.mode].some((t) => t && t.toLowerCase().includes(q));
  const listed = expenses.filter(
    (e) => (q ? true : monthOf(e.day) === month) && (e.category || e.excluded) && (show === 'all' || (show === 'bank' ? e.source === 'sms' : e.source !== 'sms')) && matches(e),
  );
  // To sort follows the month you're looking at: January's payments in January, December's under December.
  const unsorted = expenses.filter((e) => !e.category && !e.excluded);
  const toSort = unsorted.filter((e) => monthOf(e.day) === month).sort((a, b) => b.at - a.at);
  const olderMonth = [...new Set(unsorted.map((e) => monthOf(e.day)).filter((m) => m < month))].sort().pop();
  const olderCount = olderMonth ? unsorted.filter((e) => monthOf(e.day) === olderMonth).length : 0;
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
  const [sortAll, setSortAll] = useState(false);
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
      <ViewTabs view={view} setView={setView} />
      <SummaryBar expenses={counted(expenses)} month={month} today={today} budget={monthBudget(money)} income={incomeIn(expenses, month)} />

      {/* Favourites: one tap adds today's entry */}
      {view === 'daily' && month === monthOf(today) && (money.favorites?.length ?? 0) > 0 && (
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

      {/* To sort: one line per payment — amount, who, and one tap to file it */}
      {view === 'daily' && toSort.length > 0 && (
        <section className="card border-gold/40 px-4 pt-3 pb-1.5">
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] font-semibold tracking-wide text-gold uppercase">To sort · {toSort.length}</span>
            <span className="text-[12px] text-faint">Tap to pick what it was</span>
          </div>
          <ul className="mt-1 flex flex-col divide-y divide-line">
            {(sortAll ? toSort : toSort.slice(0, 4)).map((e) => {
              const hint = suggest(e)[0];
              const known = !!money.merchants[merchantKey(e.payee ?? e.note)];
              return (
                <li key={e.id} className="flex min-h-12 list-none items-center gap-2.5">
                  <button onClick={() => setPicking(e)} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 text-left">
                    <span className="shrink-0 text-[15px] font-semibold tabular">{inr(e.amount)}</span>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-muted">
                      {niceName(e.payee ?? e.note ?? 'Bank payment')}
                      <span className="text-faint"> · {formatDay(e.day, { day: 'numeric', month: 'short' })}</span>
                    </span>
                  </button>
                  {known && hint ? (
                    <button onClick={() => sortInto(e, hint)} className="min-h-9 shrink-0 rounded-full bg-surface-2 px-3 text-[13px] font-medium" aria-label={`File as ${hint.name}`}>
                      {hint.emoji} {hint.name.split(/[ /&]/)[0]} ✓
                    </button>
                  ) : (
                    <button onClick={() => setPicking(e)} className="min-h-9 shrink-0 rounded-full border border-line px-3 text-[13px] font-semibold text-plan">
                      Choose ▾
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {toSort.length > 4 && (
            <button onClick={() => setSortAll((v) => !v)} className="min-h-10 w-full text-[13px] font-medium text-plan">
              {sortAll ? 'Show fewer' : `${toSort.length - 4} more`}
            </button>
          )}
        </section>
      )}
      {/* Older months still have payments to sort: one quiet link to go there */}
      {view === 'daily' && olderMonth && olderCount > 0 && (
        <button onClick={() => setMonth(olderMonth)} className="-mt-1 min-h-9 self-start text-[13px] font-medium text-gold">
          {olderCount} more to sort in {monthLabel(olderMonth).split(' ')[0]} →
        </button>
      )}
      <CategoryPicker
        open={!!picking}
        title={picking ? `${inr(picking.amount)}${picking.payee ? ` · ${niceName(picking.payee)}` : ''}` : ''}
        categories={top}
        onClose={() => setPicking(null)}
        onPick={(c) => {
          if (picking) sortInto(picking, c);
          setPicking(null);
        }}
        onSkip={() => {
          if (picking) updateExpense(picking.id, { excluded: true });
          setPicking(null);
        }}
      />

      {/* Same payment logged twice? One compact row: what, and two small answers */}
      {(view === 'daily' ? pairs.slice(0, 1) : []).map(({ mine, bank }) => (
        <section key={`${mine.id}|${bank.id}`} className="card border-plan/40 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block text-[14px] font-medium">
                <span className="tabular">{inr(bank.amount)}</span> logged twice?{pairs.length > 1 && <span className="text-faint font-normal"> · 1 of {pairs.length}</span>}
              </span>
              <span className="block truncate text-[12.5px] text-muted">
                {cat(mine.category)?.name ?? 'To sort'} · {bank.payee ? niceName(bank.payee) : 'bank'} · {formatDay(bank.day, { day: 'numeric', month: 'short' })}
              </span>
            </span>
            <button onClick={() => merge(mine, bank)} className="min-h-9 shrink-0 rounded-full bg-plan px-3 text-[13px] font-semibold text-white" aria-label="Same payment, keep one">
              Same
            </button>
            <button onClick={() => notSame(`${mine.id}|${bank.id}`)} className="min-h-9 shrink-0 rounded-full bg-surface-2 px-3 text-[13px] font-semibold" aria-label="Different payments, both count">
              Both
            </button>
          </div>
        </section>
      ))}

      {view === 'calendar' && <CalendarView expenses={expenses} month={month} today={today} cat={cat} onOpen={openExpense} />}
      {view === 'monthly' && <MonthlyView expenses={expenses} month={month} setMonth={setMonth} today={today} />}

      {view === 'daily' && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1 rounded-full bg-surface-2 p-0.5" role="radiogroup" aria-label="Show">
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
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                setSearching((v) => !v);
                setQuery('');
              }}
              aria-label={searching ? 'Close search' : 'Search spends'}
              aria-pressed={searching}
              className={`grid size-8 place-items-center rounded-full text-[14px] ${searching ? 'bg-plan text-white' : 'bg-surface-2'}`}
            >
              {searching ? '✕' : '🔍'}
            </button>
            <PasteSms today={today} />
          </div>
        </div>
      )}
      {view === 'daily' && searching && (
        <div>
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search note, shop, category or amount"
            aria-label="Search spends"
            className="min-h-11 w-full rounded-2xl border border-line bg-surface px-4 text-[15px] outline-none focus:border-plan"
          />
          {q && (
            <p className="mt-1.5 px-1 text-[12.5px] text-muted">
              {listed.length ? `${listed.length} found across all months · ${inr(sum(listed.filter((e) => !e.excluded)))}` : 'Nothing matches that yet.'}
            </p>
          )}
        </div>
      )}

      {view === 'daily' &&
        (days.length === 0 && !q ? (
          <div className="rounded-[20px] border border-dashed border-line-strong/50 px-5 py-8 text-center">
            <div className="text-[15px] font-medium">No spends logged{month === monthOf(today) ? ' yet' : ''}</div>
            <p className="mt-1 text-[13.5px] text-muted">Tap + or say “Hey Siri, Sky — 25 rupees groceries”.</p>
          </div>
        ) : (
          days.map(([day, list]) => <DayGroup key={day} day={day} list={list} today={today} cat={cat} onOpen={openExpense} />)
        ))}
    </div>
  );
}

// ---------- Stats ----------

const trimLabel = (t: string) => (t.length > 9 ? `${t.slice(0, 8)}…` : t);

/** Spend by category: a ring with each slice's name and share pointing at it (slices under 4% stay unlabelled). */
function Donut({ parts }: { parts: { value: number; color: string; label?: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const W = 360;
  const H = 230;
  const cx = W / 2;
  const cy = H / 2;
  const r = 60;
  const C = 2 * Math.PI * r;
  let offset = 0;
  // Leader lines: slice middle → elbow just outside the ring → a short run to the label. Labels on a side are spaced so they never overlap.
  type L = { x: number; y: number; ex: number; ey: number; side: 1 | -1; ly: number; text: string; pct: number; color: string };
  const labels: L[] = [];
  let acc = 0;
  for (const p of parts) {
    const frac = total ? p.value / total : 0;
    const mid = (acc + frac / 2) * 2 * Math.PI - Math.PI / 2;
    acc += frac;
    if (!p.label || frac < 0.04) continue;
    const side = Math.cos(mid) >= 0 ? 1 : -1;
    labels.push({ x: cx + Math.cos(mid) * (r + 13), y: cy + Math.sin(mid) * (r + 13), ex: cx + Math.cos(mid) * (r + 26), ey: cy + Math.sin(mid) * (r + 26), side, ly: cy + Math.sin(mid) * (r + 26), text: p.label, pct: Math.round(frac * 100), color: p.color });
  }
  for (const side of [1, -1] as const) {
    const xs = labels.filter((l) => l.side === side).sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < xs.length; i++) xs[i].ly = Math.max(xs[i].ly, xs[i - 1].ly + 30);
    const over = xs.length ? xs[xs.length - 1].ly - (H - 16) : 0;
    if (over > 0) for (const l of xs) l.ly -= over;
    for (const l of xs) l.ly = Math.max(14, l.ly);
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-[360px]" aria-hidden>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--surface-2)" strokeWidth="26" />
      {total > 0 &&
        parts.map((p, i) => {
          const len = (p.value / total) * C;
          const el = (
            <motion.circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth="26"
              strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cy})`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.04 }}
            />
          );
          offset += len;
          return el;
        })}
      {labels.map((l, i) => {
        const endX = cx + l.side * (r + 36);
        return (
          <motion.g key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 + i * 0.04 }}>
            <polyline points={`${l.x},${l.y} ${l.ex},${l.ly} ${endX},${l.ly}`} fill="none" stroke={l.color} strokeWidth="1.2" opacity="0.8" />
            <text x={endX + l.side * 4} y={l.ly - 2} textAnchor={l.side === 1 ? 'start' : 'end'} className="fill-[var(--text)] text-[11.5px] font-semibold">
              {l.text}
            </text>
            <text x={endX + l.side * 4} y={l.ly + 11} textAnchor={l.side === 1 ? 'start' : 'end'} className="fill-[var(--muted)] text-[11px] tabular">
              {l.pct}%
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}

export function MoneyStats({ today }: { today: string }) {
  const all = useStore((s) => s.expenses);
  const expenses = counted(all);
  const money = useMoney();
  const openExpense = useUI((s) => s.openExpense);
  const [month, setMonth] = useState(monthOf(today));
  const [open, setOpen] = useState<string | null>(null);
  const earned = incomeIn(all, month);
  const rows = byCategory(expenses, month);
  const last = new Map(byCategory(expenses, shiftMonth(month, -1)).map((r) => [r.id, r.amount]));
  const total = sum(expenses.filter((e) => monthOf(e.day) === month));
  const colorOf = (id: string) => CAT_COLORS[Math.max(0, money.categories.findIndex((c) => c.id === id)) % CAT_COLORS.length];

  return (
    <div className="flex flex-col gap-3">
      <MonthSwitch month={month} setMonth={setMonth} today={today} />
      <section className="card px-4 py-4">
        <div className="relative">
          <Donut parts={rows.map((r) => { const c = money.categories.find((x) => x.id === r.id); return { value: r.amount, color: colorOf(r.id), label: c ? `${c.emoji} ${trimLabel(c.name.split(/[ /&]/)[0])}` : 'Other' }; })} />
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="text-[12px] text-muted">Spent</div>
              <div className="text-[20px] font-bold tabular">{inr(Math.round(total))}</div>
            </div>
          </div>
        </div>
        <Pace expenses={expenses} month={month} today={today} />
        {earned > 0 && (
          <p className="mt-2 text-center text-[13px] text-muted tabular">
            In <b className="font-semibold text-sky-400">{inr(earned)}</b> · Out <b className="font-semibold text-miss">{inr(Math.round(total))}</b> · Kept{' '}
            <b className={`font-semibold ${earned - total < 0 ? 'text-miss' : 'text-habit'}`}>{inr(Math.round(earned - total))}</b>
          </p>
        )}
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
                      {prev > 0 && Math.abs(r.amount - prev) >= 100 && (
                        <span className={`block text-[12px] ${r.amount > prev * 1.25 ? 'text-miss' : r.amount < prev ? 'text-habit' : 'text-faint'}`}>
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
          <p className="text-[13.5px] text-muted">Set one number for the month — Spends then shows what's left.</p>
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
                      <span className="shrink-0 text-[13px] text-muted tabular">
                        {s ? inr(Math.round(s)) : ''} <span className="text-faint">›</span>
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

      <ExportCard />

      <CategorySheet
        target={editing}
        onClose={() => setEditing(null)}
        onSave={(c) => {
          const exists = money.categories.some((x) => x.id === c.id);
          const rest = money.categories.filter((x) => x.id !== 'other');
          const other = money.categories.filter((x) => x.id === 'other');
          setMoney({ categories: exists ? money.categories.map((x) => (x.id === c.id ? c : x)) : [...rest, c, ...other] });
          setEditing(null);
        }}
        onDelete={(id) => {
          // A built-in one stays removed (it isn't added back as a new default).
          setMoney({ categories: money.categories.filter((x) => x.id !== id), hidden: [...new Set([...(money.hidden ?? []), id])] });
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
  if (!favs.length) return null;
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
          <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="+ Add a mode" className="min-h-9 w-36 rounded-full bg-surface-2 px-3 text-[13.5px] outline-none placeholder:text-faint" />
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
  const [words, setWords] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const id = c?.id ?? 'new';
  if (target && key !== id) {
    setKey(id);
    setName(c?.name ?? '');
    setEmoji(c?.emoji ?? '🏷️');
    setBudget(c?.budget ? String(c.budget) : '');
    setWords((c?.words ?? []).join(', '));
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
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!c && (!emoji || emoji === '🏷️' || emoji === emojiFor(name))) setEmoji(emojiFor(e.target.value));
            }}
            placeholder="e.g. Pets"
            className={field}
          />
        </div>
      </div>
      <label className="mt-4 block text-[13px] font-medium text-muted">Words that mean this</label>
      <input value={words} onChange={(e) => setWords(e.target.value)} placeholder={c && SPEND_WORDS[c.id] ? 'Add your own, comma-separated' : 'e.g. dog food, vet, pet shop'} className={field} />
      <p className="mt-1.5 text-[12px] text-faint">
        Say or type any of these (“200 {(words.split(',')[0] || name || 'vet').trim().toLowerCase()}”) and Sky files it here.
        {c && SPEND_WORDS[c.id] ? ` Already understands: ${SPEND_WORDS[c.id].slice(0, 8).join(', ')}…` : ''}
      </p>
      <button
        onClick={() =>
          name.trim() &&
          onSave({
            id: c?.id ?? `c-${crypto.randomUUID().slice(0, 8)}`,
            name: name.trim(),
            emoji: emoji.trim() || '🏷️',
            budget: b > 0 ? b : undefined,
            words: words.split(/[,;\n]+/).map((w) => w.trim().toLowerCase()).filter(Boolean).slice(0, 20) || undefined,
          })
        }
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

/** Your spends as a CSV file (opens in Excel / Google Sheets), for taxes, a CA, or just a backup. */
function ExportCard() {
  const expenses = useStore((s) => s.expenses);
  const money = useMoney();
  const download = () => {
    const cell = (v: unknown) => {
      const t = v === undefined || v === null ? '' : String(v);
      // Quote everything; a leading = + - @ would be read as a formula by spreadsheets.
      return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
    };
    const rows = [...expenses]
      .filter((e) => e.category || e.excluded)
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at))
      .map((e) => [e.day, e.amount, money.categories.find((c) => c.id === e.category)?.name ?? '', e.note ?? '', e.payee ?? '', e.mode ?? '', e.source === 'sms' ? 'Bank SMS' : 'You', e.excluded ? 'No' : 'Yes']);
    const csv = [['Date', 'Amount', 'Category', 'Note', 'Paid to', 'Mode', 'Logged by', 'Counts'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `spends-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="card px-4 py-4">
      <div className="text-[15px] font-semibold">⬇ Download your spends</div>
      <p className="mt-0.5 text-[12.5px] text-muted">Every spend as a spreadsheet file. Opens in Excel or Google Sheets.</p>
      <button onClick={download} disabled={!expenses.length} className="mt-3 min-h-11 w-full rounded-2xl bg-surface-2 text-[14px] font-semibold disabled:opacity-50">
        Download CSV
      </button>
    </section>
  );
}
