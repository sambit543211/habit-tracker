/**
 * Import history from the Money Manager app's Excel / CSV export.
 * Columns are found by name, so small differences between versions don't matter:
 * Period/Date, Category, Note, Amount/INR, Income/Expense, Account(s).
 * Only expenses come in; income and transfers are skipped.
 */
import type { Expense, MoneyCategory } from '../types';
import { guessCategory } from './intent';
import { stableId } from './money';

export interface ImportPlan {
  expenses: Expense[];
  newCategories: MoneyCategory[];
  from: string | null;
  to: string | null;
  total: number;
  skipped: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** A date cell: a real Date, an Excel serial number, ISO text, or dd/mm/yyyy (India) text. */
export function toDay(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return key(v);
  if (typeof v === 'number' && v > 20000 && v < 80000) return key(new Date(Math.round((v - 25569) * 86400_000) + new Date().getTimezoneOffset() * 60_000));
  const s = String(v ?? '').trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (dmy) {
    let [a, b] = [+dmy[1], +dmy[2]];
    const y = dmy[3].length === 2 ? 2000 + +dmy[3] : +dmy[3];
    if (b > 12 && a <= 12) [a, b] = [b, a]; // it was mm/dd
    if (a < 1 || a > 31 || b < 1 || b > 12) return null;
    return `${y}-${pad(b)}-${pad(a)}`;
  }
  return null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '');
/** "🍜 Eating Out" → { emoji: '🍜', name: 'Eating Out' } */
export function splitEmoji(raw: string) {
  const s = raw.trim();
  const m = s.match(/^(\p{Extended_Pictographic}[\p{Extended_Pictographic}‍️\p{M}]*)\s*(.*)$/u);
  return m ? { emoji: m[1], name: m[2].trim() || m[1] } : { emoji: '', name: s };
}

export function planImport(rows: Record<string, unknown>[], categories: MoneyCategory[], before: string | null): ImportPlan {
  const cols = Object.keys(rows[0] ?? {});
  const col = (re: RegExp) => cols.find((c) => re.test(c.trim()));
  const cDate = col(/^(period|date|time)/i);
  const cCat = col(/^category/i);
  const cSub = col(/^sub ?category/i);
  const cNote = col(/^note/i);
  const cDesc = col(/^description|^memo/i);
  const cAmt = col(/^(inr|amount)$/i) ?? col(/amount|inr/i);
  const cType = col(/income.?\/.?expense|^type$/i);
  const cAcct = col(/^accounts?$/i);

  const cats = [...categories];
  const newCategories: MoneyCategory[] = [];
  const catFor = (raw: string) => {
    const { emoji, name } = splitEmoji(raw || 'Other');
    const exact = cats.find((c) => norm(c.name) === norm(name));
    if (exact) return exact.id;
    const guess = guessCategory(name, cats);
    if (guess) return guess;
    const id = norm(name).slice(0, 24) || 'other';
    const c = { id, name, emoji: emoji || '•' };
    cats.push(c);
    newCategories.push(c);
    return id;
  };

  const seen = new Map<string, number>();
  const expenses: Expense[] = [];
  let skipped = 0;
  for (const r of rows) {
    const type = String((cType && r[cType]) ?? 'Exp.');
    if (cType && !/^exp/i.test(type.trim())) {
      skipped++;
      continue;
    }
    const day = toDay(cDate ? r[cDate] : null);
    const amount = Math.round(Math.abs(Number(String((cAmt && r[cAmt]) ?? '').replace(/[^\d.-]/g, ''))) * 100) / 100;
    if (!day || !(amount > 0) || (before && day >= before)) {
      skipped++;
      continue;
    }
    const category = catFor(String((cCat && r[cCat]) ?? ''));
    const note = [cNote && r[cNote], cSub && r[cSub], cDesc && r[cDesc]].map((x) => String(x ?? '').trim()).filter(Boolean)[0];
    const base = `mm:${day}:${amount}:${category}:${note ?? ''}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    expenses.push({
      id: stableId(`${base}:${n}`),
      day,
      amount,
      category,
      note: note?.slice(0, 80),
      mode: cAcct ? String(r[cAcct] ?? '').trim() || undefined : undefined,
      source: 'import',
      at: new Date(`${day}T12:00:00`).getTime(),
    });
  }
  const days = expenses.map((e) => e.day).sort();
  return {
    expenses,
    newCategories,
    from: days[0] ?? null,
    to: days[days.length - 1] ?? null,
    total: Math.round(expenses.reduce((s, e) => s + e.amount, 0)),
    skipped,
  };
}

/** Read an .xlsx / .xls / .csv file into rows (first sheet, header row first). */
export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}
