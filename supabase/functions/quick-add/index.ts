// Supabase Edge Function: "Hey Siri, Sky …" quick-add, called by an Apple Shortcut.
// Auth: the person's own key (header x-sky-key), stored only as a SHA-256 hash in profiles.shortcut_key_hash.
// Understanding: AI (ai.ts) when GROQ_API_KEY (free) or ANTHROPIC_API_KEY is set — free speech, several things at once,
// "paid the gas bill" ticks that plan. Without it, or if it fails, the rules in intent.ts
// (a copy of src/lib/intent.ts, which has the tests):
//   "drank 1 litre", "two glasses of water"         → adds water (ticks it at the target)
//   "I meditated", "went to the gym", "done reading" → ticks the matching habit
//   "skip gym today"                                 → skips it, streak safe
//   anything else, e.g. "Gym tomorrow at 7pm 1h"     → adds a plan
// Replies with one short sentence for Siri to read out.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parsePlan, splitPlans } from './parsePlan.ts';
import { detectIntent, habitScore, isSpendTalk, parseBankSms, parseSpends, sortAnswer } from './intent.ts';
import { understand, type Action } from './ai.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CUTOFF_HOUR = 2;

const say = (text: string, status = 200) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Today's habit day in the person's time zone (the day ends at 2 am). */
function todayIn(tz: string, cutoff = CUTOFF_HOUR) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  } catch {
    return todayIn('UTC', cutoff);
  }
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return Number(get('hour')) < cutoff ? addDays(date, -1) : date;
}

/** "19:30" + 60 → "20:30" */
const endOf = (start: string, min: number) => {
  const m = (Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + min) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const fmt = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};

/** Water target in ml from the habit's name (same rule as the app). */
const waterTarget = (name: string) => {
  const n = name.toLowerCase();
  if (!/water|hydrat|\bdrink\b/.test(n)) return null;
  const l = n.match(/(\d+(?:[.,]\d+)?)\s*(?:l|ltr|litres?|liters?)\b/);
  if (l) return Math.round(parseFloat(l[1].replace(',', '.')) * 1000);
  const ml = n.match(/(\d{3,4})\s*ml\b/);
  if (ml) return +ml[1];
  const g = n.match(/(\d+)\s*glass/);
  return g ? +g[1] * 250 : 2000;
};

/** Same ids/names as DEFAULT_CATEGORIES in src/lib/money.ts (used until the person edits their own). */
const DEFAULT_CATS = [
  ['rent', 'Rent'], ['groceries', 'Groceries'], ['eating', 'Eating Out'], ['transport', 'Transport & Fuel'], ['bills', 'Bills/Utilities'],
  ['medical', 'Medical'], ['shopping', 'Shopping'], ['subscriptions', 'Subscriptions'], ['drinks', 'Drinks/Alcohol'], ['trips', 'Trips & Experiences'],
  ['entertainment', 'Entertainment'], ['grooming', 'Grooming'], ['laundry', 'Laundry'], ['investments', 'Investments'],
  ['family', "Mom's Expense"], ['fitness', 'Fitness'], ['household', 'Household'], ['education', 'Education'], ['gifts', 'Gifts & Donations'],
  ['emi', 'EMI & Insurance'], ['other', 'Other'],
].map(([id, name]) => ({ id, name }));

/** Same as emojiFor in src/lib/money.ts */
const emojiFor = (name: string) => {
  const n = name.toLowerCase();
  const map: [RegExp, string][] = [
    [/nutri|diet|protein|supplement|salad|fruit|healthy food|wellness/, '🥗'], [/pet|dog|cat/, '🐶'], [/baby|kid|child|school/, '🧒'], [/car|fuel/, '🚗'],
    [/bike|scooter/, '🏍️'], [/office|work|business/, '💼'], [/travel|flight|trip/, '✈️'], [/coffee|tea|chai/, '☕'], [/food|meal|snack/, '🍲'],
    [/health|doctor|medic/, '🩺'], [/phone|mobile/, '📱'], [/game|play/, '🎮'], [/book|study|course/, '📚'], [/gift|donat/, '🎁'],
    [/home|house|maid/, '🏠'], [/mom|mother|family|parent|dad/, '💝'], [/gym|fit|sport/, '🏋️'], [/cloth|fashion/, '👕'],
    [/beauty|makeup|salon/, '💄'], [/smok|cigar/, '🚬'], [/party|friend/, '🎉'], [/loan|emi|bank/, '🏦'], [/music|guitar|concert/, '🎸'],
  ];
  return map.find(([re]) => re.test(n))?.[1] ?? '🏷️';
};

const rupees = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
/** Same as merchantKey in src/lib/money.ts */
const merchantKey = (note?: string | null) =>
  (note ?? '').toLowerCase().replace(/@.*$/, '').replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).slice(0, 2).join(' ');

/** "Thursday 2026-11-19 10:13" in the person's time zone, for the AI. */
function nowIn(tz: string) {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

/** The rule-based understanding, as actions. */
function fromRules(text: string, habits: { id: string; name: string }[], wakeHour: number): Action[] {
  const i = detectIntent(text, habits);
  if (i.kind === 'water') return [{ type: 'water', ml: Math.min(5000, i.ml) }];
  if (i.kind === 'habit') return [{ type: i.action === 'skip' ? 'habit_skip' : 'habit_done', habit_id: i.habit.id }];
  const p = parsePlan(i.text, wakeHour);
  return [{ type: 'plan', title: p.title, day: p.when === 'tomorrow' ? 'tomorrow' : 'today', start: p.start ?? null, duration_min: p.duration ?? null }];
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return say('Send a POST with {"text": "…"}', 405);
  const key = req.headers.get('x-sky-key')?.trim();
  if (!key || key.length < 20) return say('Sky key missing. Set it up in Sky → Me → Settings → Siri.', 401);
  const { data: profile } = await db.from('profiles').select('user_id,timezone,wake_time,money,quit').eq('shortcut_key_hash', await sha256(key)).maybeSingle();
  if (!profile) return say("That Sky key isn't valid any more. Make a new one in Sky → Me → Settings → Siri.", 401);

  let text = '';
  let source = '';
  // menu: true → when Sky asks "what was it?", the reply is the question on line 1 and one choice per line after it,
  // for the shortcut's "Choose from List" (tap instead of typing).
  let menu = false;
  try {
    const body = await req.json();
    text = String(body?.text ?? '').trim();
    source = String(body?.source ?? '');
    menu = body?.menu === true || body?.menu === 'true' || body?.menu === 1;
  } catch {
    text = (await req.text().catch(() => '')).trim();
  }
  if (!text) return say("I didn't catch that. Try: Gym tomorrow at 7.");
  const user = profile.user_id as string;
  const today = todayIn(profile.timezone || 'UTC');
  // Money follows the calendar (like the bank): a payment at 1 am belongs to the new day.
  const calToday = todayIn(profile.timezone || 'UTC', 0);

  // ---------- Money ----------
  type Money = { categories?: { id: string; name: string; emoji?: string; words?: string[] }[]; merchants?: Record<string, string>; hidden?: string[] } | null;
  const money = (profile.money ?? null) as Money;
  // Your categories (with your own words), plus built-in ones added since — same rule as the app.
  const hiddenCats = money?.hidden ?? [];
  const saved = (money?.categories ?? []).map((c) => ({ id: c.id, name: c.name, words: c.words }));
  const categories = [
    ...saved.filter((c) => c.id !== 'other'),
    ...DEFAULT_CATS.filter((d) => d.id !== 'other' && !saved.some((c) => c.id === d.id) && !hiddenCats.includes(d.id)),
    ...(saved.find((c) => c.id === 'other') ? [saved.find((c) => c.id === 'other')!] : hiddenCats.includes('other') ? [] : [DEFAULT_CATS[DEFAULT_CATS.length - 1]]),
  ];
  const merchants = money?.merchants ?? {};
  const catName = (id?: string | null) => categories.find((c) => c.id === id)?.name ?? 'Other';
  const EMOJI: Record<string, string> = {
    rent: '🏠', groceries: '🥒', eating: '🍜', transport: '🚕', bills: '🧾', medical: '💊', shopping: '🛍️', subscriptions: '📺',
    drinks: '🍺', trips: '🏝️', entertainment: '🎬', grooming: '💈', laundry: '🧺', investments: '📈', family: '💝', fitness: '🏋️',
    household: '🧹', education: '📚', gifts: '🎁', emi: '🏦', other: '❓',
  };
  const emojiOf = (id: string) => money?.categories?.find((c) => c.id === id)?.emoji || EMOJI[id] || '•';
  /** The question, then one tappable choice per line: special answers first, then your categories, most used first. */
  const asMenu = async (question: string, first: string[], hint?: string) => {
    const { data } = await db.from('expenses').select('category').eq('user_id', user).gte('day', addDays(today, -60)).not('category', 'is', null);
    const uses = new Map<string, number>();
    for (const r of (data ?? []) as { category: string }[]) uses.set(r.category, (uses.get(r.category) ?? 0) + 1);
    const cats = [...categories].sort((a, b) => (b.id === hint ? 1 : 0) - (a.id === hint ? 1 : 0) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
    return say([question, ...first, ...cats.map((c) => `${emojiOf(c.id)} ${c.name}`), "❌ Don't count"].join('\n'));
  };
  const learn = async (note: string | null | undefined, category: string | null | undefined) => {
    const key = merchantKey(note);
    if (!key || !category || merchants[key] === category) return;
    merchants[key] = category;
    await db.from('profiles').update({ money: { ...(money ?? {}), merchants } }).eq('user_id', user);
  };

  const HOURS_12 = 12 * 3600 * 1000;
  type Row = { id: string; amount: number | string; category: string | null; note: string | null; payee: string | null; mode: string | null; source: string; at: string; linked: boolean; excluded: boolean };
  const recent = async (amount: number) => {
    const { data } = await db.from('expenses').select('id,amount,category,note,payee,mode,source,at,linked,excluded').eq('user_id', user).eq('amount', amount).gte('at', new Date(Date.now() - HOURS_12).toISOString());
    return ((data ?? []) as Row[]).filter((r) => !r.excluded).sort((a, b) => (a.at < b.at ? 1 : -1));
  };

  // A bank / UPI SMS forwarded by an iPhone automation. It never picks a category itself — it asks.
  const sms = source === 'sms' || /\b(a\/c|acct|account|upi ref|ref no|avl bal|avl lmt)\b/i.test(text) ? parseBankSms(text) : null;
  if (source === 'sms' && !sms) return say('Not a debit — nothing logged.');
  if (sms) {
    const ref = await sha256(text);
    const { data: seen } = await db.from('expenses').select('id').eq('user_id', user).eq('sms_ref', ref).maybeSingle();
    if (seen) return say('Already logged.');
    const day = sms.date && sms.date <= calToday && sms.date >= addDays(calToday, -7) ? sms.date : calToday;
    const to = sms.merchant ? ` to ${sms.merchant}` : '';
    // You may have logged it yourself already (Siri or the app): same amount, last 12 hours → ask, don't assume.
    const mine = (await recent(sms.amount)).find((r) => r.source !== 'sms' && !r.linked);
    const { error } = await db.from('expenses').insert({
      id: crypto.randomUUID(),
      user_id: user,
      day,
      amount: sms.amount,
      category: null,
      mode: sms.mode ?? 'UPI',
      note: null,
      payee: sms.merchant ?? null,
      source: 'sms',
      sms_ref: ref,
      at: new Date().toISOString(),
    });
    if (error?.code === '23505') return say('Already logged.');
    if (error) return say("Sorry, I couldn't log that payment.", 500);
    const hint = merchants[merchantKey(sms.merchant)];
    if (mine) {
      const q = `${rupees(sms.amount)}${to} — has this been recorded already as your ${rupees(sms.amount)} ${catName(mine.category)} entry?`;
      return menu ? asMenu(`${q} If not, what was it?`, ['✅ Yes, same payment'], hint) : say(`${q} Say yes if it's the same, otherwise what was it?`);
    }
    return menu
      ? asMenu(`${rupees(sms.amount)}${to} — what was it?`, [], hint)
      : say(`${rupees(sms.amount)}${to} — what was it?${hint ? ` Last time: ${catName(hint)}.` : ''}`);
  }

  // Your answer to "what was it?" (sent by the SMS shortcut): files the latest bank payment waiting to be sorted.
  if (source === 'sort') {
    const { data } = await db.from('expenses').select('id,amount,payee,mode,sms_ref,at,excluded').eq('user_id', user).eq('source', 'sms').is('category', null);
    const r = ((data ?? []) as unknown as (Row & { sms_ref: string | null })[]).filter((x) => !x.excluded).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    if (!r) return say('Nothing is waiting to be sorted.');
    const amount = rupees(Number(r.amount));
    const ans = sortAnswer(text, categories, merchants);
    if (ans?.kind === 'drop') {
      await db.from('expenses').update({ excluded: true }).eq('user_id', user).eq('id', r.id);
      return say(`Okay — ${amount} won't be counted.`);
    }
    // "Yes" when you'd already logged the same amount → it's one payment: keep yours, drop the bank copy.
    const mine = ans?.kind === 'same' ? (await recent(Number(r.amount))).find((x) => x.source !== 'sms' && !x.linked) : undefined;
    if (mine) {
      await db.from('expenses').delete().eq('user_id', user).eq('id', r.id);
      await db.from('expenses').update({ linked: true, sms_ref: r.sms_ref, payee: r.payee, mode: mine.mode ?? r.mode }).eq('user_id', user).eq('id', mine.id);
      return say(`Got it — same payment, kept once as ${catName(mine.category)} ✓`);
    }
    const hint = merchants[merchantKey(r.payee)];
    let category = ans?.kind === 'category' ? ans.id : ans?.kind === 'same' ? hint : undefined;
    // A name that isn't one of your categories ("nutrition") → make it a new category and file it there.
    const asked = text.trim().replace(/^[^a-z0-9]+/i, '');
    let made = '';
    if (!category && ans === null && !/^(no|nope|nah|none|nothing|cancel|later|idk|dunno|not sure|wait|stop|hmm+|ok|okay|test)$/i.test(asked) && /^[a-z][a-z &/'-]{2,23}$/i.test(asked) && asked.split(/\s+/).length <= 3) {
      const name = asked.replace(/\b[a-z]/g, (c) => c.toUpperCase());
      const id = `c-${crypto.randomUUID().slice(0, 8)}`;
      const saved = money?.categories?.length ? money.categories : categories.map((c) => ({ id: c.id, name: c.name, emoji: EMOJI[c.id] }));
      const next = [...saved.filter((c) => c.id !== 'other'), { id, name, emoji: emojiFor(name) }, ...saved.filter((c) => c.id === 'other')];
      await db.from('profiles').update({ money: { ...(money ?? {}), categories: next, merchants } }).eq('user_id', user);
      if (money) money.categories = next;
      categories.splice(categories.length - 1, 0, { id, name, words: undefined });
      category = id;
      made = `${emojiFor(name)} ${name}`;
    }
    if (!category) return say(`I didn't catch a category — ${amount} is waiting in To sort in Sky.`);
    await db.from('expenses').update({ category }).eq('user_id', user).eq('id', r.id);
    await learn(r.payee, category);
    return say(`${made ? `New category ${made}. ` : ''}Filed ${amount} as ${catName(category)}.${r.payee ? ` I'll remember ${r.payee}.` : ''}`);
  }

  // Quit smoking by voice: "Sky, craving" coaches you through it; "craving passed" logs the win.
  const quit = profile.quit as { enabled?: boolean; triggers?: { id: string; instead?: string }[] } | null;
  if (quit?.enabled && /\b(crav\w*|urge to smoke|want (?:a|to) smoke|need a (?:smoke|cigarette))\b/i.test(text)) {
    if (/\b(passed|gone|beat|beaten|over|done|resisted|didn'?t smoke)\b/i.test(text)) {
      await db.from('smoke_events').insert({ id: crypto.randomUUID(), user_id: user, day: today, at: new Date().toISOString(), kind: 'craving_passed' });
      const { count } = await db.from('smoke_events').select('kind', { count: 'exact', head: true }).eq('user_id', user).eq('kind', 'craving_passed').gte('day', addDays(today, -6));
      return say(`Craving beaten 💪 About 20 minutes of life won back.${count ? ` That's ${count} this week.` : ''}`);
    }
    const plans = (quit.triggers ?? []).filter((t) => t.instead).map((t) => t.instead!);
    const plan = plans.length ? ` Your plan: ${plans[Math.floor(Math.random() * plans.length)].replace(/\.$/, '')}.` : '';
    return say(`It peaks and fades in about 3 minutes. Breathe in for 4, out for 6.${plan} Drink a glass of water. When it passes, say "Sky, craving passed".`);
  }

  const wake = profile.wake_time ? String(profile.wake_time).slice(0, 5) : '08:00';
  const tz = profile.timezone || 'UTC';
  const [{ data: habitRows }, { data: planRows }] = await Promise.all([
    db.from('habits').select('id,name,parts').eq('user_id', user).is('archived_day', null),
    db.from('plans').select('id,title,day').eq('user_id', user).eq('status', 'pending').lte('day', addDays(today, 1)).gte('day', addDays(today, -14)),
  ]);
  type Part = { id: string; name: string; weight: number };
  const habits = (habitRows ?? []) as { id: string; name: string; parts: Part[] | null }[];
  // The AI sees combo parts too: "Workout + Stretch (parts: Workout, Stretch)".
  const forAi = habits.map((h) => ({ id: h.id, name: h.parts?.length ? `${h.name} (parts: ${h.parts.map((p) => p.name).join(', ')})` : h.name }));
  const plans = planRows ?? [];

  // 1) AI (Groq free tier or Claude, whichever secret is set) understands free speech, several things at once.
  // 2) Otherwise, or if it fails, the rules in intent.ts.
  let actions = await understand(text, { habits: forAi, plans, categories, now: nowIn(tz), wake });
  if (actions === null)
    actions = isSpendTalk(text, categories, merchants)
      ? parseSpends(text, categories, merchants).map((x) => ({ type: 'expense' as const, amount: x.amount, category: x.category ?? null, note: x.note ?? null, mode: x.mode ?? null, day: x.day }))
      : fromRules(text, forAi, Number(wake.slice(0, 2)));
  // Several timed plans in one breath ("7:30 to 8:30 pm gym and 8:30 to 9:30 shower…"): the plan reader checks the AI.
  // Same number of plans → keep the AI's titles, take the times from the reader; otherwise the reader's plans win.
  const listed = splitPlans(text, Number(wake.slice(0, 2)));
  const aiPlans = actions.filter((a) => a.type === 'plan');
  if (listed.length >= 2 && aiPlans.length >= 1 && aiPlans.length <= listed.length) {
    const asAction = (p: (typeof listed)[number], title = p.title): Action => ({
      type: 'plan',
      title,
      day: p.when === 'tomorrow' ? 'tomorrow' : aiPlans[0]?.type === 'plan' ? aiPlans[0].day : 'today',
      start: p.start ?? null,
      duration_min: p.duration ?? null,
    });
    const plansFixed = listed.map((p, i) => asAction(p, aiPlans.length === listed.length && aiPlans[i].type === 'plan' ? aiPlans[i].title : p.title));
    actions = [...actions.filter((a) => a.type !== 'plan'), ...plansFixed];
  } else if (aiPlans.length === 1 && listed.length < 2) {
    // One plan: if the AI's time is 12 hours off what was said ("7:30 pm" → 07:30), use what was said.
    const said = parsePlan(text, Number(wake.slice(0, 2)));
    const a = aiPlans[0];
    if (a.type === 'plan' && said.start && a.start && said.start !== a.start) {
      const diff = Math.abs(Number(said.start.slice(0, 2)) * 60 + Number(said.start.slice(3)) - (Number(a.start.slice(0, 2)) * 60 + Number(a.start.slice(3))));
      if (diff === 720) actions = actions.map((x) => (x === a ? { ...a, start: said.start! } : x));
    }
  }
  if (!actions.length) return say("I didn't catch anything to add. Try: Gym tomorrow at 7, or I drank a litre of water.");

  const said: string[] = [];
  const added: { title: string; day: string; start: string | null; dur: number | null }[] = [];
  for (const a of actions) said.push(await run(a));
  // Plans are read back together: "Added 3 plans for today: Gym 7:30 to 8:30 pm, …"
  if (added.length) {
    const when = (p: (typeof added)[number]) => (p.start ? `${p.dur ? `${fmt(p.start)} to ${fmt(endOf(p.start, p.dur))}` : `at ${fmt(p.start)}`}` : '');
    const days = [...new Set(added.map((p) => p.day))];
    said.push(
      added.length === 1
        ? `Added ${added[0].title}, ${added[0].day}${added[0].start ? ` ${when(added[0])}` : ''}.`
        : `Added ${added.length} plans for ${days.length === 1 ? days[0] : 'today and tomorrow'}: ${added.map((p) => `${p.title}${p.start ? ` ${when(p)}` : ''}`).join(', ')}.`,
    );
  }
  return say(said.filter(Boolean).join(' '));

  async function run(a: Action): Promise<string> {
    const at = new Date().toISOString();
    if (a.type === 'water') {
      const h = habits.find((x) => waterTarget(x.name));
      if (!h) return "You don't have a water habit yet — add one like Drink 3L water.";
      const target = waterTarget(h.name)!;
      const { data: cur, error } = await db.from('habit_amounts').select('amount').eq('user_id', user).eq('habit_id', h.id).eq('day', today).maybeSingle();
      if (error) return "Sorry, I couldn't log water right now.";
      const total = (cur?.amount ?? 0) + a.ml;
      await db.from('habit_amounts').upsert({ user_id: user, day: today, habit_id: h.id, amount: total, updated_at: at }, { onConflict: 'user_id,day,habit_id' });
      if (total >= target) await db.from('habit_logs').upsert({ user_id: user, day: today, habit_id: h.id, status: 'done', at }, { onConflict: 'user_id,day,habit_id' });
      const L = (n: number) => String(+(n / 1000).toFixed(1));
      return total >= target ? `Added ${a.ml} ml — water done for today!` : `Added ${a.ml} ml, ${L(total)} of ${L(target)} litres.`;
    }
    if (a.type === 'habit_done' || a.type === 'habit_skip') {
      const h = habits.find((x) => x.id === a.habit_id)!;
      if (a.type === 'habit_skip') {
        await db.from('habit_logs').upsert({ user_id: user, day: today, habit_id: h.id, status: 'missed', at, miss: { reason: 'skip' } }, { onConflict: 'user_id,day,habit_id' });
        return `${h.name} skipped today, streak safe.`;
      }
      if (h.parts && h.parts.length >= 2) {
        // Combo habit: tick the parts that were mentioned ("did my stretches" → Stretch); none named or "both" → all.
        const named = /\b(both|all|everything|whole)\b/i.test(text) ? [] : h.parts.filter((p) => habitScore(text, p.name) > 0);
        const ticked = (named.length ? named : h.parts).map((p) => p.id);
        const { data: cur } = await db.from('habit_logs').select('status,parts').eq('user_id', user).eq('habit_id', h.id).eq('day', today).maybeSingle();
        const had = cur?.status === 'done' ? ((cur.parts as string[] | null) ?? h.parts.map((p) => p.id)) : [];
        const now = [...new Set([...had, ...ticked])];
        await db.from('habit_logs').upsert({ user_id: user, day: today, habit_id: h.id, status: 'done', at, miss: null, parts: now }, { onConflict: 'user_id,day,habit_id' });
        const pct = h.parts.filter((p) => now.includes(p.id)).reduce((n, p) => n + p.weight, 0);
        const names = h.parts.filter((p) => ticked.includes(p.id)).map((p) => p.name).join(' and ');
        return pct >= 100 ? `${h.name} fully done.` : `${names} ticked — ${h.name} is at ${pct} percent, streak kept.`;
      }
      await db.from('habit_logs').upsert({ user_id: user, day: today, habit_id: h.id, status: 'done', at, miss: null }, { onConflict: 'user_id,day,habit_id' });
      return `${h.name} ticked.`;
    }
    if (a.type === 'expense') {
      // Learned shop beats a guess; nothing known → saved as "to sort".
      const category = (a.note && merchants[merchantKey(a.note)]) || a.category || null;
      const { error } = await db.from('expenses').insert({
        id: crypto.randomUUID(),
        user_id: user,
        day: a.day === 'yesterday' ? addDays(calToday, -1) : calToday,
        amount: a.amount,
        category,
        mode: a.mode,
        note: a.note,
        source: 'voice',
        at,
      });
      if (error) return `Sorry, I couldn't save ${rupees(a.amount)}.`;
      if (!category) return `${rupees(a.amount)}${a.note ? ` for ${a.note}` : ''} saved — pick a category in Sky.`;
      await learn(a.note, category);
      return `Added ${rupees(a.amount)} to ${catName(category)}${a.day === 'yesterday' ? ' for yesterday' : ''}.`;
    }
    if (a.type === 'plan_done') {
      const p = plans.find((x) => x.id === a.plan_id)!;
      await db.from('plans').update({ status: 'done' }).eq('user_id', user).eq('id', p.id);
      return `${p.title} marked done.`;
    }
    // "Today"/"tomorrow" as people say them: at 1 am, "today" is the new calendar day (it shows in Sky straight away).
    const day = a.day === 'tomorrow' ? addDays(calToday, 1) : calToday;
    const title = a.title.charAt(0).toUpperCase() + a.title.slice(1);
    const { error } = await db.from('plans').insert({
      id: crypto.randomUUID(),
      user_id: user,
      title,
      day,
      must: false,
      status: 'pending',
      carry_count: 0,
      created_at: at,
      start_time: a.start,
      duration_min: a.start ? Math.max(15, a.duration_min ?? 30) : null,
      remind_offset: a.start ? 10 : null,
    });
    if (error) return `Sorry, I couldn't save ${title}.`;
    added.push({ title, day: a.day, start: a.start, dur: a.start ? Math.max(15, a.duration_min ?? 30) : null });
    return '';
  }
});
