/**
 * Quick-add parsing: "Gym 7pm 1h", "Call mom at 18:30 for 20 min",
 * "Report 10-12", "Read at 9 30m". Pulls out a start time and duration and
 * returns the remaining words as the title.
 */
export interface ParsedPlan {
  title: string;
  start?: string; // "HH:MM"
  duration?: number; // minutes (>= 15)
  /** "tomorrow" / "today" / "tonight" typed in the text */
  when?: 'today' | 'tomorrow';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Resolve an hour without am/pm to the next sensible time inside the waking day. */
function resolveHour(h: number, m: number, meridiem: string | undefined, wakeHour: number) {
  let hour = h;
  if (meridiem) {
    const pm = meridiem.toLowerCase().startsWith('p');
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  } else if (hour <= 12 && hour < wakeHour && hour !== 0) {
    // "at 7" when you wake at 8 almost certainly means 7 pm.
    hour += 12;
  }
  if (hour > 23 || m > 59) return undefined;
  return `${pad(hour)}:${pad(m)}`;
}

export function parsePlan(input: string, wakeHour = 8): ParsedPlan {
  let text = ` ${input} `;
  let start: string | undefined;
  let duration: number | undefined;
  let when: ParsedPlan['when'];

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean) => {
    const m = text.match(re);
    if (m && fn(m)) text = text.replace(m[0], ' ');
  };

  // Range: "10-12", "10am-12pm", "7:30-8:15pm"
  take(/\s(?:from\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?=\s)/i, (m) => {
    const endMer = m[6];
    const s = resolveHour(+m[1], +(m[2] ?? 0), m[3] ?? endMer, wakeHour);
    const e = resolveHour(+m[4], +(m[5] ?? 0), endMer ?? m[3], wakeHour);
    if (!s || !e) return false;
    const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
    const d = (toMin(e) - toMin(s) + 1440) % 1440;
    if (d < 15 || d > 12 * 60) return false;
    start = s;
    duration = d;
    return true;
  });

  // Duration: "1h", "1.5h", "1h30", "90m", "30 min", "for 2 hrs"
  if (duration === undefined) {
    take(/\s(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)(?:\s*(\d{1,2})\s*(?:m|min|mins)?)?(?=\s)/i, (m) => {
      duration = Math.round(parseFloat(m[1]) * 60 + (m[3] ? +m[3] : 0));
      return duration > 0;
    });
  }
  if (duration === undefined) {
    take(/\s(?:for\s+)?(\d{1,3})\s*(m|min|mins|minute|minutes)(?=\s)/i, (m) => {
      duration = +m[1];
      return duration > 0;
    });
  }

  // Time with am/pm: "7pm", "7:30 pm", "at 7.30am"
  if (!start) {
    take(/\s(?:at\s+|@\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=\s)/i, (m) => {
      start = resolveHour(+m[1], +(m[2] ?? 0), m[3], wakeHour);
      return !!start;
    });
  }
  // 24h time: "18:30", "at 9:15"
  if (!start) {
    take(/\s(?:at\s+|@\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)(?=\s)/i, (m) => {
      start = resolveHour(+m[1], +m[2], +m[1] > 12 ? undefined : undefined, +m[1] > 12 ? 0 : wakeHour);
      return !!start;
    });
  }
  // Bare hour only after "at": "at 7"
  if (!start) {
    take(/\s(?:at|@)\s*(\d{1,2})(?=\s)/i, (m) => {
      start = resolveHour(+m[1], 0, undefined, wakeHour);
      return !!start;
    });
  }

  // Day words: "tomorrow", "tmrw", "kal" → tomorrow; "today", "tonight", "aaj" → today.
  take(/\s(tomorrow|tmrw|tmr|tomorow|kal)(?=\s)/i, () => {
    when = 'tomorrow';
    return true;
  });
  if (!when)
    take(/\s(today|tonight|aaj)(?=\s)/i, () => {
      when = 'today';
      return true;
    });

  const title = text.replace(/\s+/g, ' ').trim();
  if (!title) return { title: input.trim() };
  return {
    title,
    start,
    duration: start ? Math.max(15, duration ?? 30) : undefined,
    when,
  };
}

export interface PlanItem {
  title: string;
  start?: string;
  duration?: number;
  when?: 'today' | 'tomorrow';
}

const TIME_RE = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?`;
const MER = (s?: string) => (s ? (/^p/i.test(s) ? 'pm' : 'am') : undefined);
/** Words people say that aren't part of the task: "is what do you call it, is outing" → "outing". */
const FILLER = /\b(?:what do you call it|what's it called|what is it called|you know|i mean|um+|uh+|hmm+|basically|actually|like|okay|ok|so|please)\b/gi;
const LEAD = /^(?:(?:hey|hi)\s+siri|sky|siri|add|make|create|put|set|schedule|block|book|plan|plans|a plan|plans for|my|i have|i've got|today|tonight|tomorrow|and|then|also|after that|from|between|is|it's|its|it is|it'll be|for|a|an|the|to|with|at|,|\.|-|:)\b[\s,.:-]*/i;
const TAIL = /[\s,.:-]*\b(?:and|then|also|after that|from|between|is|at|to|for|with|a|an|the|today|tonight|tomorrow)$/i;

function cleanTitle(s: string) {
  let t = s.replace(FILLER, ' ').replace(/[?!;]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 8; i++) {
    const before = t;
    t = t.replace(LEAD, '').replace(TAIL, '').replace(/^[\s,.:-]+|[\s,.:-]+$/g, '').trim();
    if (t === before) break;
  }
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

/**
 * Several timed plans in one sentence, as people say them to Siri:
 *   "7:30 pm to 8:30 pm gym and 8:30 to 9:30 shower, from 9:30 to 11:30 um outing"
 *   "gym 7:30-8:30pm, shower 8:30-9:30, outing 9:30 to 11:30"
 * am/pm carries over from the times around it. Returns [] unless at least two times are found.
 */
export function splitPlans(input: string, wakeHour = 8): PlanItem[] {
  const text = ` ${input.replace(/\s+/g, ' ')} `;
  type Hit = { at: number; end: number; s: [number, number, string | undefined]; e?: [number, number, string | undefined] };
  const hits: Hit[] = [];
  const range = new RegExp(String.raw`(?:\bfrom\s+|\bbetween\s+)?\b${TIME_RE}\s*(?:-|–|\bto\b|\btill\b|\buntil\b|\bthrough\b)\s*${TIME_RE}`, 'gi');
  for (const m of text.matchAll(range)) {
    if (+m[1] > 23 || +m[4] > 23) continue;
    hits.push({ at: m.index!, end: m.index! + m[0].length, s: [+m[1], +(m[2] ?? 0), MER(m[3])], e: [+m[4], +(m[5] ?? 0), MER(m[6])] });
  }
  const single = new RegExp(String.raw`(?:\bat\s+|@\s*)\b${TIME_RE}|\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)`, 'gi');
  for (const m of text.matchAll(single)) {
    const at = m.index!;
    if (hits.some((h) => at < h.end && at + m[0].length > h.at)) continue;
    const h = +(m[1] ?? m[4]);
    if (h > 23) continue;
    hits.push({ at, end: at + m[0].length, s: [h, +((m[2] ?? m[5]) || 0), MER(m[3] ?? m[6])] });
  }
  if (hits.length < 2) return [];
  hits.sort((a, b) => a.at - b.at);

  // Titles come after each time ("7:30 to 8:30 gym") or before it ("gym 7:30 to 8:30").
  const gaps = hits.map((h, i) => text.slice(i ? hits[i - 1].end : 0, h.at));
  const tail = text.slice(hits[hits.length - 1].end);
  const before = gaps.map(cleanTitle);
  const after = [...gaps.slice(1), tail].map(cleanTitle);
  const titlesFirst = !!before[0] && !after[after.length - 1];

  // am/pm: from the time itself, its range partner, or the last one said; otherwise the next sensible time after waking.
  let last: string | undefined;
  const toMin = (h: number, m: number, mer: string | undefined) => {
    let hh = h;
    if (mer) {
      if (hh === 12) hh = mer === 'pm' ? 12 : 0;
      else if (mer === 'pm' && hh < 12) hh += 12;
    } else if (hh <= 12 && hh < wakeHour && hh !== 0) hh += 12;
    return hh * 60 + m;
  };
  const when: PlanItem['when'] = /\b(tomorrow|tmrw|tmr|kal)\b/i.test(text) ? 'tomorrow' : undefined;
  const out: PlanItem[] = [];
  hits.forEach((h, i) => {
    const [sh, sm, smer0] = h.s;
    const emer = h.e?.[2];
    let smer = smer0 ?? (h.e && emer ? (sh <= h.e[0] || (sh === 12 && emer === 'pm') ? emer : emer === 'pm' ? 'am' : 'pm') : undefined) ?? (sh <= 12 ? last : undefined);
    if (smer === undefined && sh > 12) smer = undefined;
    const start = toMin(sh, sm, sh > 12 ? undefined : smer);
    let duration: number | undefined;
    if (h.e) {
      const [eh, em] = h.e;
      // Same half of the day unless the clock wrapped ("10 to 12" → noon, "11 to 1" → 1 pm).
      const emer2 = emer ?? (eh > 12 || !smer ? undefined : eh % 12 >= sh % 12 ? smer : smer === 'am' ? 'pm' : 'am');
      const end = toMin(eh, em, eh > 12 ? undefined : emer2);
      const d = (end - start + 1440) % 1440;
      if (d >= 5 && d <= 12 * 60) duration = d;
      last = emer2 ?? smer ?? last;
    } else last = smer ?? last;
    const title = (titlesFirst ? before[i] : after[i]) || (titlesFirst ? after[i] : before[i]) || 'Plan';
    out.push({ title, start: `${String(Math.floor(start / 60) % 24).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`, duration: duration ?? 30, when });
  });
  return out;
}
