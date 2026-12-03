import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, emojiFor, withDefaults } from './money';

describe('categories', () => {
  it('adds new built-in categories to the ones you saved, keeps yours and Other last', () => {
    const saved = [{ id: 'rent', name: 'Rent', emoji: '🏠', budget: 30000 }, { id: 'c-pets', name: 'Pets', emoji: '🐶' }, { id: 'other', name: 'Other', emoji: '❓' }];
    const out = withDefaults(saved);
    expect(out[0]).toEqual(saved[0]);
    expect(out.some((c) => c.id === 'family')).toBe(true);
    expect(out[out.length - 1].id).toBe('other');
    expect(out.filter((c) => c.id === 'rent')).toHaveLength(1);
  });
  it("doesn't bring back one you removed", () => {
    expect(withDefaults([{ id: 'rent', name: 'Rent', emoji: '🏠' }], ['fitness']).some((c) => c.id === 'fitness')).toBe(false);
    expect(withDefaults(undefined).length).toBe(DEFAULT_CATEGORIES.length);
  });
});

describe('category emoji', () => {
  it('picks a fitting emoji, and upgrades your plain 🏷️ ones', () => {
    expect(emojiFor('Nutrition')).toBe('🥗');
    expect(emojiFor('Health & Nutrition')).toBe('🥗');
    const cats = withDefaults([{ id: 'c-1', name: 'Nutrition', emoji: '🏷️' }, { id: 'c-2', name: 'Zzz', emoji: '🏷️' }]);
    expect(cats.find((c) => c.id === 'c-1')?.emoji).toBe('🥗');
    expect(cats.find((c) => c.id === 'c-2')?.emoji).toBe('🏷️');
  });
});
