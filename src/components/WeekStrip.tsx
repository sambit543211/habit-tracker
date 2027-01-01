import { motion } from 'framer-motion';
import { addDays, formatDay, range } from '../lib/date';
import { dayStats } from '../lib/score';
import { mondayOf } from '../lib/habitLook';
import { Ring } from './Ring';
import { haptic } from '../lib/feedback';
import type { Data } from '../types';

/** Mon–Sun, each day a ring filled to its score. Tap a past day to look at it (or fix a forgotten tick). */
export function WeekStrip({ data, today, selected, onSelect }: { data: Data; today: string; selected: string; onSelect: (d: string) => void }) {
  const days = range(mondayOf(today), addDays(mondayOf(today), 6));
  return (
    <div className="-mx-1 grid grid-cols-7" role="tablist" aria-label="This week">
      {days.map((d) => {
        const future = d > today;
        const before = !!data.startDay && d < data.startDay;
        const s = future || before ? null : dayStats(data, d).score;
        const on = d === selected;
        const color = s === 1 ? 'var(--gold)' : 'var(--habit)';
        return (
          <motion.button
            key={d}
            role="tab"
            aria-selected={on}
            whileTap={future ? undefined : { scale: 0.9 }}
            disabled={future}
            onClick={() => {
              haptic(6);
              onSelect(d);
            }}
            aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}${s !== null ? `: ${Math.round(s * 100)}%` : ''}`}
            className={`flex flex-col items-center gap-0.5 rounded-2xl py-1 ${on ? 'bg-surface' : ''} ${future ? 'opacity-40' : ''}`}
          >
            <span className={`text-[10.5px] font-semibold ${d === today ? 'text-text' : 'text-faint'}`}>{formatDay(d, { weekday: 'narrow' })}</span>
            <Ring value={s} color={color} size={32} stroke={3.5}>
              <span className={`tabular text-[11.5px] font-semibold ${on ? 'text-text' : 'text-muted'}`}>{s === 1 ? '✓' : Number(d.slice(8))}</span>
            </Ring>
          </motion.button>
        );
      })}
    </div>
  );
}
