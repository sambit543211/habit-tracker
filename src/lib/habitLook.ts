import type { Data, Habit } from '../types';
import { addDays, range, weekday } from './date';
import { dayStats, habitStreak, habitsOn, weekCount, weekStreak } from './score';
import { partCredit } from './parts';
import { waterTarget } from './water';

/** Words → icon. First match wins, so the more specific words come first. */
const ICONS: [RegExp, string][] = [
  [/water|drink|hydrat|\bml\b|litre|liter/, '💧'],
  [/guitar/, '🎸'],
  [/piano|keyboard/, '🎹'],
  [/sing|vocal/, '🎤'],
  [/music|practice|riyaz/, '🎵'],
  [/read|book|page/, '📖'],
  [/journal|diary|write|writing/, '✍️'],
  [/meditat|breath|mindful/, '🧘'],
  [/yoga|stretch|mobility/, '🤸'],
  [/run|jog/, '🏃'],
  [/walk|steps/, '🚶'],
  [/cycl|bike/, '🚴'],
  [/swim/, '🏊'],
  [/gym|workout|lift|weights|push.?up|exercise|train/, '🏋️'],
  [/protein|diet|meal|eat|food|nutrition|salad|fruit|veg/, '🥗'],
  [/sleep|bed|wake/, '😴'],
  [/sugar|sweet|junk|soda/, '🍬'],
  [/smok|cigar|vape/, '🚭'],
  [/alcohol|drinking|beer/, '🍺'],
  [/phone|screen|social|scroll|instagram|reels/, '📵'],
  [/study|learn|course|code|coding|leetcode/, '🧠'],
  [/language|duolingo|spanish|french|german|japanese/, '🗣️'],
  [/skin|face|teeth|floss|brush/, '🪥'],
  [/vitamin|medicine|pill|tablet/, '💊'],
  [/clean|tidy|room|dishes/, '🧹'],
  [/save|money|budget|spend/, '💰'],
  [/call|family|mom|dad|parent|friend/, '📞'],
  [/pray|gratitude|grateful/, '🙏'],
  [/plan|review/, '🗓️'],
  [/sun|outside|nature/, '🌤️'],
  [/cook/, '🍳'],
  [/draw|paint|art|sketch/, '🎨'],
];

/** The habit's icon: your own pick, else one from its name, else a seedling. */
export function habitEmoji(h: Pick<Habit, 'name' | 'emoji'>): string {
  if (h.emoji) return h.emoji;
  const n = h.name.toLowerCase();
  return ICONS.find(([re]) => re.test(n))?.[1] ?? '🌱';
}

/** Icons to choose from in the habit editor. */
export const ICON_CHOICES = ['🌱', ...new Set(ICONS.map(([, e]) => e)), '⭐', '❤️', '🔥', '🎯'];

/**
 * How far along a habit is today, 0–1, for the soft fill behind its row:
 * water by ml, combos by their parts, weekly habits by the week's ticks, the rest done / not done.
 */
export function habitFill(data: Data, h: Habit, day: string): number {
  const log = data.logs[day]?.[h.id];
  if (log?.status === 'missed') return 0;
  const goal = waterTarget(h);
  if (goal && log?.status !== 'done') return Math.min(1, (data.amounts?.[day]?.[h.id] ?? 0) / goal);
  if (h.perWeek) return Math.min(1, weekCount(data, h, day) / h.perWeek);
  if (log?.status === 'done') return partCredit(h, log);
  return 0;
}

/** Current streak: days in a row for daily habits, weeks in a row for "N× a week" ones. */
export const currentStreak = (data: Data, h: Habit, today: string) =>
  h.perWeek ? { n: weekStreak(data, h, today), unit: 'w' as const } : { n: habitStreak(data, h, today), unit: 'd' as const };

/** Longest run of done days ever (daily habits). */
export function bestStreak(data: Data, h: Habit, today: string) {
  let run = 0;
  let best = 0;
  for (const d of range(h.createdDay, today)) {
    if (data.logs[d]?.[h.id]?.status === 'done') best = Math.max(best, ++run);
    else if (d !== today) run = 0;
  }
  return best;
}

/** Every day this habit was done, ever. */
export const totalDone = (data: Data, h: Habit) =>
  Object.values(data.logs).reduce((n, l) => n + (l[h.id]?.status === 'done' ? 1 : 0), 0);

export const mondayOf = (day: string) => addDays(day, -((weekday(day) + 6) % 7));

export interface WeekReport {
  days: string[];
  habits: Habit[];
  /** % of the habits due that week that got done (weekly habits count their target) */
  met: number | null;
  /** The day with the highest score, or null before any day has one */
  bestDay: { day: string; score: number } | null;
  /** Ticks that week, all habits */
  done: number;
  /** Longest current habit streak, in days */
  bestStreak: { name: string; n: number } | null;
}

/** The weekly report card: a Monday–Sunday grid and its four numbers. */
export function weekReport(data: Data, monday: string, today: string): WeekReport {
  const days = range(monday, addDays(monday, 6));
  const seen = new Map<string, Habit>();
  for (const d of days) if (d <= today) for (const h of habitsOn(data, d)) seen.set(h.id, h);
  const habits = [...seen.values()];
  let due = 0;
  let got = 0;
  let done = 0;
  for (const h of habits) {
    const active = days.filter((d) => d <= today && d >= h.createdDay && (!h.archivedDay || d < h.archivedDay));
    const ticks = active.filter((d) => data.logs[d]?.[h.id]?.status === 'done').length;
    done += ticks;
    if (h.perWeek) {
      due += h.perWeek;
      got += Math.min(ticks, h.perWeek);
    } else {
      const counted = active.filter((d) => data.logs[d]?.[h.id]?.miss?.reason !== 'skip' && (d < today || data.logs[d]?.[h.id]));
      due += counted.length;
      got += counted.reduce((n, d) => n + (data.logs[d]?.[h.id]?.status === 'done' ? partCredit(h, data.logs[d][h.id]) : 0), 0);
    }
  }
  let bestDay: WeekReport['bestDay'] = null;
  for (const d of days) {
    if (d > today) break;
    const s = dayStats(data, d).score;
    if (s !== null && s > 0 && (!bestDay || s > bestDay.score)) bestDay = { day: d, score: s };
  }
  const end = days[6] < today ? days[6] : today;
  let top: WeekReport['bestStreak'] = null;
  for (const h of habits) {
    if (h.perWeek) continue;
    const n = habitStreak(data, h, end);
    if (n > 0 && (!top || n > top.n)) top = { name: h.name, n };
  }
  return { days, habits, met: due ? got / due : null, bestDay, done, bestStreak: top };
}

export const MOODS = ['😣', '🙁', '😐', '🙂', '😄'] as const;
export const moodFace = (m?: number) => (m ? MOODS[m - 1] : undefined);
