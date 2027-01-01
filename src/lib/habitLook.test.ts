import { describe, expect, it } from 'vitest';
import { bestStreak, habitEmoji, habitFill, totalDone, weekReport } from './habitLook';
import type { Data } from '../types';

const base = (over: Partial<Data> = {}): Data => ({ habits: [], plans: [], logs: {}, startDay: '2026-12-01', amounts: {}, ...over }) as Data;

describe('habitEmoji', () => {
  it('picks from the name, keeps your own', () => {
    expect(habitEmoji({ name: 'Drink 3 L water' })).toBe('💧');
    expect(habitEmoji({ name: 'Guitar practice' })).toBe('🎸');
    expect(habitEmoji({ name: 'Workout' })).toBe('🏋️');
    expect(habitEmoji({ name: 'Something odd' })).toBe('🌱');
    expect(habitEmoji({ name: 'Workout', emoji: '🔥' })).toBe('🔥');
  });
});

describe('habitFill', () => {
  it('water by ml, weekly by ticks, combos by parts', () => {
    const water = { id: 'w', name: 'Drink 3 L water', createdDay: '2026-12-01' };
    const guitar = { id: 'g', name: 'Guitar', createdDay: '2026-12-01', perWeek: 3 };
    const combo = { id: 'c', name: 'Workout', createdDay: '2026-12-01', parts: [{ id: 'a', name: 'Gym', weight: 70 }, { id: 'b', name: 'Stretch', weight: 30 }] };
    const d = base({
      habits: [water, guitar, combo],
      amounts: { '2026-12-30': { w: 1500 } },
      logs: { '2026-12-29': { g: { status: 'done', at: 1 } }, '2026-12-30': { c: { status: 'done', at: 1, parts: ['a'] } } },
    });
    expect(habitFill(d, water, '2026-12-30')).toBe(0.5);
    expect(habitFill(d, guitar, '2026-12-30')).toBeCloseTo(1 / 3);
    expect(habitFill(d, combo, '2026-12-30')).toBeCloseTo(0.7);
  });
});

describe('streaks, totals, week report', () => {
  const h = { id: 'r', name: 'Read', createdDay: '2026-12-21' };
  const logs: Data['logs'] = {};
  for (const day of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25', '2026-12-26', '2026-12-27']) logs[day] = { r: { status: 'done', at: 1 } };
  const d = base({ habits: [h], logs });
  it('best streak and total', () => {
    expect(bestStreak(d, h, '2026-12-27')).toBe(3);
    expect(totalDone(d, h)).toBe(6);
  });
  it('week of Mon 21 Dec', () => {
    const r = weekReport(d, '2026-12-21', '2026-12-30');
    expect(r.done).toBe(6);
    expect(r.met).toBeCloseTo(6 / 7);
    expect(r.bestDay?.score).toBe(1);
    expect(r.bestStreak?.n).toBe(3);
  });
});
