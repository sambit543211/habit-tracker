import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore, useUI, type PlanDetails } from '../store';
import { Sheet } from './Sheet';
import { StarIcon } from './icons';
import { fmtDuration, fmtTime, fromMin, toMin } from '../lib/time';
import { addDays, CUTOFF_HOUR, dayKeyAt, formatDay } from '../lib/date';
import { parsePlan } from '../lib/parsePlan';
import { repeatLabel } from '../lib/planMeta';

const DURATIONS = [15, 30, 45, 60, 90, 120];
const OFFSETS: { v: number | undefined; label: string }[] = [
  { v: undefined, label: 'None' },
  { v: 0, label: 'At start' },
  { v: 5, label: '5 min' },
  { v: 10, label: '10 min' },
  { v: 15, label: '15 min' },
  { v: 30, label: '30 min' },
];

/** Add or edit a plan. Quick by default (name + Add); time, note and reminder under "Add details". */
export function PlanEditor() {
  const target = useUI((s) => s.editingPlan);
  const editPlan = useUI((s) => s.editPlan);
  const plans = useStore((s) => s.plans);
  const { addPlan, updatePlan, deletePlan } = useStore();

  const existing = target && 'id' in target ? plans.find((p) => p.id === target.id) : undefined;
  const targetDay = existing?.day ?? (target && 'day' in target ? target.day : '');
  const [day, setDay] = useState(targetDay);
  const [details, setDetails] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const today = dayKeyAt();
  const tomorrow = addDays(today, 1);
  // Between midnight and 2 am the app's day hasn't ended yet, but the calendar says it's the next day:
  // name the two choices the way you'd say them ("Tonight" / "Today · Tue").
  const afterMidnight = new Date().getHours() < CUTOFF_HOUR;

  const [title, setTitle] = useState('');
  const [must, setMust] = useState(false);
  const [note, setNote] = useState('');
  /** '' = no time (the plan is for any time that day) */
  const [start, setStart] = useState('');
  const [duration, setDuration] = useState(30);
  const [customDur, setCustomDur] = useState(false);
  const [offset, setOffset] = useState<number | undefined>(undefined);
  const [remindAt, setRemindAt] = useState('');
  const [repeat, setRepeat] = useState<number[]>([]);

  useEffect(() => {
    if (!target) return;
    const p = existing;
    const presetStart = 'start' in target ? target.start : undefined;
    setTitle(p?.title ?? '');
    setMust(p?.must ?? false);
    setNote(p?.note ?? '');
    setStart(p?.start ?? presetStart ?? '');
    setDuration(p?.duration ?? 30);
    setCustomDur(!!p?.duration && !DURATIONS.includes(p.duration));
    setOffset(p?.remindOffset);
    setRemindAt(p?.remindAt ?? '');
    setRepeat(p?.repeat ?? []);
    // Late at night a new plan is almost always for tomorrow — and adding it to today would only drag today's score down.
    const h = new Date().getHours();
    const asked = 'day' in target ? target.day : today;
    setDay(p?.day ?? (asked === today && !('start' in target && target.start) && (h >= 21 || h < 2) ? tomorrow : asked));
    // Details open when editing a plan that already has some.
    setDetails(!!(p?.note || (!p?.start && p?.remindAt) || p?.repeat?.length));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Focus the name field straight away without making the page jump (iOS).
  useLayoutEffect(() => {
    if (target && !('id' in target)) titleRef.current?.focus({ preventScroll: true });
  }, [target]);

  const close = () => editPlan(null);
  const wakeHour = useStore((s) => Math.floor(toMin(s.profile.wake) / 60));
  // "Gym 7pm 1h" typed in the title fills in the time block (unless one is already set).
  const parsed = title.trim() ? parsePlan(title, wakeHour) : null;
  const typedDay = !existing && parsed?.when ? (parsed.when === 'tomorrow' ? tomorrow : today) : null;
  const targetRef = target;
  const save = () => {
    let t = title.trim();
    if (!t) return;
    let useTimed = !!start;
    let s = start;
    let d = duration;
    if (parsed?.start && !start) {
      t = parsed.title;
      useTimed = true;
      s = parsed.start;
      d = parsed.duration ?? 30;
    }
    // "…tomorrow" / "…today" in the text picks the day and comes out of the title.
    if (typedDay) t = parsed!.title;
    const details: PlanDetails = {
      title: t,
      must,
      note: note.trim() || undefined,
      start: useTimed ? s : undefined,
      duration: useTimed ? Math.max(15, d) : undefined,
      remindOffset: useTimed ? offset : undefined,
      remindAt: !useTimed && remindAt ? remindAt : undefined,
      repeat: repeat.length ? repeat : undefined,
    };
    const target = typedDay ?? (day || today);
    // Same plan already waiting that day (e.g. carried over from yesterday)? Update it instead of adding a twin.
    const twin = existing
      ? undefined
      : useStore.getState().plans.find((x) => x.day === target && x.status === 'pending' && x.title.trim().toLowerCase() === t.toLowerCase());
    if (existing) {
      updatePlan(existing.id, details);
      if (day && day !== existing.day) {
        useStore.getState().movePlan(existing.id, day);
        useUI.getState().showToast(`Moved to ${formatDay(day, { weekday: 'short', day: 'numeric', month: 'short' })}`, { tone: 'plan' });
      }
    }
    else if (twin) {
      updatePlan(twin.id, { ...details, must: must || twin.must, note: details.note ?? twin.note });
      useUI.getState().showToast(`“${twin.title}” was already on the list — updated it`, { tone: 'plan' });
    } else {
      addPlan(target, t, must, details);
      // Opened from today's list but saved for tomorrow (late evening): say where it went, it won't show here.
      const asked = targetRef && 'day' in targetRef ? targetRef.day : undefined;
      if (asked === today && target === tomorrow && !afterMidnight) useUI.getState().showToast(`Added to tomorrow · ${t}`, { tone: 'plan' });
      else if (asked !== target && target > tomorrow)
        useUI.getState().showToast(`Added to ${formatDay(target, { weekday: 'short', day: 'numeric', month: 'short' })} · ${t}`, { tone: 'plan' });
    }
    // Repeating: make the next copies right away (today / tomorrow).
    if (repeat.length) useStore.getState().makeRepeats([today, tomorrow]);
    close();
  };

  const field =
    'mt-1.5 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3.5 outline-none focus:border-line-strong placeholder:text-faint';
  const chip = (on: boolean) =>
    `rounded-full border px-3.5 py-2 text-[13.5px] font-medium transition-colors ${on ? 'border-plan bg-plan/15 text-text' : 'border-line bg-surface-2 text-muted'}`;
  const timed = !!start;
  const end = timed ? fromMin(toMin(start) + Math.max(15, duration)) : '';
  const shortDate = (d: string) => formatDay(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const dayName = (d: string) =>
    d !== today && d !== tomorrow
      ? shortDate(d)
      : afterMidnight
        ? d === today
          ? 'Tonight'
          : `Today · ${formatDay(d, { weekday: 'short' })}`
        : d === today
          ? 'Today'
          : 'Tomorrow';
  const addLabel = (d: string) =>
    d !== today && d !== tomorrow ? shortDate(d) : afterMidnight ? (d === today ? 'tonight' : 'today') : d === tomorrow ? 'tomorrow' : 'today';

  const isNew = !existing;
  // Any day from today on: today, tomorrow or a date you pick (done plans stay where they were done).
  const canSwitchDay = isNew || existing?.status === 'pending';
  const later = !!day && day !== today && day !== tomorrow;
  const detailSummary = [
    !timed && remindAt ? `⏰ ${fmtTime(remindAt)}` : null,
    repeat.length ? `🔁 ${repeatLabel(repeat)}` : null,
    note.trim() ? 'note' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Sheet open={!!target} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <h2 className="text-[24px] leading-tight font-bold tracking-[-0.02em]">{isNew ? 'New plan' : 'Edit plan'}</h2>
        {canSwitchDay ? (
          <>
          <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="Day">
            {[today, tomorrow].map((d) => (
              <button
                type="button"
                key={d}
                role="radio"
                aria-checked={day === d}
                onClick={() => setDay(d)}
                className={`relative min-h-10 rounded-xl text-[14px] font-medium ${day === d ? 'text-text' : 'text-muted'}`}
              >
                {day === d && <motion.span layoutId="plan-editor-day" className="absolute inset-0 rounded-xl bg-surface shadow-sm" />}
                <span className="relative">{dayName(d)}</span>
              </button>
            ))}
            {/* A later date: the native date picker, so it feels like the phone's own calendar */}
            <label
              className={`relative flex min-h-10 cursor-pointer items-center justify-center rounded-xl text-[14px] font-medium ${later ? 'text-text' : 'text-muted'}`}
            >
              {later && <motion.span layoutId="plan-editor-day" className="absolute inset-0 rounded-xl bg-surface shadow-sm" />}
              <span className="relative">{later ? formatDay(day, { weekday: 'short', day: 'numeric' }) : '📅 Pick date'}</span>
              <input
                type="date"
                aria-label="Pick a date"
                min={today}
                value={day || ''}
                onChange={(e) => e.target.value && setDay(e.target.value < today ? today : e.target.value)}
                className="absolute inset-0 opacity-0"
              />
            </label>
          </div>
          {later && (
            <p className="mt-1.5 px-1 text-[13px] font-medium text-plan">{formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          )}
          </>
        ) : (
          <p className="mt-1 text-[14px] font-medium text-plan">{day ? formatDay(day, { weekday: 'long', day: 'numeric', month: 'short' }) : ''}</p>
        )}

        <label htmlFor="plan-title" className="mt-4 block text-[13px] font-medium text-muted">
          What do you plan to do?
        </label>
        <input
          id="plan-title"
          ref={titleRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Call the bank"
          enterKeyHint="done"
          autoComplete="off"
          className="mt-1.5 w-full rounded-2xl border border-line-strong/60 bg-surface-2 px-4 py-4 text-[18px] font-semibold outline-none placeholder:font-normal placeholder:text-faint focus:border-plan"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => setMust((m) => !m)}
            aria-pressed={must}
            className={`flex min-h-10 items-center gap-1 rounded-full border px-3 text-[13px] font-semibold transition-colors ${
              must ? 'border-gold/50 bg-gold/15 text-gold' : 'border-line bg-surface-2 text-muted'
            }`}
          >
            <StarIcon size={14} filled={must} />
            Must-do
          </motion.button>
          {parsed?.start || typedDay ? (
            <span className="text-[13px] font-medium text-plan">
              {typedDay ? `📅 ${dayName(typedDay)} ` : ''}
              {parsed?.start && !timed ? `⏰ ${fmtTime(parsed.start)}–${fmtTime(fromMin(toMin(parsed.start) + (parsed.duration ?? 30)))}` : ''}
            </span>
          ) : (
            isNew && <span className="text-[12.5px] text-faint">Tip: “Gym 7pm 1h” sets the time</span>
          )}
        </div>

        {/* Time: empty means any time that day. Set one and it goes on your calendar. */}
        <label htmlFor="plan-time" className="mt-4 block text-[13px] font-medium text-muted">
          Time <span className="text-faint">(optional)</span>
        </label>
        <div className="mt-1.5 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              id="plan-time"
              type="time"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className={`${field} mt-0 tabular ${timed ? '' : 'text-transparent [&::-webkit-datetime-edit]:opacity-0'}`}
            />
            {!timed && (
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-[15px] text-faint">
                Any time · tap to set
              </span>
            )}
          </div>
          {timed && (
            <>
              <span className="tabular shrink-0 text-[14px] text-muted">→ {fmtTime(end)}</span>
              <button type="button" onClick={() => setStart('')} aria-label="Remove time" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-muted">
                ✕
              </button>
            </>
          )}
        </div>
        {timed && (
          <div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {DURATIONS.map((d) => (
                <button type="button" key={d} onClick={() => { setDuration(d); setCustomDur(false); }} className={chip(!customDur && duration === d)}>
                  {fmtDuration(d)}
                </button>
              ))}
              <button type="button" onClick={() => setCustomDur(true)} className={chip(customDur)}>
                Custom
              </button>
            </div>
            {customDur && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={15}
                  step={5}
                  value={duration}
                  onChange={(e) => setDuration(Math.max(15, Number(e.target.value) || 15))}
                  className={`${field} mt-0 tabular w-28`}
                  aria-label="Minutes"
                />
                <span className="text-[14px] text-muted">minutes (min 15)</span>
              </div>
            )}
            <div className="mt-3 text-[13px] font-medium text-muted">Remind me</div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {OFFSETS.map((o) => (
                <button type="button" key={o.label} onClick={() => setOffset(o.v)} className={chip(offset === o.v)}>
                  {o.v === undefined ? 'No' : o.v === 0 ? 'At start' : `${o.label} before`}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Optional details */}
        <button
          type="button"
          onClick={() => setDetails((v) => !v)}
          aria-expanded={details}
          className="mt-3 flex min-h-12 w-full items-center justify-between rounded-2xl border border-line px-4 text-left"
        >
          <span>
            <span className="block text-[14.5px] font-semibold">{details ? 'Details' : 'Add details'}</span>
            <span className="block text-[12.5px] text-muted">{detailSummary || (timed ? 'Repeat, note' : 'Reminder, repeat, note')}</span>
          </span>
          <motion.span animate={{ rotate: details ? 90 : 0 }} className="text-[18px] text-muted" aria-hidden>
            ›
          </motion.span>
        </button>

        <AnimatePresence initial={false}>
          {details && (
            <motion.div
              key="details"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              {!timed && (
                <div>
                  <label className="mt-3 block text-[13px] font-medium text-muted">Remind me at</label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                    <input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} className={`${field} mt-0 tabular ${remindAt ? '' : 'text-transparent [&::-webkit-datetime-edit]:opacity-0'}`} aria-label="Reminder time" />
                    {!remindAt && <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-[15px] text-faint">No reminder · tap to set</span>}
                  </div>
                    {remindAt && (
                      <button type="button" onClick={() => setRemindAt('')} className="min-h-12 shrink-0 rounded-2xl bg-surface-2 px-4 text-[14px] text-muted">
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              )}

              <label className="mt-4 block text-[13px] font-medium text-muted">Repeat</label>
              <div className="mt-1.5 flex gap-1.5" role="group" aria-label="Repeat on">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                  const on = repeat.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}
                      onClick={() => setRepeat((r) => (on ? r.filter((x) => x !== d) : [...r, d]))}
                      className={`size-10 rounded-full border text-[13px] font-semibold ${on ? 'border-plan bg-plan text-white' : 'border-line bg-surface-2 text-muted'}`}
                    >
                      {'SMTWTFS'[d]}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[12.5px] text-faint">
                {repeat.length ? `Comes back every ${repeatLabel(repeat).toLowerCase() === 'daily' ? 'day' : repeatLabel(repeat)} with the same time and reminder.` : 'Off — tap days to repeat this plan.'}
              </p>

              <label className="mt-4 block text-[13px] font-medium text-muted">Note</label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Anything to remember…" className={`${field} resize-none`} />

            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="submit"
          whileTap={{ scale: 0.98 }}
          disabled={!title.trim()}
          className="mt-4 min-h-14 w-full rounded-2xl bg-plan text-[16px] font-semibold text-white shadow-[0_6px_20px_color-mix(in_srgb,var(--plan)_35%,transparent)] transition-opacity disabled:opacity-30 disabled:shadow-none"
        >
          {isNew ? `Add to ${addLabel(typedDay ?? day)}` : 'Save'}
        </motion.button>
      </form>

      {existing && (
        <button
          type="button"
          onClick={() => {
            const copy = existing;
            deletePlan(existing.id);
            close();
            useUI.getState().showToast('Plan deleted', { tone: 'miss', undo: () => useStore.getState().restorePlan(copy) });
          }}
          className="mt-2 min-h-11 w-full text-[14px] font-medium text-miss/80"
        >
          Delete plan
        </button>
      )}
    </Sheet>
  );
}
