import { useState } from 'react';
import { useData } from '../lib/useData';
import { addDays, formatDay } from '../lib/date';
import { habitEmoji, mondayOf, weekReport } from '../lib/habitLook';
import { isPartial } from '../lib/parts';
import { useUI } from '../store';

/** The week on one card: each habit across Mon–Sun, then four numbers. Arrows step through past weeks. */
export function WeekReport({ today }: { today: string }) {
  const data = useData();
  const [monday, setMonday] = useState(() => mondayOf(today));
  const r = weekReport(data, monday, today);
  const thisWeek = monday === mondayOf(today);
  if (!r.habits.length) return null;
  const short = (d: string) => formatDay(d, { day: 'numeric', month: 'short' });
  return (
    <section className="card px-3.5 pt-2 pb-3.5" aria-label="Weekly report">
      <div className="flex items-center justify-between">
        <button onClick={() => setMonday(addDays(monday, -7))} aria-label="Previous week" className="grid size-10 place-items-center text-[20px] text-muted">
          ‹
        </button>
        <div className="text-center">
          <div className="text-[11px] font-semibold tracking-[0.08em] text-habit uppercase">{thisWeek ? 'This week' : 'Week report'}</div>
          <div className="text-[14px] font-semibold tabular">
            {short(r.days[0])} – {short(r.days[6])}
          </div>
        </div>
        <button onClick={() => setMonday(addDays(monday, 7))} disabled={thisWeek} aria-label="Next week" className="grid size-10 place-items-center text-[20px] text-muted disabled:opacity-20">
          ›
        </button>
      </div>

      <div className="mt-1 grid items-center gap-y-1.5" style={{ gridTemplateColumns: 'minmax(0,1fr) repeat(7, 26px)' }}>
        <span />
        {r.days.map((d) => (
          <span key={d} className={`text-center text-[11px] font-medium ${d === today ? 'text-text' : 'text-faint'}`}>
            {formatDay(d, { weekday: 'narrow' })}
          </span>
        ))}
        {r.habits.map((h) => (
          <Row key={h.id} name={h.name} emoji={habitEmoji(h)} onOpen={() => useUI.getState().openHabitPage({ id: h.id, day: r.days[6] < today ? r.days[6] : today })}>
            {r.days.map((d) => {
              const log = data.logs[d]?.[h.id];
              const live = d <= today && d >= h.createdDay && (!h.archivedDay || d < h.archivedDay);
              const done = log?.status === 'done';
              const bg = !live
                ? 'transparent'
                : done
                  ? isPartial(h, log)
                    ? 'var(--part)'
                    : 'var(--habit)'
                  : log?.status === 'missed' && log.miss?.reason !== 'skip'
                    ? 'color-mix(in srgb, var(--miss) 40%, transparent)'
                    : 'var(--surface-3)';
              return <span key={d} className="mx-auto size-[18px] rounded-[6px]" style={{ background: bg }} aria-label={`${formatDay(d, { weekday: 'long' })}: ${done ? 'done' : 'not done'}`} />;
            })}
          </Row>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-4 gap-1 border-t border-line pt-3 text-center">
        <Stat n={r.met === null ? '–' : `${Math.round(r.met * 100)}`} unit={r.met === null ? '' : '%'} label="Met" color="var(--habit)" />
        <Stat n={r.bestDay ? formatDay(r.bestDay.day, { weekday: 'short' }) : '–'} label="Best day" color="var(--plan)" />
        <Stat n={String(r.done)} label="Ticks" color="var(--text)" />
        <Stat n={r.bestStreak ? String(r.bestStreak.n) : '–'} unit={r.bestStreak ? 'd' : ''} label={r.bestStreak ? `🔥 ${r.bestStreak.name}` : 'Best streak'} color="var(--gold)" />
      </div>
    </section>
  );
}

function Row({ name, emoji, onOpen, children }: { name: string; emoji: string; onOpen: () => void; children: React.ReactNode }) {
  return (
    <>
      <button onClick={onOpen} className="flex min-w-0 items-center gap-1.5 pr-1 text-left text-[13px]">
        <span aria-hidden>{emoji}</span>
        <span className="truncate">{name}</span>
      </button>
      {children}
    </>
  );
}

function Stat({ n, unit, label, color }: { n: string; unit?: string; label: string; color: string }) {
  return (
    <div className="min-w-0">
      <div className="tabular text-[22px] leading-none font-bold" style={{ color }}>
        {n}
        {unit && <span className="text-[12px] font-semibold">{unit}</span>}
      </div>
      <div className="mt-1 truncate text-[11px] text-muted">{label}</div>
    </div>
  );
}
