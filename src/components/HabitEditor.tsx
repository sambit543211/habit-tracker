import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore, useUI } from '../store';
import { Sheet } from './Sheet';
import { fmtWater, waterTarget } from '../lib/water';
import { PartsEditor, partId, type DraftPart } from './PartsEditor';
import { comboName } from '../lib/parts';
import { fmtTime } from '../lib/time';
import { enablePush, pushState, type PushState } from '../lib/push';
import { haptic } from '../lib/feedback';
import { useSync } from '../sync';
import { CLOUD_ENABLED } from '../config';

export function HabitEditor() {
  const editing = useUI((s) => s.editingHabit);
  const editHabit = useUI((s) => s.editHabit);
  const habits = useStore((s) => s.habits);
  const { addHabit, updateHabit, archiveHabit, absorbHabits } = useStore();
  const habit = editing && editing !== 'new' ? habits.find((h) => h.id === editing) : undefined;

  const [name, setName] = useState('');
  const [cue, setCue] = useState('');
  const [tiny, setTiny] = useState('');
  const [times, setTimes] = useState<string[]>([]);
  const [perWeek, setPerWeek] = useState<number | undefined>(undefined);
  const [pairWith, setPairWith] = useState('');
  const [more, setMore] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [parts, setParts] = useState<DraftPart[]>([]);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!editing) return;
    setName(habit?.name ?? '');
    setCue(habit?.cue ?? '');
    setTiny(habit?.tiny ?? '');
    setTimes([habit?.remindAt, ...(habit?.remindAlso ?? [])].filter((t): t is string => !!t));
    setPerWeek(habit?.perWeek);
    setPairWith(habit?.pairWith ?? '');
    setMore(!!(habit?.cue || habit?.tiny || habit?.pairWith));
    setConfirm(false);
    setParts(habit?.parts?.map((p) => ({ ...p })) ?? []);
    setPicking(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const nameRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (editing === 'new') nameRef.current?.focus({ preventScroll: true });
  }, [editing]);

  const close = () => editHabit(null);
  const combo = parts.length >= 2;
  const partsOk = !combo || parts.every((p) => p.name.trim());
  const autoName = combo ? comboName(parts) : '';
  const finalName = name.trim() || autoName;
  // Habits that can be folded into this one: active, not water, not already a combo, not this one.
  const others = habits.filter((h) => h.id !== habit?.id && !h.archivedDay && !waterTarget(h) && !h.parts?.length);
  const startParts = (from?: (typeof habits)[number]) => {
    setParts([
      { id: partId(), name: name.trim(), weight: 50 },
      { id: partId(), name: from?.name ?? '', weight: 50, from: from?.id },
    ]);
    setPicking(false);
  };
  const save = () => {
    if (!finalName || !partsOk) return;
    const cleanParts = combo ? parts.map(({ id, name, weight, from }) => ({ id, name: name.trim(), weight, ...(from ? { from } : {}) })) : undefined;
    const sorted = [...new Set(times)].sort();
    const data = { name: finalName, cue: cue.trim() || undefined, tiny: tiny.trim() || undefined, remindAt: sorted[0], remindAlso: sorted.length > 1 ? sorted.slice(1) : undefined, pairWith: pairWith.trim() || undefined, perWeek, parts: cleanParts };
    const id = habit ? (updateHabit(habit.id, data), habit.id) : addHabit(data);
    const absorbed = Object.fromEntries(parts.filter((p) => p.from).map((p) => [p.from!, p.id]));
    if (combo && Object.keys(absorbed).length) absorbHabits(id, absorbed);
    close();
  };

  const field = 'mt-1.5 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3.5 outline-none focus:border-line-strong placeholder:text-faint';

  return (
    <Sheet open={!!editing} onClose={close}>
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{habit ? 'Edit habit' : 'New habit'}</h2>
      <p className="mt-1 text-[14px] text-muted">{perWeek ? `${perWeek}× a week, any days you like. Small and specific wins.` : "A daily non-negotiable. Small and specific wins."}</p>

      <label className="mt-5 block text-[13px] font-medium text-muted">I will…</label>
      <input
        ref={nameRef}
        value={name}
        enterKeyHint="done"
        onKeyDown={(e) => e.key === 'Enter' && save()}
        onChange={(e) => setName(e.target.value)}
        placeholder={autoName || 'Read 10 pages'}
        className={field}
      />
      {waterTarget({ name }) && (
        <p className="mt-1.5 text-[12.5px] text-sky-400">
          💧 Tracked in sips: target {fmtWater(waterTarget({ name })!)} — put the amount in the name to change it (e.g. “Drink 3L water”).
        </p>
      )}

      <label className="mt-4 block text-[13px] font-medium text-muted">
        Parts <span className="text-faint">(optional — two or three things that count as this habit)</span>
      </label>
      {combo ? (
        <>
          <PartsEditor parts={parts} setParts={setParts} others={others} />
          <p className="mt-1.5 text-[12.5px] text-faint">Any part done keeps your streak (shown orange). All parts = full green day.</p>
        </>
      ) : waterTarget({ name }) ? null : (
        <>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <button onClick={() => startParts()} className="min-h-10 rounded-full border border-dashed border-line-strong/60 px-3 text-[13.5px] font-medium text-muted">
              ⊕ Split into parts
            </button>
            {others.length > 0 && (
              <button onClick={() => setPicking((v) => !v)} aria-expanded={picking} className="min-h-10 rounded-full border border-dashed border-line-strong/60 px-3 text-[13.5px] font-medium text-muted">
                ↪ Combine with an existing habit
              </button>
            )}
          </div>
          {picking && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {others.map((h) => (
                <button key={h.id} onClick={() => startParts(h)} className="min-h-10 rounded-full bg-surface-2 px-3 text-[13.5px] font-medium">
                  {h.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <label className="mt-4 block text-[13px] font-medium text-muted">How often</label>
      <div className="mt-1.5 grid grid-cols-7 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="How often">
        {[undefined, 1, 2, 3, 4, 5, 6].map((n) => (
          <button
            key={n ?? 'daily'}
            role="radio"
            aria-checked={perWeek === n}
            aria-label={n === undefined ? 'Every day' : `${n} times a week`}
            onClick={() => setPerWeek(n)}
            className={`min-h-10 rounded-xl text-[13.5px] font-semibold ${perWeek === n ? 'bg-habit text-black/80' : 'text-muted'}`}
          >
            {n === undefined ? 'Daily' : `${n}×`}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[12.5px] text-faint">
        {perWeek
          ? `Any ${perWeek} days a week (Mon–Sun). Hit ${perWeek} and the week is done — days off never count as missed, and full weeks build a weekly streak.`
          : 'Every day. Pick 1×–6× for things like guitar or gym that you do a few times a week.'}
      </p>

      <RemindTimes times={times} setTimes={setTimes} open={!!editing} />

      <button
        onClick={() => setMore((m) => !m)}
        aria-expanded={more}
        className="mt-4 flex min-h-11 w-full items-center justify-between text-[14px] font-medium text-muted"
      >
        More options — trigger, tiny version, pair with
        <motion.span animate={{ rotate: more ? 90 : 0 }} aria-hidden>
          ›
        </motion.span>
      </button>
      {more && (
        <div>
        <label className="mt-2 block text-[13px] font-medium text-muted">After I… <span className="text-faint">(your trigger)</span></label>
        <input value={cue} onChange={(e) => setCue(e.target.value)} placeholder="pour my morning coffee" className={field} />

        <label className="mt-4 block text-[13px] font-medium text-muted">Tiny version for hard days</label>
        <input value={tiny} onChange={(e) => setTiny(e.target.value)} placeholder="Read 1 page" className={field} />

        <label className="mt-4 block text-[13px] font-medium text-muted">Pair it with… <span className="text-faint">(optional)</span></label>
        <input value={pairWith} onChange={(e) => setPairWith(e.target.value)} placeholder="my favourite podcast — only while doing this" className={field} />
        <p className="mt-1.5 text-[12.5px] text-faint">A treat you only allow while doing the habit.</p>
        </div>
      )}

      {/* Pinned to the bottom of the sheet: the long form never hides the one button that matters. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-4 -mb-[max(env(safe-area-inset-bottom),20px)] border-t border-line bg-surface px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)]">
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={save}
          disabled={!finalName || !partsOk}
          className="w-full rounded-2xl bg-text py-4 text-[16px] font-semibold text-bg disabled:opacity-30"
        >
          {habit ? 'Save' : 'Add habit'}
        </motion.button>
        {habit && (
          <button
            onClick={() => {
              if (!confirm) return setConfirm(true);
              archiveHabit(habit.id);
              close();
            }}
            className={`mt-1 w-full py-2.5 text-[14px] font-medium ${confirm ? 'text-miss' : 'text-faint'}`}
          >
            {confirm ? 'Tap again to remove (history is kept)' : 'Remove habit'}
          </button>
        )}
      </div>

    </Sheet>
  );
}

/**
 * When to be reminded about this habit: up to 3 times a day (water, medicine), one tap for the usual moments.
 * Each one is skipped once the habit is done.
 */
function RemindTimes({ times, setTimes, open }: { times: string[]; setTimes: (t: string[]) => void; open: boolean }) {
  const profile = useStore((s) => s.profile);
  const remindersOn = useStore((s) => s.reminders.enabled);
  const setReminders = useStore((s) => s.setReminders);
  const [push, setPush] = useState<PushState | null>(null);
  const signedIn = useSync((s) => !!s.session) || !CLOUD_ENABLED;
  useEffect(() => {
    if (open) void pushState().then(setPush);
  }, [open]);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusLast, setFocusLast] = useState(false);
  useEffect(() => {
    if (!focusLast) return;
    const el = refs.current[times.length - 1];
    el?.focus();
    try {
      el?.showPicker?.();
    } catch {
      /* iOS opens its wheel on focus */
    }
    setFocusLast(false);
  }, [focusLast, times.length]);
  // A new reminder starts at the next sensible moment (the coming hour, or after waking), then you set it.
  const suggest = () => {
    const now = new Date();
    let m = (now.getHours() + 1) * 60;
    const wake = Number(profile.wake.slice(0, 2)) * 60 + Number(profile.wake.slice(3, 5));
    if (m >= 24 * 60 || m < wake) m = wake + 30;
    for (let i = 0; i < 24; i++) {
      const t = `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      if (!times.includes(t)) return t;
      m += 60;
    }
    return '09:00';
  };
  const add = () => {
    if (times.length >= 3) return;
    haptic(6);
    setTimes([...times, suggest()]);
    setFocusLast(true);
  };
  const change = (i: number, t: string) => {
    if (!t) return;
    setTimes(times.map((x, j) => (j === i ? t : x)));
  };
  return (
    <>
      <label className="mt-4 block text-[13px] font-medium text-muted">
        Remind me <span className="text-faint">(optional · up to 3 a day)</span>
      </label>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {times.map((t, i) => (
          <span key={i} className="flex min-h-11 items-center rounded-full border border-habit/40 bg-habit/15 pl-3">
            <span aria-hidden>🔔</span>
            <input
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="time"
              value={t}
              onChange={(e) => change(i, e.target.value)}
              aria-label={`Reminder ${i + 1} time`}
              className="tabular w-[6.9rem] bg-transparent px-1.5 text-[15px] font-semibold outline-none [&::-webkit-calendar-picker-indicator]:hidden"
            />
            <button onClick={() => setTimes(times.filter((_, j) => j !== i))} className="grid size-9 place-items-center text-muted" aria-label={`Remove ${fmtTime(t)} reminder`}>
              ✕
            </button>
          </span>
        ))}
        {times.length < 3 && (
          <button onClick={add} className="min-h-11 rounded-full border border-dashed border-line-strong/60 px-3.5 text-[13.5px] font-medium text-muted">
            + {times.length ? 'Another time' : 'Add a time'}
          </button>
        )}
      </div>
      {times.length > 0 && <p className="mt-1.5 text-[12.5px] text-faint">Tap a time to change it. Each reminder is skipped once you've done it.</p>}
      {times.length > 0 && !remindersOn && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-3 py-2 text-[13px]">
          <span>🔔 Reminders are switched off in Settings.</span>
          <button onClick={() => setReminders({ enabled: true })} className="min-h-9 shrink-0 rounded-full bg-gold px-3 text-[13px] font-semibold text-black/80">
            Turn on
          </button>
        </div>
      )}
      {times.length > 0 && remindersOn && !signedIn && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-3 py-2 text-[13px]">
          <span>🔔 Reminders are sent by our server, so they need a free account.</span>
          <button
            onClick={() => useUI.getState().openAuth({ mode: 'signup', reason: 'Reminders need an account. Everything you have logged so far comes with you.' })}
            className="min-h-9 shrink-0 rounded-full bg-gold px-3 text-[13px] font-semibold text-black/80"
          >
            Sign up
          </button>
        </div>
      )}
      {times.length > 0 && remindersOn && signedIn && push && push !== 'on' && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-3 py-2 text-[13px]">
          <span>
            {push === 'needs-install'
              ? '🔔 To get reminders, add Sky to your Home Screen (Share → Add to Home Screen) and open it from there.'
              : push === 'denied'
                ? '🔔 Notifications are blocked — allow them for Sky in iPhone Settings → Notifications.'
                : push === 'unsupported'
                  ? "🔔 This browser can't show reminders."
                  : '🔔 Notifications are off on this phone.'}
          </span>
          {push === 'off' && (
            <button onClick={() => void enablePush().then(setPush)} className="min-h-9 shrink-0 rounded-full bg-gold px-3 text-[13px] font-semibold text-black/80">
              Turn on
            </button>
          )}
        </div>
      )}
    </>
  );
}
