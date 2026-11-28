import { describe, expect, it } from 'vitest';
import { planImport, splitEmoji, toDay } from './mmImport';
import { DEFAULT_CATEGORIES } from './money';

const row = (Period: unknown, Category: string, INR: number, type = 'Exp.', Note = '') => ({ Period, Accounts: 'Cash', Category, Subcategory: '', Note, INR, 'Income/Expense': type, Description: '', Amount: INR, Currency: 'INR' });

describe('Money Manager import', () => {
  it('reads dates in the shapes the export uses', () => {
    expect(toDay(new Date(2026, 10, 11, 9, 30))).toBe('2026-11-11');
    expect(toDay('11/11/2026 09:30:00')).toBe('2026-11-11');
    expect(toDay('28/11/2026')).toBe('2026-11-28');
    expect(toDay('11/28/2026')).toBe('2026-11-28');
    expect(toDay('2026-11-05 10:00')).toBe('2026-11-05');
  });
  it('splits a leading emoji from the category name', () => {
    expect(splitEmoji('🍜 Eating Out')).toEqual({ emoji: '🍜', name: 'Eating Out' });
    expect(splitEmoji('Rent')).toEqual({ emoji: '', name: 'Rent' });
  });
  it('keeps expenses only, maps categories, adds new ones, and stops at the Sky start day', () => {
    const rows = [
      row('11/11/2026', 'Rent', 30000),
      row('11/11/2026', '🍜 Eating Out', 730, 'Exp.', 'Dinner'),
      row('11/11/2026', '🚑 Medical expenses', 22381),
      row('11/11/2026', 'Salary', 90000, 'Income'),
      row('10/11/2026', 'Transfer', 5000, 'Transfer-Out'),
      row('11/11/2026', '🍜 Eating Out', 730, 'Exp.', 'Dinner'),
      row('25/11/2026', 'Groceries', 120),
    ];
    const p = planImport(rows, DEFAULT_CATEGORIES, '2026-11-24');
    expect(p.expenses.map((e) => e.category)).toEqual(['rent', 'eating', 'medical', 'eating']);
    expect(new Set(p.expenses.map((e) => e.id)).size).toBe(4); // the same dinner twice stays two entries
    expect(p.total).toBe(30000 + 730 + 22381 + 730);
    expect(p.skipped).toBe(3);
    // Same file again → same ids (re-importing never duplicates)
    expect(planImport(rows, DEFAULT_CATEGORIES, '2026-11-24').expenses.map((e) => e.id)).toEqual(p.expenses.map((e) => e.id));
  });
  it('creates a category it has never seen', () => {
    const p = planImport([row('01/10/2026', '🐶 Pet care', 400)], DEFAULT_CATEGORIES, null);
    expect(p.newCategories).toEqual([{ id: 'petcare', name: 'Pet care', emoji: '🐶' }]);
  });
});
