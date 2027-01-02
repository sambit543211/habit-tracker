import type { Expense, MoneyCategory, MoneySettings } from '../types';

/** Starting categories (from a typical Indian money manager). Editable in Budget. */
export const DEFAULT_CATEGORIES: MoneyCategory[] = [
  { id: 'rent', name: 'Rent', emoji: '🏠' },
  { id: 'groceries', name: 'Groceries', emoji: '🥒' },
  { id: 'eating', name: 'Eating Out', emoji: '🍜' },
  { id: 'transport', name: 'Transport & Fuel', emoji: '🚕' },
  { id: 'bills', name: 'Bills/Utilities', emoji: '🧾' },
  { id: 'medical', name: 'Medical', emoji: '💊' },
  { id: 'shopping', name: 'Shopping', emoji: '🛍️' },
  { id: 'subscriptions', name: 'Subscriptions', emoji: '📺' },
  { id: 'drinks', name: 'Drinks/Alcohol', emoji: '🍺' },
  { id: 'trips', name: 'Trips & Experiences', emoji: '🏝️' },
  { id: 'entertainment', name: 'Entertainment', emoji: '🎬' },
  { id: 'grooming', name: 'Grooming', emoji: '💈' },
  { id: 'laundry', name: 'Laundry', emoji: '🧺' },
  { id: 'investments', name: 'Investments', emoji: '📈' },
  { id: 'family', name: "Mom's Expense", emoji: '💝' },
  { id: 'fitness', name: 'Fitness', emoji: '🏋️' },
  { id: 'household', name: 'Household', emoji: '🧹' },
  { id: 'education', name: 'Education', emoji: '📚' },
  { id: 'gifts', name: 'Gifts & Donations', emoji: '🎁' },
  { id: 'emi', name: 'EMI & Insurance', emoji: '🏦' },
  { id: 'other', name: 'Other', emoji: '❓' },
];

export const DEFAULT_MODES = ['UPI', 'Cash', 'Card', 'Amazon Pay'];

export const DEFAULT_MONEY: MoneySettings = { categories: DEFAULT_CATEGORIES, modes: DEFAULT_MODES, merchants: {} };

/** Your categories, plus any built-in ones added since you saved yours (unless you removed them). "Other" stays last. */
/** A sensible emoji for a category from its name ("Pet food" → 🐶, "Nutrition" → 🥗). */
export function emojiFor(name: string) {
  const n = name.toLowerCase();
  const map: [RegExp, string][] = [
    [/nutri|diet|protein|supplement|salad|fruit|healthy food|wellness/, '🥗'], [/pet|dog|cat/, '🐶'], [/baby|kid|child|school/, '🧒'], [/car|fuel/, '🚗'],
    [/bike|scooter/, '🏍️'], [/office|work|business/, '💼'], [/travel|flight|trip/, '✈️'], [/coffee|tea|chai/, '☕'], [/food|meal|snack/, '🍲'],
    [/health|doctor|medic/, '🩺'], [/phone|mobile/, '📱'], [/game|play/, '🎮'], [/book|study|course/, '📚'], [/gift|donat/, '🎁'],
    [/home|house|maid/, '🏠'], [/mom|mother|family|parent|dad/, '💝'], [/gym|fit|sport/, '🏋️'], [/cloth|fashion/, '👕'],
    [/beauty|makeup|salon/, '💄'], [/smok|cigar/, '🚬'], [/party|friend/, '🎉'], [/loan|emi|bank/, '🏦'], [/music|guitar|concert/, '🎸'],
  ];
  return map.find(([re]) => re.test(n))?.[1] ?? '🏷️';
}

export function withDefaults(saved: MoneyCategory[] | undefined, hidden: string[] = []): MoneyCategory[] {
  if (!saved?.length) return DEFAULT_CATEGORIES.filter((c) => !hidden.includes(c.id));
  // Your own categories made with the plain 🏷️ get a fitting emoji once Sky knows one ("Nutrition" → 🥗).
  saved = saved.map((c) => (c.id.startsWith('c-') && (!c.emoji || c.emoji === '🏷️') && emojiFor(c.name) !== '🏷️' ? { ...c, emoji: emojiFor(c.name) } : c));
  const have = new Set(saved.map((c) => c.id));
  const add = DEFAULT_CATEGORIES.filter((c) => !have.has(c.id) && !hidden.includes(c.id));
  const other = saved.filter((c) => c.id === 'other');
  return [...saved.filter((c) => c.id !== 'other'), ...add.filter((c) => c.id !== 'other'), ...other, ...add.filter((c) => c.id === 'other')];
}

export const moneyOf = (m?: MoneySettings): MoneySettings => ({
  categories: withDefaults(m?.categories, m?.hidden),
  hidden: m?.hidden,
  modes: m?.modes?.length ? m.modes : DEFAULT_MODES,
  merchants: m?.merchants ?? {},
  budget: m?.budget,
  favorites: m?.favorites ?? [],
});

/** The month's budget: your overall number, or your category budgets added up. 0 = none set. */
export const monthBudget = (m: MoneySettings) => m.budget || m.categories.reduce((n, c) => n + (c.budget ?? 0), 0);

/** A stable id (UUID-shaped) from a string, so a repeat added on two phones is still one entry. */
export function stableId(key: string) {
  let out = '';
  for (let round = 0; round < 4; round++) {
    let h = 0x811c9dc5 ^ round;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-4${out.slice(13, 16)}-a${out.slice(17, 20)}-${out.slice(20, 32)}`;
}

/** Repeating favourites due by `today` this month that aren't in yet. */
export function dueRepeats(m: MoneySettings, expenses: Expense[], today: string) {
  const month = monthOf(today);
  const have = new Set(expenses.map((e) => e.id));
  return (m.favorites ?? [])
    .filter((f) => f.monthlyDay && Number(today.slice(8)) >= f.monthlyDay)
    .map((f) => ({ f, id: stableId(`repeat:${f.id}:${month}`), day: `${month}-${String(Math.min(f.monthlyDay!, 28)).padStart(2, '0')}` }))
    .filter((r) => !have.has(r.id));
}

/** ₹1,23,456 (Indian grouping); paise only when there are any. */
export const inr = (n: number) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

/** "2026-11" from "2026-11-24" */
export const monthOf = (day: string) => day.slice(0, 7);

export const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

export const monthLabel = (month: string) =>
  new Date(`${month}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

export const sum = (xs: Expense[]) => Math.round(xs.reduce((n, e) => n + e.amount, 0) * 100) / 100;

/** Spending per category for a month, biggest first. `null` key = still to sort. */
export function byCategory(expenses: Expense[], month: string) {
  const out = new Map<string, number>();
  for (const e of expenses) if (monthOf(e.day) === month) out.set(e.category ?? '', (out.get(e.category ?? '') ?? 0) + e.amount);
  return [...out.entries()].map(([id, amount]) => ({ id, amount: Math.round(amount * 100) / 100 })).sort((a, b) => b.amount - a.amount);
}

/** Spent in `month` up to and including the same day-of-month as `upTo` ("this point last month"). */
export const spentByDay = (expenses: Expense[], month: string, dayOfMonth: number) =>
  sum(expenses.filter((e) => monthOf(e.day) === month && Number(e.day.slice(8)) <= dayOfMonth));

/** A shop name to remember: lower-case, no punctuation, first two words ("Blinkit Commerce Pvt" → "blinkit commerce"). */
export const merchantKey = (note?: string) =>
  (note ?? '')
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(' ');

/** Colours for the donut, in category order. */
export const CAT_COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#a9e34b', '#69db7c', '#38d9a9', '#3bc9db', '#4dabf7', '#748ffc', '#9775fa', '#da77f2', '#f783ac', '#e599f7', '#94d82d', '#868e96'];

/** What counts toward totals, stats and budgets: sorted and not marked "don't count". */
export const counted = (xs: Expense[]) => xs.filter((e) => e.category && !e.excluded);

/** Where an entry came from, for the little badge. */
export const sourceLabel = (e: Expense) =>
  e.source === 'sms' ? (e.linked ? '📩 Bank SMS · matched ✓' : '📩 Bank SMS') : e.source === 'voice' ? (e.linked ? '🎙 Voice · bank ✓' : '🎙 Voice') : e.linked ? '✍️ You · bank ✓' : '✍️ You';

const H12 = 12 * 3600 * 1000;
/** Possibly the same payment logged twice (yours + the bank's): same amount, close in time. Different amounts are never paired. */
export function samePaymentPairs(xs: Expense[]) {
  const bank = xs.filter((e) => e.source === 'sms' && !e.linked && !e.excluded);
  const mine = xs.filter((e) => e.source !== 'sms' && !e.linked && !e.excluded);
  const used = new Set<string>();
  const pairs: { mine: Expense; bank: Expense }[] = [];
  for (const b of bank)
    for (const m of mine) {
      if (used.has(m.id) || used.has(b.id)) continue;
      const close = Math.abs(m.at - b.at) <= H12 || m.day === b.day;
      if (close && m.amount === b.amount) {
        pairs.push({ mine: m, bank: b });
        used.add(m.id).add(b.id);
      }
    }
  return pairs;
}

/** Where money comes in from. Income is stored with kind 'income' and left out of every spend total. */
export const INCOME_CATS: MoneyCategory[] = [
  { id: 'in-salary', name: 'Salary', emoji: '💼' },
  { id: 'in-freelance', name: 'Freelance', emoji: '💻' },
  { id: 'in-rent', name: 'Rent in', emoji: '🏠' },
  { id: 'in-refund', name: 'Refund', emoji: '↩️' },
  { id: 'in-gift', name: 'Gift', emoji: '🎁' },
  { id: 'in-interest', name: 'Interest', emoji: '📈' },
  { id: 'in-other', name: 'Other', emoji: '💵' },
];
export const isIncome = (e: Pick<Expense, 'kind'>) => e.kind === 'income';
export const incomeCat = (id?: string) => INCOME_CATS.find((c) => c.id === id) ?? INCOME_CATS[INCOME_CATS.length - 1];
/** Money in for a month */
export const incomeIn = (xs: Expense[], month: string) => xs.filter((e) => isIncome(e) && e.day.slice(0, 7) === month).reduce((n, e) => n + e.amount, 0);
