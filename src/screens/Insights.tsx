import { motion } from 'framer-motion';
import { useState } from 'react';
import { useData } from '../lib/useData';
import { dayStats, habitsOn, plansOn, reasonCounts, weekdayAverages } from '../lib/score';
import { addDays, formatDay, fromKey, range, WEEKDAYS } from '../lib/date';
import { REASONS } from '../lib/reasons';
import { HabitHistorySheet } from '../components/HabitHistorySheet';
import type { Habit } from '../types';
import { weekStart } from '../lib/time';
import { AnimatedNumber } from '../components/Ring';
import { HabitGrid } from '../components/HabitGrid';
import { RecapCard } from '../components/RecapCard';
import { lastWeekRecap } from '../lib/game';


export function Insights({ today }: { today: string }) {
  const data = useData();
  const { startDay } = data;
  const recap = lastWeekRecap(data, today);

  const [history, setHistory] = useState<Habit | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [view, setView] = useState<'overview' | 'calendar' | 'monthly'>('overview');
  const [month, setMonth] = useState(today.slice(0, 7));
  const scoreOf = (d: string) => (startDay && d >= startDay && d <= today ? dayStats(data, d).score : null);

  // This week's finished days (Mon → yesterday) vs last week (Mon → Sun): comparing to your past self.
  // Today is excluded while it's still in progress — otherwise mornings always look like a dip.
  const avgOf = (from: string, to: string) => {
    const xs = range(from, to).map((d) => dayStats(data, d).score).filter((s): s is number => s !== null);
    return xs.length ? { avg: xs.reduce((a, b) => a + b, 0) / xs.length, days: xs.length } : null;
  };
  const thisMon = weekStart(today);
  const thisWeek = today > thisMon ? avgOf(thisMon, addDays(today, -1)) : null;
  const lastWeek = avgOf(addDays(thisMon, -7), addDays(thisMon, -1));

  const from30 = addDays(today, -30);
  const reasons = reasonCounts(data, from30, today);
  const reasonTotal = Object.values(reasons).reduce((a, b) => a + b, 0);
  const weekdayAvg = weekdayAverages(data, from30, addDays(today, -1));

  const insight = buildInsight(reasons, reasonTotal, weekdayAvg);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">Insights</h1>

      {(!startDay || startDay > addDays(today, -3)) && (
        <section className="card px-5 py-6 text-center">
          <div className="text-[34px]" aria-hidden>📈</div>
          <h2 className="mt-1 text-[18px] font-semibold">Your patterns start here</h2>
          <p className="mx-auto mt-1 max-w-xs text-[14px] text-muted">
            {startDay && startDay > today
              ? `Tracking starts ${formatDay(startDay, { weekday: 'long' })}. After a few days you'll see which habits stick and which slip.`
              : "After 3 finished days you'll see which habits stick and which slip."}
          </p>
        </section>
      )}

      {/* Money Manager style: the month, three views, three numbers */}
      <div className="flex items-center justify-between">
        <button onClick={() => setMonth(shiftM(month, -1))} className="grid size-11 place-items-center rounded-full text-[22px] text-muted" aria-label="Previous month">
          ‹
        </button>
        <span className="text-[16px] font-semibold">{formatDay(`${month}-01`, { month: 'short', year: 'numeric' })}</span>
        <button onClick={() => setMonth(shiftM(month, 1))} disabled={month >= today.slice(0, 7)} className="grid size-11 place-items-center rounded-full text-[22px] text-muted disabled:opacity-20" aria-label="Next month">
          ›
        </button>
      </div>
      <div className="-mt-3 flex border-b border-line" role="tablist" aria-label="View">
        {(['overview', 'calendar', 'monthly'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`relative min-h-10 flex-1 text-[14px] font-medium capitalize ${view === v ? 'text-text' : 'text-muted'}`}>
            {v}
            {view === v && <motion.span layoutId="insights-view" className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-habit" />}
          </button>
        ))}
      </div>
      <MonthStrip data={data} month={month} today={today} startDay={startDay} />

      {view === 'calendar' && <ScoreCalendar data={data} month={month} today={today} scoreOf={scoreOf} />}
      {view === 'monthly' && <ScoreMonthly month={month} setMonth={setMonth} today={today} scoreOf={scoreOf} />}

      {view === 'overview' && (
        <>
      <WeekCompare thisWeek={thisWeek} lastWeek={lastWeek} />

      {/* Last week's recap matters at the start of a week; later it moves behind "More insights". */}
      {recap && (showMore || [1, 2].includes(new Date(`${today}T12:00:00`).getDay())) && <RecapCard recap={recap} />}

      <HabitHistorySheet habit={history} today={today} onClose={() => setHistory(null)} />
      <HabitGrid data={data} today={today} onOpen={setHistory} />

      <button
        onClick={() => setShowMore((v) => !v)}
        aria-expanded={showMore}
        className="min-h-12 rounded-2xl border border-line bg-surface text-[14px] font-semibold text-muted"
      >
        {showMore ? 'Hide details' : 'More insights — why you miss'}
      </button>
      {showMore && (
        <>
        {insight && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-[20px] border border-plan/30 bg-plan/10 px-4 py-3.5 text-[14px] leading-relaxed">
            <span className="font-semibold text-plan">Insight · </span>
            <span className="text-muted">{insight}</span>
          </motion.div>
        )}

        <Card title="Why you miss · last 30 days">
          {reasonTotal === 0 ? (
            <p className="text-[14px] text-muted">No misses logged yet. Keep it honest — the data gets useful fast.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {REASONS.filter((r) => reasons[r.code])
                .sort((a, b) => (reasons[b.code] ?? 0) - (reasons[a.code] ?? 0))
                .map((r, i) => {
                  const pct = (reasons[r.code] ?? 0) / reasonTotal;
                  return (
                    <div key={r.code}>
                      <div className="mb-1 flex justify-between text-[13.5px]">
                        <span>{r.emoji} {r.label}</span>
                        <span className="tabular text-muted">{reasons[r.code]}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                        <motion.div className="h-full rounded-full bg-miss" initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ delay: i * 0.05, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </Card>
        </>
      )}
        </>
      )}
    </div>
  );
}

const shiftM = (m: string, n: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const daysOfMonth = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
const scoreColor = (s: number) => (s >= 0.8 ? 'var(--habit)' : s >= 0.5 ? 'var(--part)' : 'var(--miss)');
const pctText = (s: number | null | undefined) => (s === null || s === undefined ? '—' : `${Math.round(s * 100)}%`);

type D = ReturnType<typeof useData>;
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Avg score · habits done · plans done for the month, in one flat strip. */
function MonthStrip({ data, month, today, startDay }: { data: D; month: string; today: string; startDay?: string }) {
  const days = range(`${month}-01`, `${month}-${String(daysOfMonth(month)).padStart(2, '0')}`).filter((d) => d <= today && (!startDay || d >= startDay));
  const st = days.map((d) => dayStats(data, d));
  // Today isn't over yet: leave it out of the average so a fresh morning doesn't drag it into the red.
  const closed = days.map((d, i) => (d < today ? st[i].score : null));
  const a = avg(closed);
  const hd = st.reduce((n, x) => n + x.habitsDone, 0);
  const pd = st.reduce((n, x) => n + x.plansDone, 0);
  const pt = st.reduce((n, x) => n + x.plansTotal, 0);
  const cols: [string, string, string | undefined][] = [
    ['Avg score', pctText(a), a === null ? undefined : scoreColor(a)],
    ['Habits done', String(hd), 'var(--habit)'],
    ['Plans done', `${pd}/${pt}`, 'var(--plan)'],
  ];
  return (
    <section className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-2xl bg-surface py-2.5 text-center">
      {cols.map(([label, value, color]) => (
        <div key={label} className="min-w-0 px-1">
          <div className="text-[12px] text-muted">{label}</div>
          <div className="truncate text-[16px] font-semibold tabular" style={{ color }}>
            {value}
          </div>
        </div>
      ))}
    </section>
  );
}

/** The month as a calendar: each day's score in its square; tap a day to see what you did. */
function ScoreCalendar({ data, month, today, scoreOf }: { data: D; month: string; today: string; scoreOf: (d: string) => number | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const first = fromKey(`${month}-01`);
  const lead = first.getDay();
  const n = daysOfMonth(month);
  const cells = Math.ceil((lead + n) / 7) * 7;
  const sel = picked && picked.startsWith(month) ? picked : null;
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
            const dn = i - lead + 1;
            if (dn < 1 || dn > n) return <span key={i} className="min-h-14 bg-surface" />;
            const day = `${month}-${String(dn).padStart(2, '0')}`;
            const sc = scoreOf(day);
            const w = i % 7;
            return (
              <button
                key={i}
                onClick={() => setPicked(sel === day ? null : day)}
                disabled={day > today}
                aria-label={`${formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${pctText(sc)}`}
                className={`flex min-h-14 flex-col justify-between p-1 text-left ${sel === day ? 'bg-habit/15' : 'bg-surface'} ${day > today ? 'opacity-40' : ''}`}
              >
                <span className={`text-[12px] tabular ${day === today ? 'grid size-5 place-items-center rounded-full bg-habit font-semibold text-black/80' : w === 0 ? 'text-miss' : w === 6 ? 'text-sky-500' : 'text-muted'}`}>{dn}</span>
                {sc !== null && (
                  <span className="self-end text-[11px] font-semibold tabular" style={{ color: scoreColor(sc) }}>
                    {Math.round(sc * 100)}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
      {sel ? <DayDetail data={data} day={sel} today={today} score={scoreOf(sel)} /> : <p className="text-center text-[12.5px] text-faint">Tap a day to see what you did.</p>}
    </>
  );
}

/** One day, Money Manager style: big date, weekday tag, score; then one line per habit and plan. */
function DayDetail({ data, day, today, score }: { data: D; day: string; today: string; score: number | null }) {
  const log = data.logs[day] ?? {};
  const habits = habitsOn(data, day);
  const plans = plansOn(data, day);
  const w = fromKey(day).getDay();
  const mark = (s?: string, skip?: boolean) => (skip ? ['↷', 'text-muted'] : s === 'done' ? ['✓', 'text-habit'] : s === 'missed' ? ['✕', 'text-miss'] : ['·', 'text-faint']);
  return (
    <section className="overflow-hidden rounded-2xl bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <span className="text-[22px] leading-none font-bold tabular">{Number(day.slice(8))}</span>
        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${w === 0 ? 'bg-miss/15 text-miss' : w === 6 ? 'bg-sky-500/15 text-sky-500' : 'bg-surface-2 text-muted'}`}>
          {formatDay(day, { weekday: 'short' })}
        </span>
        {day === today && <span className="text-[12px] font-medium text-habit">Today</span>}
        <span className="ml-auto text-[15px] font-semibold tabular" style={{ color: score === null ? undefined : scoreColor(score) }}>
          {pctText(score)}
        </span>
      </div>
      <ul className="divide-y divide-line">
        {habits.map((h) => {
          const l = log[h.id];
          const [m, c] = mark(l?.status, l?.miss?.reason === 'skip');
          return (
            <li key={h.id} className="flex min-h-11 list-none items-center gap-2 px-4 text-[14px]">
              <span className="w-16 shrink-0 text-[12px] text-habit">Habit</span>
              <span className="min-w-0 flex-1 truncate">{h.name}</span>
              <span className={`shrink-0 text-[15px] font-bold ${c}`}>{m}</span>
            </li>
          );
        })}
        {plans.map((p) => {
          const [m, c] = mark(p.status === 'done' ? 'done' : p.status === 'missed' ? 'missed' : undefined);
          return (
            <li key={p.id} className="flex min-h-11 list-none items-center gap-2 px-4 text-[14px]">
              <span className="w-16 shrink-0 text-[12px] text-plan">Plan</span>
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              <span className={`shrink-0 text-[15px] font-bold ${c}`}>{m}</span>
            </li>
          );
        })}
        {!habits.length && !plans.length && <li className="list-none px-4 py-3 text-[13.5px] text-muted">Nothing tracked that day.</li>}
      </ul>
    </section>
  );
}

/** The year by month (average score); the open month splits into weeks. */
function ScoreMonthly({ month, setMonth, today, scoreOf }: { month: string; setMonth: (m: string) => void; today: string; scoreOf: (d: string) => number | null }) {
  const year = month.slice(0, 4);
  const last = year === today.slice(0, 4) ? Number(today.slice(5, 7)) : 12;
  const months = Array.from({ length: last }, (_, i) => `${year}-${String(last - i).padStart(2, '0')}`);
  const dm = (k: string) => `${k.slice(8)}/${k.slice(5, 7)}`;
  const monthAvg = (m: string) => avg(range(`${m}-01`, `${m}-${String(daysOfMonth(m)).padStart(2, '0')}`).map(scoreOf));
  const yearAvg = avg(months.flatMap((m) => range(`${m}-01`, `${m}-${String(daysOfMonth(m)).padStart(2, '0')}`).map(scoreOf)));
  const weeks = (m: string) => {
    const out: string[] = [];
    let mon = weekStart(`${m}-01`);
    const end = `${m}-${String(daysOfMonth(m)).padStart(2, '0')}`;
    while (mon <= end && mon <= today) {
      out.push(mon);
      mon = addDays(mon, 7);
    }
    return out.reverse();
  };
  return (
    <section className="overflow-hidden rounded-2xl bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-[14px] font-semibold">{year}</span>
        <span className="text-[14px] font-semibold tabular" style={{ color: yearAvg === null ? undefined : scoreColor(yearAvg) }}>
          {pctText(yearAvg)} avg
        </span>
      </div>
      <ul className="divide-y divide-line">
        {months.map((m) => {
          const a = monthAvg(m);
          const open = m === month;
          return (
            <li key={m} className="list-none">
              <button onClick={() => setMonth(m)} aria-expanded={open} className="flex min-h-14 w-full items-center px-4 text-left">
                <span className="flex-1">
                  <span className="block text-[15px] font-semibold">{formatDay(`${m}-01`, { month: 'short' })}</span>
                  <span className="block text-[12px] text-faint">
                    {dm(`${m}-01`)} ~ {dm(`${m}-${String(daysOfMonth(m)).padStart(2, '0')}`)}
                  </span>
                </span>
                <span className="text-[15px] font-semibold tabular" style={{ color: a === null ? 'var(--faint)' : scoreColor(a) }}>
                  {pctText(a)}
                </span>
              </button>
              {open && (
                <ul className="bg-surface-2/50">
                  {weeks(m).map((mon) => {
                    const sun = addDays(mon, 6);
                    const wa = avg(range(mon, sun).map(scoreOf));
                    const now = today >= mon && today <= sun;
                    return (
                      <li key={mon} className={`flex min-h-11 list-none items-center px-4 pl-8 text-[13.5px] ${now ? 'bg-habit/10' : ''}`}>
                        <span className="flex-1 tabular">
                          {dm(mon)} ~ {dm(sun)}
                          {now && <span className="ml-2 text-[11.5px] font-semibold text-habit">this week</span>}
                        </span>
                        <span className="font-medium tabular" style={{ color: wa === null ? 'var(--faint)' : scoreColor(wa) }}>
                          {pctText(wa)}
                        </span>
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

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card px-4 py-4">
      <h2 className="mb-3.5 text-[13px] font-semibold tracking-wide text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

function buildInsight(
  reasons: Partial<Record<string, number>>,
  total: number,
  weekdayAvg: (number | null)[],
): string | null {
  const parts: string[] = [];
  if (total >= 3) {
    const [code, n] = Object.entries(reasons).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
    const label = REASONS.find((r) => r.code === code)?.label.toLowerCase();
    parts.push(`${Math.round(((n ?? 0) / total) * 100)}% of your misses are "${label}".`);
  }
  const valid = weekdayAvg.map((v, i) => [v, i] as const).filter(([v]) => v !== null) as [number, number][];
  if (valid.length >= 4) {
    const worst = valid.reduce((a, b) => (b[0] < a[0] ? b : a));
    const best = valid.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (best[0] - worst[0] >= 0.15)
      parts.push(`${WEEKDAYS[worst[1]]}s are your hardest day (${Math.round(worst[0] * 100)}%) — plan lighter.`);
  }
  return parts.length ? parts.join(' ') : null;
}

function WeekCompare({ thisWeek, lastWeek }: { thisWeek: { avg: number; days: number } | null; lastWeek: { avg: number; days: number } | null }) {
  if (!thisWeek && !lastWeek) return null;
  const now = thisWeek ? Math.round(thisWeek.avg * 100) : null;
  const prev = lastWeek ? Math.round(lastWeek.avg * 100) : null;
  const delta = now !== null && prev !== null ? now - prev : null;
  const up = delta !== null && delta > 0;
  const flat = delta !== null && Math.abs(delta) < 1;
  const color = delta === null || flat ? 'var(--muted)' : up ? 'var(--habit)' : 'var(--miss)';
  return (
    <section className="card hero px-4 py-4">
      <div className="text-[12px] font-semibold tracking-[0.12em] text-muted uppercase">You vs. last week</div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="flex items-start">
            {now === null ? (
              <span className="text-[40px] leading-none font-bold">–</span>
            ) : (
              <AnimatedNumber value={now} className="tabular text-[40px] leading-none font-bold tracking-[-0.04em]" />
            )}
            {now !== null && <span className="mt-1 ml-0.5 text-[16px] font-semibold text-muted">%</span>}
          </div>
          <div className="mt-1 text-[12.5px] text-muted">
            {thisWeek ? `this week · ${thisWeek.days} finished day${thisWeek.days === 1 ? '' : 's'}` : 'this week starts counting tomorrow'}
          </div>
        </div>
        <div className="text-right">
          {delta !== null && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="tabular text-[22px] font-bold"
              style={{ color }}
            >
              {flat ? '=' : up ? '↑' : '↓'} {Math.abs(delta)}
            </motion.div>
          )}
          <div className="text-[12.5px] text-muted">last week {prev === null ? '–' : `${prev}%`}</div>
        </div>
      </div>
      {delta !== null && !flat && (
        <p className="mt-2.5 text-[13px] text-muted">
          {up ? 'Better than last week. Keep the trend going.' : 'A dip — open More insights below to see why.'}
        </p>
      )}
    </section>
  );
}
