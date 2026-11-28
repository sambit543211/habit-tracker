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
      <p className="mt-1 text-[14px] text-muted">A daily non-negotiable. Small and specific wins.</p>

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
      <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="How often">
        {[undefined, 1, 2, 3, 4, 5].map((n) => (
          <button
            key={n ?? 'daily'}
            role="radio"
            aria-checked={perWeek === n}
            onClick={() => setPerWeek(n)}
            className={`min-h-10 rounded-full border px-3 text-[13.5px] font-medium ${perWeek === n ? 'border-habit bg-habit/15 text-text' : 'border-line bg-surface-2 text-muted'}`}
          >
            {n === undefined ? 'Every day' : `${n}× a week`}
          </button>
        ))}
      </div>
      {perWeek && <p className="mt-1.5 text-[12.5px] text-faint">Do it any {perWeek} days of the week. Days you don't do it never count as missed.</p>}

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

      <motion.button
        whileTap={{ scale: 0.98 }}
        onClick={save}
        disabled={!finalName || !partsOk}
        className="mt-6 w-full rounded-2xl bg-text py-4 text-[16px] font-semibold text-bg disabled:opacity-30"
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
          className={`mt-2 w-full py-3 text-[14px] font-medium ${confirm ? 'text-miss' : 'text-faint'}`}
        >
          {confirm ? 'Tap again to remove (history is kept)' : 'Remove habit'}
        </button>
      )}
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
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState('');
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => {
    if (open) void pushState().then(setPush);
  }, [open]);
  const shift = (t: string, min: number) => {
    const m = (Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + min + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  const presets: [string, string][] = [
    ['Morning', shift(profile.wake, 30)],
    ['Afternoon', '14:00'],
    ['Evening', '19:00'],
    ['Before bed', shift(profile.sleep, -60)],
  ];
  const add = (t: string) => {
    if (!t || times.includes(t) || times.length >= 3) return;
    haptic(6);
    setTimes([...times, t].sort());
    setAdding(false);
    setCustom('');
  };
  return (
    <>
      <label className="mt-4 block text-[13px] font-medium text-muted">
        Remind me <span className="text-faint">(optional, up to 3 times a day)</span>
      </label>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {times.map((t) => (
          <span key={t} className="flex min-h-10 items-center gap-1 rounded-full border border-habit/40 bg-habit/15 pr-1 pl-3 text-[14px] font-medium">
            🔔 {fmtTime(t)}
            <button onClick={() => setTimes(times.filter((x) => x !== t))} className="grid size-8 place-items-center text-muted" aria-label={`Remove ${fmtTime(t)} reminder`}>
              ✕
            </button>
          </span>
        ))}
        {times.length < 3 && !adding && (
          <button onClick={() => setAdding(true)} className="min-h-10 rounded-full border border-dashed border-line-strong/60 px-3 text-[13.5px] font-medium text-muted">
            + {times.length ? 'Another time' : 'Add a time'}
          </button>
        )}
      </div>
      {adding && (
        <div className="mt-2 rounded-2xl bg-surface-2 p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {presets
              .filter(([, t]) => !times.includes(t))
              .map(([label, t]) => (
                <button key={label} onClick={() => add(t)} className="min-h-10 rounded-full bg-surface px-3 text-[13.5px] font-medium">
                  {label} <span className="text-muted">{fmtTime(t)}</span>
                </button>
              ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input type="time" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Other time" className="min-h-10 flex-1 rounded-xl border border-line bg-surface px-3 tabular" />
            <button onClick={() => add(custom)} disabled={!custom} className="min-h-10 rounded-xl bg-habit px-4 text-[14px] font-semibold text-black/80 disabled:opacity-30">
              Add
            </button>
          </div>
        </div>
      )}
      {times.length > 0 && !remindersOn && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-3 py-2 text-[13px]">
          <span>🔔 Reminders are switched off in Settings.</span>
          <button onClick={() => setReminders({ enabled: true })} className="min-h-9 shrink-0 rounded-full bg-gold px-3 text-[13px] font-semibold text-black/80">
            Turn on
          </button>
        </div>
      )}
      {times.length > 0 && remindersOn && push && push !== 'on' && (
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
      {times.length > 0 && <p className="mt-1.5 text-[12.5px] text-faint">Each reminder is skipped once you've done it.</p>}
    </>
  );
}
