import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useStore, useUI } from '../store';
import { Sheet } from './Sheet';
import { addDays, dayKeyAt, formatDay, range, weekday } from '../lib/date';
import { useData } from '../lib/useData';
import { PART_COLORS, isCombo, isPartial } from '../lib/parts';
import { ICON_CHOICES, bestStreak, currentStreak, habitEmoji, moodFace, totalDone } from '../lib/habitLook';
import { haptic } from '../lib/feedback';

const pad = (n: number) => String(n).padStart(2, '0');
const monthKey = (day: string) => day.slice(0, 7);
const shiftMonth = (m: string, n: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** One habit on its own: this month as rings, the year as dots, totals, and the notes you left. */
export function HabitPage() {
  const target = useUI((s) => s.habitPage);
  const close = () => useUI.getState().openHabitPage(null);
  const data = useData();
  const habit = data.habits.find((h) => h.id === target?.id);
  const today = dayKeyAt();
  const [month, setMonth] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const { markHabit, clearHabit, updateHabit } = useStore();
  // Every open starts on the month you came from, never the one you last browsed to.
  useEffect(() => {
    setMonth(null);
    setPicking(false);
  }, [target?.id, target?.day]);

  const shown = month ?? monthKey(target?.day ?? today);
  if (!habit) return <Sheet open={false} onClose={close}>{null}</Sheet>;

  const logs = data.logs;
  const live = (d: string) => d >= habit.createdDay && d <= today && (!habit.archivedDay || d < habit.archivedDay);
  const first = `${shown}-01`;
  const last = addDays(`${shiftMonth(shown, 1)}-01`, -1);
  const lead = (weekday(first) + 6) % 7;
  const days = range(first, last);
  const monthDone = days.filter((d) => logs[d]?.[habit.id]?.status === 'done').length;
  const monthLive = days.filter(live).length;
  const st = currentStreak(data, habit, today);
  const notes = Object.entries(logs)
    .map(([d, l]) => ({ d, l: l[habit.id] }))
    .filter((x) => x.l?.note || x.l?.mood)
    .sort((a, b) => (a.d < b.d ? 1 : -1))
    .slice(0, 6);

  // Year: Monday-first columns ending this week, one dot per day. A new habit gets fewer, bigger columns instead of a mostly empty year.
  const sinceStart = Math.ceil((Date.parse(today) - Date.parse(habit.createdDay)) / (7 * 86400e3)) + 1;
  const weeks = Math.max(20, Math.min(53, sinceStart));
  const yearStart = addDays(today, -((weekday(today) + 6) % 7) - (weeks - 1) * 7);
  const yearDays = range(yearStart, addDays(yearStart, weeks * 7 - 1));
  const yearDone = yearDays.filter((d) => logs[d]?.[habit.id]?.status === 'done').length;

  const toggle = (d: string) => {
    haptic(8);
    if (isCombo(habit)) useUI.getState().openParts({ id: habit.id, day: d });
    else if (logs[d]?.[habit.id]?.status === 'done') clearHabit(d, habit.id);
    else markHabit(d, habit.id);
  };

  return (
    <Sheet
      open={!!target}
      onClose={() => {
        setMonth(null);
        setPicking(false);
        close();
      }}
    >
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPicking((p) => !p)}
          aria-label="Change icon"
          className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-habit/15 text-[30px]"
        >
          {habitEmoji(habit)}
          <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-surface-3 text-[10px]">✎</span>
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-[22px] leading-tight font-semibold tracking-[-0.02em]">{habit.name}</h2>
          <p className="text-[13.5px] text-muted">
            {habit.perWeek ? `${habit.perWeek}× a week` : 'Every day'}
            {st.n > 0 && <span className="font-semibold text-gold"> · 🔥 {st.n} {st.unit === 'w' ? `week${st.n === 1 ? '' : 's'}` : `day${st.n === 1 ? '' : 's'}`}</span>}
          </p>
        </div>
      </div>

      {picking && (
        <div className="mt-3 grid grid-cols-8 gap-1 rounded-2xl bg-surface-2 p-2" role="group" aria-label="Pick an icon">
          {ICON_CHOICES.map((e) => (
            <button
              key={e}
              onClick={() => {
                haptic(6);
                updateHabit(habit.id, { emoji: e === '🌱' && !habit.emoji ? undefined : e });
                setPicking(false);
              }}
              className={`grid aspect-square place-items-center rounded-xl text-[20px] ${habitEmoji(habit) === e ? 'bg-habit/25' : 'active:bg-surface-3'}`}
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {/* Three numbers */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        {[
          { n: monthDone, unit: monthDone === 1 ? 'day' : 'days', label: `done in ${formatDay(first, { month: 'long' })}` },
          { n: totalDone(data, habit), unit: 'total', label: 'days done, ever' },
          habit.perWeek
            ? { n: st.n, unit: 'weeks', label: 'target hit in a row' }
            : { n: bestStreak(data, habit, today), unit: bestStreak(data, habit, today) === 1 ? 'day' : 'days', label: 'best streak' },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl bg-surface-2 px-3 py-2.5">
            <div className="tabular text-[22px] leading-none font-bold">
              {c.n}
              <span className="ml-1 text-[11px] font-medium text-muted">{c.unit}</span>
            </div>
            <div className="mt-1 text-[11.5px] leading-tight text-muted">{c.label}</div>
          </div>
        ))}
      </div>

      {/* This month as rings */}
      <div className="mt-4 rounded-2xl bg-surface-2 px-3 pt-2 pb-3">
        <div className="flex items-center justify-between">
          <button onClick={() => setMonth(shiftMonth(shown, -1))} aria-label="Previous month" className="grid size-10 place-items-center text-[20px] text-muted">
            ‹
          </button>
          <div className="text-[14.5px] font-semibold">
            {formatDay(first, { month: 'long', year: 'numeric' })}
            {monthLive > 0 && <span className="ml-1.5 text-[12.5px] font-normal text-muted tabular">{monthDone}/{monthLive}</span>}
          </div>
          <button
            onClick={() => setMonth(shiftMonth(shown, 1))}
            disabled={shown >= monthKey(today)}
            aria-label="Next month"
            className="grid size-10 place-items-center text-[20px] text-muted disabled:opacity-25"
          >
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 gap-y-1.5 text-center">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <div key={i} className="text-[11px] font-medium text-faint">
              {d}
            </div>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`x${i}`} />
          ))}
          {days.map((d) => {
            const log = logs[d]?.[habit.id];
            const done = log?.status === 'done';
            const part = done && isPartial(habit, log);
            const missed = log?.status === 'missed' && log.miss?.reason !== 'skip';
            const on = live(d);
            return (
              <motion.button
                key={d}
                whileTap={on ? { scale: 0.85 } : undefined}
                disabled={!on}
                onClick={() => toggle(d)}
                aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${done ? 'done' : 'not done'}${on ? '. Tap to change' : ''}`}
                aria-pressed={on ? done : undefined}
                className="relative mx-auto grid size-9 place-items-center"
              >
                <span
                  className={`grid size-[30px] place-items-center rounded-full border-2 text-[12px] font-semibold tabular ${
                    !on
                      ? 'border-transparent text-faint opacity-35'
                      : part
                        ? 'border-part bg-part/25 text-text'
                        : done
                          ? 'border-habit bg-habit text-black/80'
                          : missed
                            ? 'border-miss/50 text-miss'
                            : 'border-line-strong text-muted'
                  } ${d === today ? 'ring-2 ring-text/50 ring-offset-1 ring-offset-surface-2' : ''}`}
                >
                  {Number(d.slice(8))}
                </span>
                {moodFace(log?.mood) && <span className="absolute -right-0.5 -bottom-0.5 text-[10px]" aria-hidden>{moodFace(log?.mood)}</span>}
              </motion.button>
            );
          })}
        </div>
        <p className="mt-2 text-center text-[11.5px] text-faint">Forgot a day? Tap it to tick or untick.</p>
      </div>

      {/* The year as dots */}
      <div className="mt-3 rounded-2xl bg-surface-2 px-3 py-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] font-semibold">{weeks >= 53 ? 'Last 12 months' : `Last ${weeks} weeks`}</span>
          <span className="text-[12px] text-muted tabular">{yearDone} day{yearDone === 1 ? '' : 's'}</span>
        </div>
        <div className="mt-2 grid grid-flow-col grid-rows-7 gap-[2px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} aria-label={`${yearDone} days done in the last 12 months`}>
          {yearDays.map((d) => {
            const log = logs[d]?.[habit.id];
            const bg =
              d > today || !live(d)
                ? 'transparent'
                : log?.status === 'done'
                  ? isPartial(habit, log)
                    ? 'var(--part)'
                    : 'var(--habit)'
                  : 'var(--surface-3)';
            return <span key={d} className="aspect-square rounded-[1.5px]" style={{ background: bg }} />;
          })}
        </div>
      </div>

      {notes.length > 0 && (
        <div className="mt-3">
          <div className="px-1 text-[12px] font-semibold tracking-wide text-muted uppercase">How it felt</div>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {notes.map(({ d, l }) => (
              <li key={d}>
                <button onClick={() => useUI.getState().openNote({ id: habit.id, day: d })} className="flex w-full items-start gap-2.5 rounded-2xl bg-surface-2 px-3 py-2 text-left">
                  <span className="text-[18px] leading-none">{moodFace(l!.mood) ?? '📝'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11.5px] text-faint">{formatDay(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                    {l!.note && <span className="block text-[13.5px]">{l!.note}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Old habits folded into this combo: their history, read-only */}
      {habit.parts
        ?.map((p, i) => ({ p, i, old: data.habits.find((h) => h.id === p.from) }))
        .filter((x) => x.old)
        .map(({ p, i, old }) => {
          const end = old!.archivedDay ?? today;
          const span = range(addDays(end, -28), addDays(end, -1)).filter((d) => d >= old!.createdDay);
          const kept = span.filter((d) => logs[d]?.[old!.id]?.status === 'done').length;
          return (
            <div key={p.id} className="mt-4 rounded-2xl bg-surface-2 px-3 py-3">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <span className="size-2.5 rounded-full" style={{ background: PART_COLORS[i] }} aria-hidden />
                Before combining: {old!.name}
                <span className="ml-auto text-faint tabular">
                  {kept}/{span.length} days
                </span>
              </div>
              <div className="mt-2 flex gap-[3px]" aria-label={`${old!.name}: ${kept} of ${span.length} days done in its last 4 weeks`}>
                {span.map((d) => (
                  <span
                    key={d}
                    className="h-3 flex-1 rounded-[3px]"
                    style={{ background: logs[d]?.[old!.id]?.status === 'done' ? PART_COLORS[i] : logs[d]?.[old!.id]?.status === 'missed' ? 'color-mix(in srgb, var(--miss) 45%, transparent)' : 'var(--surface-3)' }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          onClick={() => {
            close();
            useUI.getState().editHabit(habit.id);
          }}
          className="min-h-12 rounded-2xl bg-surface-2 text-[15px] font-semibold"
        >
          Edit habit
        </button>
        <button onClick={close} className="min-h-12 rounded-2xl bg-habit text-[15px] font-semibold text-black/80">
          Done
        </button>
      </div>
    </Sheet>
  );
}

/** How it felt: a face and one line, for one tick. Optional, never changes the score. */
export function NoteSheet() {
  const target = useUI((s) => s.noteFor);
  const close = () => useUI.getState().openNote(null);
  const log = useStore((s) => (target ? s.logs[target.day]?.[target.id] : undefined));
  const habit = useStore((s) => (target ? s.habits.find((h) => h.id === target.id) : undefined));
  const setFeeling = useStore((s) => s.setFeeling);
  const [text, setText] = useState<string | null>(null);
  const note = text ?? log?.note ?? '';
  const done = () => {
    if (target && log) setFeeling(target.day, target.id, { note: note.trim().slice(0, 500) });
    setText(null);
    close();
  };
  return (
    <Sheet open={!!target && !!log} onClose={done} z={60}>
      {habit && target && log && (
        <>
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">
            {habitEmoji(habit)} {habit.name}
          </h2>
          <p className="text-[13px] text-muted">{formatDay(target.day, { weekday: 'long', day: 'numeric', month: 'short' })} · how did it feel?</p>
          <div className="mt-3 flex justify-between">
            {['😣', '🙁', '😐', '🙂', '😄'].map((f, i) => (
              <button
                key={f}
                onClick={() => {
                  haptic(6);
                  setFeeling(target.day, target.id, { mood: log.mood === i + 1 ? undefined : i + 1 });
                }}
                aria-pressed={log.mood === i + 1}
                aria-label={['Awful', 'Bad', 'Okay', 'Good', 'Great'][i]}
                className={`grid size-14 place-items-center rounded-2xl text-[28px] ${log.mood === i + 1 ? 'bg-habit/25 ring-2 ring-habit' : 'bg-surface-2'}`}
              >
                {f}
              </button>
            ))}
          </div>
          <textarea
            value={note}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="One line about it (optional)"
            className="mt-3 w-full resize-none rounded-2xl border border-line bg-surface-2 px-3.5 py-3 text-[15px] outline-none focus:border-habit"
          />
          <button onClick={done} className="mt-3 min-h-12 w-full rounded-2xl bg-habit text-[15px] font-semibold text-black/80">
            Save
          </button>
        </>
      )}
    </Sheet>
  );
}
