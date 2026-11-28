import { describe, expect, it } from 'vitest';
import { parsePlan, splitPlans } from './parsePlan';

describe('parsePlan', () => {
  it.each([
    ['Gym 7pm 1h', { title: 'Gym', start: '19:00', duration: 60 }],
    ['Call mom at 18:30 for 20 min', { title: 'Call mom', start: '18:30', duration: 20 }],
    ['Report 10-12', { title: 'Report', start: '10:00', duration: 120 }],
    ['Deep work 10am-12:30pm', { title: 'Deep work', start: '10:00', duration: 150 }],
    ['Read at 7 30m', { title: 'Read', start: '19:00', duration: 30 }], // before wake time → evening
    ['Run at 9 30m', { title: 'Run', start: '09:00', duration: 30 }],
    ['Standup 9:15am', { title: 'Standup', start: '09:15', duration: 30 }],
    ['Walk 7.30 pm 1.5h', { title: 'Walk', start: '19:30', duration: 90 }],
    ['Lunch 12pm 45 min', { title: 'Lunch', start: '12:00', duration: 45 }],
    ['Late study 12am 1h', { title: 'Late study', start: '00:00', duration: 60 }],
  ])('%s', (input, expected) => {
    expect(parsePlan(input)).toEqual(expected);
  });

  it('leaves plain titles alone (numbers without am/pm or "at" are not times)', () => {
    expect(parsePlan('Read 10 pages')).toEqual({ title: 'Read 10 pages', start: undefined, duration: undefined });
    expect(parsePlan('Buy 2 notebooks')).toEqual({ title: 'Buy 2 notebooks', start: undefined, duration: undefined });
  });

  it('ignores a duration without a time', () => {
    expect(parsePlan('Clean desk 15m')).toEqual({ title: 'Clean desk', start: undefined, duration: undefined });
  });

  it('enforces the 15-minute minimum', () => {
    expect(parsePlan('Stretch 8pm 5m').duration).toBe(15);
  });
});

describe('day words', () => {
  it('takes tomorrow / today out of the title', () => {
    expect(parsePlan('Dentist appointment tomorrow at 5')).toMatchObject({ title: 'Dentist appointment', when: 'tomorrow', start: '17:00' });
    expect(parsePlan('Call mom tonight 9pm')).toMatchObject({ title: 'Call mom', when: 'today', start: '21:00' });
    expect(parsePlan('kal gym 7am')).toMatchObject({ title: 'gym', when: 'tomorrow', start: '07:00' });
    expect(parsePlan('Buy groceries')).toEqual({ title: 'Buy groceries', start: undefined, duration: undefined, when: undefined });
  });
});

describe('several plans in one sentence', () => {
  const short = (xs: ReturnType<typeof splitPlans>) => xs.map((x) => `${x.title} ${x.start} ${x.duration}`);
  it('reads what was said to Siri, filler and all', () => {
    expect(short(splitPlans('add 7:30 p.m. to 8:30 p.m. Gym and 8:30 p.m. to 9:30 p.m. Shower from 9:30 p.m. to 11:30 p.m. Is what do you call it? Is outing.'))).toEqual([
      'Gym 19:30 60',
      'Shower 20:30 60',
      'Outing 21:30 120',
    ]);
  });
  it('carries pm across times said without it', () => {
    expect(short(splitPlans('7:30 to 8:30 pm gym, 8:30 to 9:30 shower and then 9:30 to 11:30 outing'))).toEqual(['Gym 19:30 60', 'Shower 20:30 60', 'Outing 21:30 120']);
  });
  it('titles before the times', () => {
    expect(short(splitPlans('gym 7:30-8:30pm, shower 8:30-9:30, outing 9:30 to 11:30'))).toEqual(['Gym 19:30 60', 'Shower 20:30 60', 'Outing 21:30 120']);
  });
  it('single times and tomorrow', () => {
    const p = splitPlans('tomorrow call mom at 10 am and dentist at 4 pm');
    expect(short(p)).toEqual(['Call mom 10:00 30', 'Dentist 16:00 30']);
    expect(p[0].when).toBe('tomorrow');
  });
  it('morning ranges stay am', () => {
    expect(short(splitPlans('9 to 10 am standup and 10 to 12 deep work'))).toEqual(['Standup 09:00 60', 'Deep work 10:00 120']);
  });
  it('one plan → leave it to the normal parser', () => {
    expect(splitPlans('gym at 7')).toEqual([]);
  });
});
