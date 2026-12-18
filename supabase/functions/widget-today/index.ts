// Supabase Edge Function: today's habits and plans for the Sky Home Screen widget (Scriptable on iPhone).
// Read-only. Auth: the person's own Sky key (header x-sky-key), the same key the Siri / SMS shortcuts use,
// stored only as a SHA-256 hash in profiles.shortcut_key_hash. Nothing here writes.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CUTOFF_HOUR = 2;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The habit day (ends at 2 am) and the clock hour, in the person's time zone. */
function nowIn(tz: string) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  } catch {
    return nowIn('UTC');
  }
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour'));
  return { day: hour < CUTOFF_HOUR ? addDays(date, -1) : date, hour };
}

/** Same rule as src/lib/water.ts */
const waterTarget = (name: string) => {
  const n = name.toLowerCase();
  if (!/water|hydrat|\bdrink\b|\bh2o\b/.test(n)) return null;
  const l = n.match(/(\d+(?:[.,]\d+)?)\s*(?:l|ltr|litres?|liters?)\b/);
  if (l) return Math.round(parseFloat(l[1].replace(',', '.')) * 1000);
  const ml = n.match(/(\d{3,4})\s*ml\b/);
  if (ml) return +ml[1];
  const g = n.match(/(\d+)\s*glass/);
  return g ? +g[1] * 250 : 2000;
};

type Part = { id: string; name: string; weight: number };
type HabitRow = { id: string; name: string; parts: Part[] | null; per_week: number | null; position: number | null; created_day: string };
type LogRow = { habit_id: string; day: string; status: 'done' | 'missed'; miss: { reason?: string } | null; parts: string[] | null };
type PlanRow = { id: string; title: string; day: string; must: boolean; status: string; start_time: string | null; duration_min: number | null };

Deno.serve(async (req) => {
  const key = req.headers.get('x-sky-key')?.trim();
  if (!key || key.length < 20) return json({ error: 'Sky key missing' }, 401);
  const { data: profile } = await db.from('profiles').select('user_id,timezone,display_name').eq('shortcut_key_hash', await sha256(key)).maybeSingle();
  if (!profile) return json({ error: "That Sky key isn't valid any more. Copy your key again in Sky → Me → Settings." }, 401);
  const user = profile.user_id as string;
  const { day, hour } = nowIn(profile.timezone || 'UTC');
  // Weekly targets count Monday to Sunday.
  const dow = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(day, -dow);
  const next = addDays(day, 1);

  const [{ data: habitRows, error: e1 }, { data: logRows }, { data: amountRows }, { data: planRows, error: e2 }] = await Promise.all([
    db.from('habits').select('id,name,parts,per_week,position,created_day').eq('user_id', user).is('archived_day', null).lte('created_day', day),
    db.from('habit_logs').select('habit_id,day,status,miss,parts').eq('user_id', user).gte('day', monday).lte('day', day),
    db.from('habit_amounts').select('habit_id,amount').eq('user_id', user).eq('day', day),
    db.from('plans').select('id,title,day,must,status,start_time,duration_min').eq('user_id', user).in('day', hour < CUTOFF_HOUR ? [day, next] : [day]),
  ]);
  if (e1 || e2) return json({ error: "Couldn't read your day" }, 500);

  const logs = (logRows ?? []) as LogRow[];
  const todayLog = new Map(logs.filter((l) => l.day === day).map((l) => [l.habit_id, l]));
  const ml = new Map(((amountRows ?? []) as { habit_id: string; amount: number }[]).map((a) => [a.habit_id, a.amount]));

  let credit = 0;
  let counted = 0;
  const habits = ((habitRows ?? []) as HabitRow[])
    .sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.created_day.localeCompare(b.created_day))
    .map((h) => {
      const log = todayLog.get(h.id);
      const skipped = log?.status === 'missed' && log.miss?.reason === 'skip';
      const state = skipped ? 'skipped' : (log?.status ?? 'open');
      const target = waterTarget(h.name);
      let share = state === 'done' ? 1 : 0;
      if (state === 'done' && h.parts?.length && log?.parts) share = Math.min(1, h.parts.filter((p) => log.parts!.includes(p.id)).reduce((n, p) => n + p.weight, 0) / 100);
      if (state === 'open' && target) share = Math.min(1, (ml.get(h.id) ?? 0) / target);
      // Same as the app's score: skipped days and weekly habits not done today don't count.
      if (!skipped && (!h.per_week || state === 'done')) {
        counted++;
        credit += share;
      }
      return {
        name: h.name,
        state,
        share: Math.round(share * 100) / 100,
        ...(h.per_week ? { week: { done: logs.filter((l) => l.habit_id === h.id && l.status === 'done').length, target: h.per_week } } : {}),
        ...(target ? { water: { ml: ml.get(h.id) ?? 0, target } } : {}),
      };
    });

  const plans = ((planRows ?? []) as PlanRow[])
    .filter((p) => p.status !== 'carried')
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99') || Number(b.must) - Number(a.must))
    .map((p) => ({ title: p.title, day: p.day === day ? 'today' : 'next', state: p.status === 'pending' ? 'open' : p.status, must: p.must, start: p.start_time?.slice(0, 5) ?? null, minutes: p.duration_min ?? null }));
  const todayPlans = plans.filter((p) => p.day === 'today');
  const plansDone = todayPlans.filter((p) => p.state === 'done').length;

  // Efficacy: 50% habits + 50% plans, or whichever side exists (as in the app).
  const hp = counted ? credit / counted : null;
  const pp = todayPlans.length ? plansDone / todayPlans.length : null;
  const score = hp === null && pp === null ? null : Math.round(((hp ?? pp!) + (pp ?? hp!)) * 50);

  return json({
    day,
    name: (profile.display_name as string | null)?.split(/\s+/)[0] ?? null,
    score,
    habits,
    plans,
    counts: { habitsDone: habits.filter((h) => h.state === 'done').length, habitsTotal: counted, plansDone, plansTotal: todayPlans.length },
  });
});
