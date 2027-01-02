import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore, useUI } from '../store';
import { useData } from '../lib/useData';
import { habitsOn, planCapacity, plansOn } from '../lib/score';
import { addDays, CUTOFF_HOUR, dayKeyAt, formatDay } from '../lib/date';
import { isEvening } from '../lib/useToday';
import { PlanRows } from '../components/PlanRows';
import { DayCalendar } from '../components/DayCalendar';
import { PlusIcon, StarIcon } from '../components/icons';
import { dayProfile, fmtDuration, fmtTime, freeFromNow, sinceWake, timeBudget, windowLength } from '../lib/time';
import { parsePlan, splitPlans } from '../lib/parsePlan';
import { haptic } from '../lib/feedback';
import type { Plan } from '../types';
import { planMetaText } from '../lib/planMeta';

const MUST_LIMIT = 3;

/** Plan any day from today on: calendar, free time, must-dos. */
export function PlanTomorrow({ today, hour }: { today: string; hour: number }) {
  const data = useData();
  const { logs } = data;
  const baseProfile = useStore((s) => s.profile);
  const editPlan = useUI((s) => s.editPlan);

  const evening = isEvening(hour);
  const tomorrow = addDays(today, 1);
  const [picked, setPicked] = useState<string | null>(null);
  // Any day from today on. A day picked earlier that has slipped into the past falls back to today.
  const day = picked && picked >= today ? picked : evening ? tomorrow : today;
  const which: 'today' | 'tomorrow' | 'later' = day === today ? 'today' : day === tomorrow ? 'tomorrow' : 'later';
  const list = plansOn(data, day);
  const plannedDays = useMemo(() => new Set(data.plans.filter((p) => p.day >= today).map((p) => p.day)), [data.plans, today]);
  // Calendar and free time include plans set before your usual wake-up (e.g. "Gym 7 am").
  const profile = useMemo(() => dayProfile(list, baseProfile), [list, baseProfile]);
  const dayHabits = habitsOn(data, day);
  const doneHabits = new Set(Object.entries(logs[day] ?? {}).filter(([, l]) => l.status === 'done').map(([id]) => id));
  const musts = list.filter((p) => p.must);
  const capacity = useMemo(() => planCapacity(data, today), [data, today]);
  const overplanned = which !== 'today' && capacity !== null && list.length > Math.ceil(capacity) + 1;

  // Minutes since wake right now (only meaningful for today).
  const now = new Date();
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nowSince = which === 'today' ? sinceWake(nowHHMM, profile) : null;
  const total = windowLength(profile);
  const budget = timeBudget(list, profile);
  const free = which === 'today' && nowSince !== null && nowSince < total ? freeFromNow(list, profile, nowSince) : budget.free;
  const overbooked = budget.planned > total * 0.8;

  return (
    <div className="flex flex-col gap-5">
      <header className="pt-2">
        <div className="text-[13px] font-semibold tracking-[0.08em] text-plan uppercase">
          {which === 'tomorrow' && evening ? "Tonight's ritual" : which === 'later' ? 'Planning ahead' : 'Your day'}
        </div>
        <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em]">Plan</h1>
        <DayStrip today={today} day={day} hour={hour} planned={plannedDays} onPick={setPicked} />
        {which === 'later' && (
          <p className="mt-2 px-1 text-[14px] font-medium text-plan">{formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        )}
      </header>



      {/* All plans for the day */}
      <section>
        <div className="mb-2.5 flex items-center justify-between px-1">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold">
            <StarIcon size={16} filled className="text-gold" /> Plans
          </h2>
          <span className={`tabular text-[13px] font-medium ${musts.length > MUST_LIMIT ? 'text-miss' : 'text-muted'}`}>
            {musts.length}/{MUST_LIMIT} must-dos · {list.length} total
          </span>
        </div>
        {which === 'today' ? (
          <PlanRows plans={list} />
        ) : (
          <ul className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {[...list]
                .sort((a, b) => Number(b.must) - Number(a.must) || (a.start ?? '99').localeCompare(b.start ?? '99') || a.createdAt - b.createdAt)
                .map((p) => (
                  <PlanCard key={p.id} plan={p} onOpen={() => editPlan({ id: p.id })} />
                ))}
            </AnimatePresence>
          </ul>
        )}
        {musts.length > MUST_LIMIT && <p className="mt-2 px-1 text-[13px] text-miss">More than 3 must-dos dilutes focus. Demote one?</p>}
        <QuickPlan
          day={day}
          label={
            which === 'later'
              ? formatDay(day, { weekday: 'short', day: 'numeric' })
              : hour < CUTOFF_HOUR
                ? which === 'today'
                  ? 'tonight'
                  : 'today'
                : which
          }
          onMore={() => editPlan({ day })}
        />
      </section>

      <section>
        <div className="mb-2.5 flex items-center justify-between px-1">
          <h2 className="text-[17px] font-semibold">Calendar</h2>
          <span className="tabular text-[13px] text-muted">
            <span className="font-semibold text-text">{fmtDuration(free)}</span> free · {fmtDuration(budget.planned)} blocked
          </span>
        </div>
        {(budget.overlaps > 0 || overbooked) && (
          <p className="-mt-1 mb-2 px-1 text-[12.5px] text-gold">
            {budget.overlaps > 0 && `${budget.overlaps} plan${budget.overlaps > 1 ? 's overlap' : ' overlaps'}. `}
            {overbooked && 'Packed day — leave some buffer.'}
          </p>
        )}
        <DayCalendar day={day} plans={list} habits={dayHabits} profile={profile} now={nowSince} doneHabits={doneHabits} />
      </section>

      <AnimatePresence>
        {overplanned && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-[20px] border border-gold/30 bg-gold/10 px-4 py-3.5 text-[13.5px] leading-relaxed"
          >
            <span className="font-semibold text-gold">Heads up — planning fallacy.</span>{' '}
            <span className="text-muted">
              You usually finish about {capacity!.toFixed(1)} plans a day, and you've planned {list.length}. Trim now so {which === 'tomorrow' ? 'tomorrow' : 'that day'} feels like a win.
            </span>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}

function PlanCard({ plan, onOpen }: { plan: Plan; onOpen: () => void }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.18 } }}
      className="list-none"
    >
      <button onClick={onOpen} className="flex min-h-[60px] w-full items-center gap-3 rounded-[20px] border border-line bg-surface px-4 py-2.5 text-left">
        <StarIcon size={16} filled={plan.must} className={`shrink-0 ${plan.must ? 'text-gold' : 'text-faint'}`} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15.5px] font-medium">{plan.title}</div>
          <PlanMeta plan={plan} />
        </div>
      </button>
    </motion.li>
  );
}

function PlanMeta({ plan }: { plan: Plan }) {
  const text = planMetaText(plan);
  if (!text) return null;
  return <div className={`truncate text-[12.5px] ${plan.carryCount >= 3 ? 'text-miss' : 'text-muted'}`}>{text}</div>;
}

/** Type a plan and press return — "gym at 7 for 1h" gets its time. Stays open for the next one. */
function QuickPlan({ day, label, onMore }: { day: string; label: string; onMore: () => void }) {
  const [text, setText] = useState('');
  const addPlan = useStore((s) => s.addPlan);
  const wake = useStore((s) => s.profile.wake);
  const showToast = useUI((s) => s.showToast);
  const add = () => {
    const t = text.trim();
    if (!t) return;
    // Several at once: "gym 7:30-8:30pm, shower 8:30-9:30, outing 9:30 to 11:30"
    const many = splitPlans(t, Number(wake.slice(0, 2)));
    if (many.length >= 2) {
      haptic(8);
      for (const m of many) addPlan(m.when === 'tomorrow' ? addDays(dayKeyAt(), 1) : day, m.title, false, { start: m.start, duration: m.duration });
      setText('');
      showToast(`Added ${many.length} plans · ${many.map((m) => m.title).join(', ')}`, { tone: 'plan' });
      return;
    }
    const p = parsePlan(t, Number(wake.slice(0, 2)));
    if (!p.title) return;
    haptic(8);
    const title = p.title.charAt(0).toUpperCase() + p.title.slice(1);
    // A day word you typed wins over the day on screen: "dentist tomorrow 10am" goes to tomorrow.
    const to = p.when === 'tomorrow' ? addDays(dayKeyAt(), 1) : p.when === 'today' ? dayKeyAt() : day;
    addPlan(to, title, false, { start: p.start, duration: p.start ? (p.duration ?? 30) : undefined });
    setText('');
    showToast(`Added · ${title}${to !== day ? ` · ${formatDay(to, { weekday: 'long' })}` : ''}${p.start ? ` · ${fmtTime(p.start)}` : ''}`, { tone: 'plan' });
  };
  return (
    <div className="mt-2.5 flex items-center gap-2 rounded-2xl border border-dashed border-plan/50 bg-plan/10 py-1 pr-1 pl-4">
      <PlusIcon size={18} strokeWidth={2.6} className="shrink-0 text-plan" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        enterKeyHint="done"
        placeholder="Type a plan — e.g. gym at 7"
        aria-label={`Add a plan for ${label}`}
        className="min-h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-plan/70"
      />
      {text.trim() ? (
        <button onClick={add} className="min-h-10 shrink-0 rounded-xl bg-plan px-3.5 text-[14px] font-semibold text-white">
          Add
        </button>
      ) : (
        <button onClick={onMore} className="min-h-10 shrink-0 rounded-xl px-3 text-[13px] font-semibold text-plan" aria-label="Add with details">
          Details
        </button>
      )}
    </div>
  );
}

/** The next two weeks as a scrollable row, plus a date picker for anything further out. A dot marks days that already have plans. */
function DayStrip({ today, day, hour, planned, onPick }: { today: string; day: string; hour: number; planned: Set<string>; onPick: (d: string) => void }) {
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);
  const beyond = !days.includes(day);
  const label = (d: string, i: number) =>
    // 12–2 am: the day being closed is "Tonight"; the calendar's new day is "Today".
    i === 0 ? (hour < CUTOFF_HOUR ? 'Tonight' : 'Today') : i === 1 ? (hour < CUTOFF_HOUR ? 'Today' : 'Tmrw') : formatDay(d, { weekday: 'short' });
  return (
    <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label="Day to plan">
      {days.map((d, i) => {
        const on = d === day;
        return (
          <button
            key={d}
            role="radio"
            aria-checked={on}
            aria-label={formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}
            onClick={() => onPick(d)}
            className={`relative flex min-h-[60px] w-[52px] shrink-0 flex-col items-center justify-center rounded-2xl text-[12px] font-medium ${on ? 'text-text' : 'text-muted'} ${on ? '' : 'bg-surface-2'}`}
          >
            {on && <motion.span layoutId="plan-day" className="absolute inset-0 rounded-2xl bg-surface shadow-sm ring-1 ring-plan/40" />}
            <span className="relative">{label(d, i)}</span>
            <span className="relative tabular text-[17px] font-semibold">{formatDay(d, { day: 'numeric' })}</span>
            <span className={`relative mt-0.5 size-1.5 rounded-full ${planned.has(d) ? 'bg-plan' : 'bg-transparent'}`} />
          </button>
        );
      })}
      <label
        className={`relative flex min-h-[60px] w-[64px] shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl text-[12px] font-medium ${beyond ? 'bg-surface text-text shadow-sm ring-1 ring-plan/40' : 'bg-surface-2 text-muted'}`}
      >
        <span>📅</span>
        <span>{beyond ? formatDay(day, { day: 'numeric', month: 'short' }) : 'Later'}</span>
        <input
          type="date"
          aria-label="Pick a later date"
          min={today}
          value={day}
          onChange={(e) => e.target.value && onPick(e.target.value < today ? today : e.target.value)}
          className="absolute inset-0 opacity-0"
        />
      </label>
    </div>
  );
}
