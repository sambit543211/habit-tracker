/**
 * Pure mapping + diffing between the local store shape and database rows.
 * Kept free of I/O so it can be unit-tested.
 */
import { DEFAULT_PROFILE, type Data, type Expense, type Habit, type MoneySettings, type HabitLog, type Plan, type Profile, type QuitSettings, type Reminders, type SmokeEvent, type WeeklyReview } from '../types';
import type { Snapshot } from './merge';

export interface HabitRow {
  id: string;
  user_id: string;
  name: string;
  emoji?: string | null;
  cue: string | null;
  tiny: string | null;
  created_day: string;
  archived_day: string | null;
  remind_at: string | null;
  remind_more?: string[] | null;
  pair_with: string | null;
  position?: number | null;
  per_week?: number | null;
  parts?: Habit['parts'] | null;
}

export interface PlanRow {
  id: string;
  user_id: string;
  title: string;
  day: string;
  must: boolean;
  status: Plan['status'];
  miss: Plan['miss'] | null;
  carry_count: number;
  carried_to: string | null;
  created_at: string;
  note: string | null;
  start_time: string | null;
  duration_min: number | null;
  remind_offset: number | null;
  remind_at: string | null;
  origin_day: string | null;
  repeat_days?: string | null;
}

export interface ReflectionRow {
  user_id: string;
  day: string;
  text: string;
}

export interface ReviewRow {
  user_id: string;
  week_start: string;
  went_well: string | null;
  change: string | null;
  experiment: string | null;
}

export interface LogRow {
  user_id: string;
  day: string;
  habit_id: string;
  mood?: number | null;
  note?: string | null;
  status: HabitLog['status'];
  miss: HabitLog['miss'] | null;
  at: string;
  parts?: string[] | null;
}

export interface ProfileRow {
  user_id: string;
  start_day: string | null;
  onboarded: boolean;
  timezone: string;
  reminders_enabled?: boolean;
  morning_reminder?: string | null;
  evening_reminder?: string | null;
  streak_reminder?: string | null;
  display_name?: string | null;
  wake_time?: string;
  sleep_time?: string;
  brief_reminder?: boolean;
  lastcall_reminder?: boolean;
  paused_reminders?: string[];
  icon_badge?: boolean;
  nudges_enabled?: boolean;
  cheers_enabled?: boolean;
  office_hours?: boolean;
  office_start?: string;
  office_end?: string;
  muted_circles?: string[];
  streak_shields?: boolean;
  partner_name?: string | null;
  streak_rule?: 'all' | 'most';
  quit?: QuitSettings | null;
  circle_enabled?: boolean;
  money?: MoneySettings | null;
}

export interface SmokeRow {
  id: string;
  user_id: string;
  day: string;
  at: string;
  kind: SmokeEvent['kind'];
  trigger: string | null;
}

export const smokeToRow = (e: SmokeEvent, user_id: string): SmokeRow => ({
  id: e.id,
  user_id,
  day: e.day,
  at: new Date(e.at).toISOString(),
  kind: e.kind,
  trigger: e.trigger ?? null,
});

export const rowToSmoke = (r: SmokeRow): SmokeEvent => ({
  id: r.id,
  day: r.day,
  at: new Date(r.at).getTime(),
  kind: r.kind,
  trigger: (r.trigger as SmokeEvent['trigger']) ?? undefined,
});

export interface ExpenseRow {
  id: string;
  user_id: string;
  day: string;
  kind?: string | null;
  amount: number | string;
  category: string | null;
  mode: string | null;
  note: string | null;
  source: string;
  payee?: string | null;
  linked?: boolean;
  excluded?: boolean;
  receipt?: string | null;
  sms_ref?: string | null;
  at: string;
  edited_at?: string | null;
}

export const expenseToRow = (e: Expense, user_id: string): ExpenseRow => ({
  id: e.id,
  user_id,
  day: e.day,
  amount: e.amount,
  category: e.category ?? null,
  mode: e.mode ?? null,
  note: e.note ?? null,
  source: e.source ?? 'app',
  payee: e.payee ?? null,
  linked: !!e.linked,
  excluded: !!e.excluded,
  receipt: e.receipt ?? null,
  kind: e.kind ?? null,
  // Only sent when known, so an upsert never clears the reference the server set.
  ...(e.smsRef ? { sms_ref: e.smsRef } : {}),
  at: new Date(e.at).toISOString(),
  edited_at: e.editedAt ? new Date(e.editedAt).toISOString() : null,
});

export const rowToExpense = (r: ExpenseRow): Expense => ({
  id: r.id,
  day: r.day,
  amount: Number(r.amount),
  category: r.category ?? undefined,
  mode: r.mode ?? undefined,
  note: r.note ?? undefined,
  source: (r.source as Expense['source']) ?? 'app',
  payee: r.payee ?? undefined,
  linked: r.linked || undefined,
  excluded: r.excluded || undefined,
  receipt: r.receipt ?? undefined,
  kind: r.kind === 'income' ? 'income' : undefined,
  smsRef: r.sms_ref ?? undefined,
  at: new Date(r.at).getTime(),
  editedAt: r.edited_at ? new Date(r.edited_at).getTime() : undefined,
});

/** Postgres returns "HH:MM:SS"; the app uses "HH:MM". */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);

export const profileToRow = (s: Snapshot, user_id: string, timezone: string): ProfileRow => {
  const row: ProfileRow = { user_id, start_day: s.startDay ?? null, onboarded: s.onboarded, timezone };
  if (s.reminders) {
    row.reminders_enabled = s.reminders.enabled;
    row.morning_reminder = s.reminders.morning;
    row.evening_reminder = s.reminders.evening;
    row.streak_reminder = s.reminders.streak;
    row.brief_reminder = s.reminders.brief !== false;
    row.lastcall_reminder = s.reminders.lastCall !== false;
    row.paused_reminders = s.reminders.paused ?? [];
    row.icon_badge = !!s.reminders.badge;
    row.nudges_enabled = s.reminders.nudges !== false;
    row.cheers_enabled = s.reminders.cheers !== false;
    row.office_hours = s.reminders.officeHours !== false;
    row.office_start = s.reminders.officeStart ?? '10:00';
    row.office_end = s.reminders.officeEnd ?? '17:00';
    row.muted_circles = s.reminders.mutedCircles ?? [];
  }
  if (s.profile) {
    row.display_name = s.profile.name?.trim() || null;
    row.wake_time = s.profile.wake;
    row.sleep_time = s.profile.sleep;
    row.streak_shields = s.profile.shields !== false;
    row.partner_name = s.profile.partner?.trim() || null;
    row.streak_rule = s.profile.streakRule ?? 'all';
    row.quit = s.profile.quit ?? null;
    row.circle_enabled = !!s.profile.circle;
    if (s.profile.money) row.money = s.profile.money;
  }
  return row;
};

export const rowToProfile = (r: ProfileRow): Profile => ({
  name: r.display_name ?? undefined,
  wake: hhmm(r.wake_time) ?? DEFAULT_PROFILE.wake,
  sleep: hhmm(r.sleep_time) ?? DEFAULT_PROFILE.sleep,
  shields: r.streak_shields ?? true,
  partner: r.partner_name ?? undefined,
  streakRule: r.streak_rule ?? 'all',
  quit: r.quit ?? undefined,
  circle: r.circle_enabled ?? false,
  money: r.money ?? undefined,
});

export const rowToReminders = (r: ProfileRow): Reminders => ({
  enabled: r.reminders_enabled ?? true,
  morning: hhmm(r.morning_reminder),
  evening: hhmm(r.evening_reminder),
  streak: hhmm(r.streak_reminder),
  brief: r.brief_reminder ?? true,
  lastCall: r.lastcall_reminder ?? true,
  paused: r.paused_reminders ?? [],
  badge: r.icon_badge ?? false,
  nudges: r.nudges_enabled ?? true,
  cheers: r.cheers_enabled ?? true,
  officeHours: r.office_hours ?? true,
  officeStart: hhmm(r.office_start) ?? '10:00',
  officeEnd: hhmm(r.office_end) ?? '17:00',
  mutedCircles: r.muted_circles ?? [],
});

export const habitToRow = (h: Habit, user_id: string): HabitRow => ({
  id: h.id,
  user_id,
  name: h.name,
  cue: h.cue ?? null,
  tiny: h.tiny ?? null,
  created_day: h.createdDay,
  archived_day: h.archivedDay ?? null,
  remind_at: h.remindAt ?? null,
  remind_more: h.remindAlso?.length ? h.remindAlso : null,
  pair_with: h.pairWith ?? null,
  position: h.position ?? null,
  per_week: h.perWeek ?? null,
  parts: h.parts?.length ? h.parts : null,
  emoji: h.emoji || null,
});

export const rowToHabit = (r: HabitRow): Habit => ({
  id: r.id,
  name: r.name,
  cue: r.cue ?? undefined,
  tiny: r.tiny ?? undefined,
  createdDay: r.created_day,
  archivedDay: r.archived_day ?? undefined,
  remindAt: hhmm(r.remind_at) ?? undefined,
  remindAlso: r.remind_more?.length ? r.remind_more.map((t) => hhmm(t)!).filter(Boolean) : undefined,
  pairWith: r.pair_with ?? undefined,
  position: r.position ?? undefined,
  perWeek: r.per_week ?? undefined,
  parts: Array.isArray(r.parts) && r.parts.length ? r.parts : undefined,
  emoji: r.emoji || undefined,
});

export const planToRow = (p: Plan, user_id: string): PlanRow => ({
  id: p.id,
  user_id,
  title: p.title,
  day: p.day,
  must: p.must,
  status: p.status,
  miss: p.miss ?? null,
  carry_count: p.carryCount,
  carried_to: p.carriedTo ?? null,
  created_at: new Date(p.createdAt).toISOString(),
  note: p.note || null,
  start_time: p.start ?? null,
  duration_min: p.start ? Math.max(15, p.duration ?? 15) : null,
  remind_offset: p.remindOffset ?? null,
  remind_at: p.remindAt ?? null,
  origin_day: p.originDay ?? null,
  repeat_days: p.repeat?.length ? p.repeat.join(',') : null,
});

export const rowToPlan = (r: PlanRow): Plan => ({
  id: r.id,
  title: r.title,
  day: r.day,
  must: r.must,
  status: r.status,
  miss: r.miss ?? undefined,
  carryCount: r.carry_count,
  carriedTo: r.carried_to ?? undefined,
  createdAt: new Date(r.created_at).getTime(),
  note: r.note ?? undefined,
  start: hhmm(r.start_time) ?? undefined,
  duration: r.duration_min ?? undefined,
  remindOffset: r.remind_offset ?? undefined,
  remindAt: hhmm(r.remind_at) ?? undefined,
  originDay: r.origin_day ?? undefined,
  repeat: r.repeat_days ? r.repeat_days.split(',').map(Number) : undefined,
});

export const rowsToReflections = (rows: ReflectionRow[]) =>
  Object.fromEntries(rows.map((r) => [r.day, r.text])) as Record<string, string>;

export const rowsToReviews = (rows: ReviewRow[]) =>
  Object.fromEntries(
    rows.map((r) => [
      r.week_start,
      { wentWell: r.went_well ?? undefined, change: r.change ?? undefined, experiment: r.experiment ?? undefined } as WeeklyReview,
    ]),
  );

export const logToRow = (day: string, habit_id: string, l: HabitLog, user_id: string): LogRow => ({
  user_id,
  day,
  habit_id,
  status: l.status,
  miss: l.miss ?? null,
  at: new Date(l.at || Date.now()).toISOString(),
  parts: l.parts?.length ? l.parts : null,
  mood: l.mood ?? null,
  note: l.note || null,
});

export const rowsToLogs = (rows: LogRow[]): Data['logs'] => {
  const logs: Data['logs'] = {};
  for (const r of rows) {
    (logs[r.day] ??= {})[r.habit_id] = {
      status: r.status,
      miss: r.miss ?? undefined,
      at: new Date(r.at).getTime(),
      ...(Array.isArray(r.parts) && r.parts.length ? { parts: r.parts } : {}),
      ...(r.mood ? { mood: r.mood } : {}),
      ...(r.note ? { note: r.note } : {}),
    };
  }
  return logs;
};

export interface AmountRow {
  user_id: string;
  day: string;
  habit_id: string;
  amount: number;
}

export const rowsToAmounts = (rows: AmountRow[]): NonNullable<Data['amounts']> => {
  const out: NonNullable<Data['amounts']> = {};
  for (const r of rows) (out[r.day] ??= {})[r.habit_id] = r.amount;
  return out;
};

// ---------- Outbox operations ----------

export type Op =
  | { table: 'profiles'; kind: 'upsert'; key: string; row: ProfileRow }
  | { table: 'habits'; kind: 'upsert'; key: string; row: HabitRow }
  | { table: 'habits'; kind: 'delete'; key: string; id: string }
  | { table: 'plans'; kind: 'upsert'; key: string; row: PlanRow }
  | { table: 'plans'; kind: 'delete'; key: string; id: string }
  | { table: 'habit_logs'; kind: 'upsert'; key: string; row: LogRow }
  | { table: 'habit_logs'; kind: 'delete'; key: string; day: string; habit_id: string }
  | { table: 'habit_amounts'; kind: 'upsert'; key: string; row: AmountRow }
  | { table: 'habit_amounts'; kind: 'delete'; key: string; day: string; habit_id: string }
  | { table: 'reflections'; kind: 'upsert'; key: string; row: ReflectionRow }
  | { table: 'reflections'; kind: 'delete'; key: string; day: string }
  | { table: 'weekly_reviews'; kind: 'upsert'; key: string; row: ReviewRow }
  | { table: 'smoke_events'; kind: 'upsert'; key: string; row: SmokeRow }
  | { table: 'smoke_events'; kind: 'delete'; key: string; id: string }
  | { table: 'expenses'; kind: 'upsert'; key: string; row: ExpenseRow }
  | { table: 'expenses'; kind: 'delete'; key: string; id: string };

/** Compute the database operations needed to go from `prev` to `next`. */
export function diff(prev: Snapshot, next: Snapshot, user_id: string, timezone: string): Op[] {
  const ops: Op[] = [];

  if (
    prev.startDay !== next.startDay ||
    prev.onboarded !== next.onboarded ||
    prev.reminders !== next.reminders ||
    prev.profile !== next.profile
  ) {
    ops.push({ table: 'profiles', kind: 'upsert', key: 'profiles', row: profileToRow(next, user_id, timezone) });
  }

  if (prev.habits !== next.habits) {
    const before = new Map(prev.habits.map((h) => [h.id, h]));
    for (const h of next.habits) {
      if (before.get(h.id) !== h) ops.push({ table: 'habits', kind: 'upsert', key: `habits:${h.id}`, row: habitToRow(h, user_id) });
      before.delete(h.id);
    }
    for (const id of before.keys()) ops.push({ table: 'habits', kind: 'delete', key: `habits:${id}`, id });
  }

  if (prev.plans !== next.plans) {
    const before = new Map(prev.plans.map((p) => [p.id, p]));
    for (const p of next.plans) {
      if (before.get(p.id) !== p) ops.push({ table: 'plans', kind: 'upsert', key: `plans:${p.id}`, row: planToRow(p, user_id) });
      before.delete(p.id);
    }
    for (const id of before.keys()) ops.push({ table: 'plans', kind: 'delete', key: `plans:${id}`, id });
  }

  if (prev.logs !== next.logs) {
    const days = new Set([...Object.keys(prev.logs), ...Object.keys(next.logs)]);
    for (const day of days) {
      const a = prev.logs[day] ?? {};
      const b = next.logs[day] ?? {};
      if (a === b) continue;
      for (const habit_id of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const key = `habit_logs:${day}:${habit_id}`;
        if (!b[habit_id]) ops.push({ table: 'habit_logs', kind: 'delete', key, day, habit_id });
        else if (a[habit_id] !== b[habit_id])
          ops.push({ table: 'habit_logs', kind: 'upsert', key, row: logToRow(day, habit_id, b[habit_id], user_id) });
      }
    }
  }

  if (prev.amounts !== next.amounts) {
    const pa = prev.amounts ?? {};
    const na = next.amounts ?? {};
    for (const day of new Set([...Object.keys(pa), ...Object.keys(na)])) {
      const a = pa[day] ?? {};
      const b = na[day] ?? {};
      if (a === b) continue;
      for (const habit_id of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const key = `habit_amounts:${day}:${habit_id}`;
        if (b[habit_id] === undefined) ops.push({ table: 'habit_amounts', kind: 'delete', key, day, habit_id });
        else if (a[habit_id] !== b[habit_id]) ops.push({ table: 'habit_amounts', kind: 'upsert', key, row: { user_id, day, habit_id, amount: b[habit_id] } });
      }
    }
  }

  if (prev.reflections !== next.reflections) {
    const a = prev.reflections ?? {};
    const b = next.reflections ?? {};
    for (const day of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const key = `reflections:${day}`;
      if (!b[day]) ops.push({ table: 'reflections', kind: 'delete', key, day });
      else if (a[day] !== b[day]) ops.push({ table: 'reflections', kind: 'upsert', key, row: { user_id, day, text: b[day] } });
    }
  }

  if (prev.expenses !== next.expenses) {
    const before = new Map((prev.expenses ?? []).map((e) => [e.id, e]));
    for (const e of next.expenses ?? []) {
      if (before.get(e.id) !== e) ops.push({ table: 'expenses', kind: 'upsert', key: `expenses:${e.id}`, row: expenseToRow(e, user_id) });
      before.delete(e.id);
    }
    for (const id of before.keys()) ops.push({ table: 'expenses', kind: 'delete', key: `expenses:${id}`, id });
  }

  if (prev.smokes !== next.smokes) {
    const before = new Map((prev.smokes ?? []).map((e) => [e.id, e]));
    for (const e of next.smokes ?? []) {
      if (before.get(e.id) !== e) ops.push({ table: 'smoke_events', kind: 'upsert', key: `smoke_events:${e.id}`, row: smokeToRow(e, user_id) });
      before.delete(e.id);
    }
    for (const id of before.keys()) ops.push({ table: 'smoke_events', kind: 'delete', key: `smoke_events:${id}`, id });
  }

  if (prev.weeklyReviews !== next.weeklyReviews) {
    const a = prev.weeklyReviews ?? {};
    const b = next.weeklyReviews ?? {};
    for (const [week_start, r] of Object.entries(b)) {
      if (a[week_start] === r) continue;
      ops.push({
        table: 'weekly_reviews',
        kind: 'upsert',
        key: `weekly_reviews:${week_start}`,
        row: { user_id, week_start, went_well: r.wentWell || null, change: r.change || null, experiment: r.experiment || null },
      });
    }
  }

  return ops;
}

/** Every row in a snapshot, as upserts — used to upload local data to an empty account. */
export function fullUpload(s: Snapshot, user_id: string, timezone: string): Op[] {
  const empty: Snapshot = { habits: [], plans: [], logs: {}, startDay: undefined, onboarded: false };
  return diff(empty, s, user_id, timezone);
}
