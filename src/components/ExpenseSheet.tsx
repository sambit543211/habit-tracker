import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { useStore, useUI } from '../store';
import { Sheet } from './Sheet';
import { addDays, formatDay } from '../lib/date';
import { INCOME_CATS, inr, isIncome, merchantKey, moneyOf, sourceLabel } from '../lib/money';
import { Switch } from './Switch';
import { haptic } from '../lib/feedback';
import { receiptsAvailable, receiptUrl, removeReceipt, stamp, uploadReceipt } from '../lib/receipts';
import type { MoneyCategory } from '../types';
import { NewCategoryTile } from './CategoryPicker';
import { useSync } from '../sync';

/** "120+45-5" → 160 (only + and −, like a shop calculator). NaN when unfinished. */
export function evalAmount(expr: string) {
  const parts = expr.replace(/,/g, '').match(/[+-]?[^+-]+/g);
  if (!parts) return NaN;
  const n = parts.reduce((sum, p) => sum + parseFloat(p), 0);
  return Math.round(n * 100) / 100;
}

/**
 * Add or edit an expense. New: type the amount on the keypad, tap a category — saved.
 * Note, date, payment mode, receipt and "favourite" sit one tap away under "More".
 */
export function ExpenseSheet({ today }: { today: string }) {
  const target = useUI((s) => s.expense);
  const closeSheet = () => useUI.getState().openExpense(null);
  const expenses = useStore((s) => s.expenses);
  const money = moneyOf(useStore((s) => s.profile.money));
  const { addExpense, updateExpense, removeExpense, setMoney } = useStore();
  const showToast = useUI((s) => s.showToast);
  // Receipts are stored in the cloud, so they need an account.
  const signedIn = useSync((s) => !!s.session);
  const editing = target && target !== 'new' ? expenses.find((e) => e.id === target) : undefined;

  const [expr, setExpr] = useState('');
  const [category, setCategory] = useState<string | undefined>();
  const [mode, setMode] = useState<string | undefined>();
  const [note, setNote] = useState('');
  const [day, setDay] = useState(today);
  const [more, setMore] = useState(false);
  const [allCats, setAllCats] = useState(false);
  const [keypad, setKeypad] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [count, setCount] = useState(true);
  const [income, setIncome] = useState(false);
  const [fav, setFav] = useState(false);
  const [monthly, setMonthly] = useState(false);
  const [receipt, setReceipt] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const [shake, setShake] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  // Photos uploaded in this sheet that aren't saved yet (removed again if you close without saving).
  const fresh = useRef<string[]>([]);
  const close = () => {
    for (const p of fresh.current) void removeReceipt(p);
    fresh.current = [];
    closeSheet();
  };

  // Most-used categories first (last 60 days), so the usual one is a tap away.
  const ordered = useMemo(() => {
    const since = addDays(today, -60);
    const n = new Map<string, number>();
    for (const e of expenses) if (e.day >= since && e.category) n.set(e.category, (n.get(e.category) ?? 0) + 1);
    return [...money.categories].sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0));
  }, [expenses, money.categories, today]);
  const lastMode = useMemo(() => [...expenses].sort((a, b) => b.at - a.at).find((e) => e.mode)?.mode, [expenses]);

  useEffect(() => {
    if (!target) return;
    setExpr(editing ? String(editing.amount) : '');
    setCategory(editing?.category);
    setMode(editing?.mode ?? lastMode ?? money.modes[0]);
    setNote(editing?.note ?? '');
    setDay(editing?.day ?? today);
    setMore(false); // keypad first, even when editing: the chips above it show date, mode and note
    setAllCats(false);
    setKeypad(!editing);
    setConfirm(false);
    setCount(!editing?.excluded);
    setIncome(!!editing && isIncome(editing));
    setFav(false);
    setMonthly(false);
    setReceipt(editing?.receipt);
    fresh.current = [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const value = evalAmount(expr);
  const hasOp = /\d[+-]/.test(expr);
  const learned = money.merchants[merchantKey(note)];

  const press = (k: string) => {
    haptic(4);
    setExpr((x) => {
      if (k === '⌫') return x.slice(0, -1);
      if (k === '=') return Number.isFinite(evalAmount(x)) ? String(evalAmount(x)) : x;
      if (k === '+' || k === '-') return !x || /[+-]$/.test(x) ? x : x + k;
      if (k === '.') return /\.\d*$/.test(x.split(/[+-]/).pop() ?? '') ? x : x + (/\d$/.test(x) ? '.' : '0.');
      const last = x.split(/[+-]/).pop() ?? '';
      if (/\.\d\d$/.test(last)) return x; // paise: two digits
      return (x === '0' ? '' : x) + k;
    });
  };

  const save = (cat = category, picked?: MoneyCategory) => {
    if (!(value > 0 && value < 10_000_000)) {
      setShake((n) => n + 1);
      haptic([10, 40, 10]);
      // A shake alone is easy to miss: say what's needed.
      useUI.getState().showToast(value > 0 ? 'That amount looks too big' : 'Type the amount first, then pick a category', { tone: 'miss' });
      return;
    }
    if (!cat) return;
    if (income) {
      // Money in: kept apart from spending (the "don't count" flag keeps it out of every spend total).
      const c = INCOME_CATS.find((x) => x.id === cat) ?? INCOME_CATS[6];
      const data = { amount: value, category: c.id, kind: 'income' as const, excluded: true as const, mode, note: note.trim() || undefined, day, receipt };
      let id = editing?.id;
      if (editing) updateExpense(editing.id, data);
      else id = addExpense({ ...data, source: 'app' });
      haptic(12);
      showToast(`+${inr(value)} · ${c.emoji} ${c.name}`, { tone: 'habit', undo: editing ? undefined : () => id && removeExpense(id) });
      closeSheet();
      return;
    }
    const c = picked ?? money.categories.find((x) => x.id === cat);
    const data = { amount: value, category: cat, kind: undefined, mode, note: note.trim() || undefined, day, excluded: count ? undefined : true, receipt };
    if (editing?.receipt && editing.receipt !== receipt) void removeReceipt(editing.receipt);
    fresh.current = [];
    let id = editing?.id;
    if (editing) updateExpense(editing.id, data);
    else id = addExpense({ ...data, source: 'app' });
    // Remember the shop, and the favourite if you starred it.
    const learnKeys = [merchantKey(note), merchantKey(editing?.payee)].filter(Boolean);
    const patch: Parameters<typeof setMoney>[0] = {};
    if (learnKeys.some((k) => money.merchants[k] !== cat)) patch.merchants = { ...money.merchants, ...Object.fromEntries(learnKeys.map((k) => [k, cat])) };
    if (fav)
      patch.favorites = [
        ...(money.favorites ?? []),
        { id: crypto.randomUUID(), amount: value, category: cat, note: note.trim() || undefined, mode, monthlyDay: monthly ? Math.min(28, Number(day.slice(8))) : undefined },
      ];
    if (Object.keys(patch).length) setMoney(patch);
    haptic(12);
    showToast(`${inr(value)} · ${c?.emoji} ${c?.name}`, { tone: 'plan', undo: editing ? undefined : () => id && removeExpense(id) });
    closeSheet();
  };

  const pickCategory = (c: MoneyCategory) => {
    setCategory(c.id);
    // New expense: the category tap is the save.
    if (!editing) save(c.id, c);
  };

  const chip = (on: boolean) => `min-h-9 rounded-full border px-3 text-[13px] font-medium ${on ? 'border-plan bg-plan/15 text-text' : 'border-line bg-surface-2 text-muted'}`;
  const shown = allCats ? ordered : ordered.slice(0, 7);
  const dayLabel = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : formatDay(day, { day: 'numeric', month: 'short' });

  return (
    <Sheet open={!!target} onClose={close}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex rounded-full bg-surface-2 p-0.5 text-[14px] font-semibold" role="tablist" aria-label="Money out or in">
          {([false, true] as const).map((inc) => (
            <button
              key={String(inc)}
              role="tab"
              aria-selected={income === inc}
              onClick={() => {
                haptic(6);
                setIncome(inc);
                setCategory(undefined);
              }}
              className={`min-h-9 rounded-full px-4 ${income === inc ? (inc ? 'bg-habit text-black/80' : 'bg-miss text-white') : 'text-muted'}`}
            >
              {inc ? 'Income' : 'Spent'}
            </button>
          ))}
        </div>
        {editing && <span className="truncate text-[12.5px] text-faint">{sourceLabel(editing)}</span>}
      </div>
      {editing && (
        <p className="text-[12.5px] text-faint">
          {editing.payee ? `Paid to ${editing.payee} · ` : ''}Added {stamp(editing.at)}
          {editing.editedAt && editing.editedAt - editing.at > 60_000 ? ` · edited ${stamp(editing.editedAt)}` : ''}
        </p>
      )}

      {/* Amount */}
      <motion.button
        key={shake}
        animate={shake ? { x: [0, -8, 8, -5, 5, 0] } : {}}
        transition={{ duration: 0.35 }}
        onClick={() => setKeypad(true)}
        className={`mt-2 flex w-full items-baseline gap-1 border-b-2 pb-1 text-left ${income ? 'border-habit' : 'border-plan'}`}
        aria-label={`Amount: ${expr || 'empty'}`}
      >
        <span className="text-[30px] font-bold text-muted">₹</span>
        <span className={`min-w-0 flex-1 truncate text-[38px] leading-tight font-bold tabular ${expr ? '' : 'text-faint'}`}>{expr || '0'}</span>
        {hasOp && Number.isFinite(value) && <span className="shrink-0 text-[15px] font-semibold text-muted tabular">= {inr(value)}</span>}
      </motion.button>

      {/* Details, one tap away */}
      <button onClick={() => setMore((v) => !v)} className="mt-2 flex w-full items-center gap-1.5 text-left text-[13px] text-muted">
        {/* The summary chips; hidden while the full controls are open below, so nothing shows twice */}
        {!more && <span className="rounded-full bg-surface-2 px-2.5 py-1">📅 {dayLabel}</span>}
        {!more && <span className="rounded-full bg-surface-2 px-2.5 py-1">{mode ?? 'Mode'}</span>}
        {!more && note.trim() && <span className="truncate rounded-full bg-surface-2 px-2.5 py-1">📝 {note.trim()}</span>}
        {!more && receipt && <span className="rounded-full bg-surface-2 px-2.5 py-1">📎</span>}
        {!more && !count && <span className="rounded-full bg-surface-2 px-2.5 py-1">Not counted</span>}
        <span className="ml-auto shrink-0 font-medium text-plan">{more ? 'Fewer details' : 'More'}</span>
      </button>

      {more && (
        <div className="mt-2 flex flex-col gap-2.5 rounded-2xl bg-surface-2/60 p-3">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onFocus={() => setKeypad(false)}
            placeholder="Note or shop (e.g. Blinkit)"
            aria-label="Note"
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none focus:border-line-strong placeholder:text-faint"
          />
          {learned && learned !== category && (
            <button onClick={() => setCategory(learned)} className="self-start text-[12.5px] text-plan">
              Last time “{note.trim()}” was {money.categories.find((c) => c.id === learned)?.name} — use that
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => setDay(today)} aria-pressed={day === today} className={chip(day === today)}>
              Today
            </button>
            <button onClick={() => setDay(addDays(today, -1))} aria-pressed={day === addDays(today, -1)} className={chip(day === addDays(today, -1))}>
              Yesterday
            </button>
            <input
              type="date"
              value={day}
              max={today}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              aria-label="Date"
              className="min-h-9 rounded-full border border-line bg-surface px-3 text-[13px] text-muted"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {money.modes.map((m) => (
              <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={chip(mode === m)}>
                {m}
              </button>
            ))}
          </div>
          {receiptsAvailable && signedIn && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={async (ev) => {
                  const f = ev.target.files?.[0];
                  ev.target.value = '';
                  if (!f) return;
                  setUploading(true);
                  try {
                    const path = await uploadReceipt(f);
                    fresh.current.push(path);
                    setReceipt(path);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : "Couldn't add the photo", { tone: 'miss' });
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              {receipt ? (
                <ReceiptThumb path={receipt} onReplace={() => fileRef.current?.click()} onRemove={() => setReceipt(undefined)} />
              ) : (
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong/60 text-[13.5px] font-medium text-muted disabled:opacity-60"
                >
                  {uploading ? 'Uploading…' : '📎 Add receipt or screenshot'}
                </button>
              )}
            </>
          )}
          {!income && <Row title="Count it" sub="Off for transfers to yourself, money lent, refunds…">
            <Switch on={count} onChange={setCount} label="Count this expense" />
          </Row>}
          {!editing && (
            <Row title="⭐ Favourite" sub="One tap to add it again from Spends">
              <Switch on={fav} onChange={setFav} label="Save as favourite" />
            </Row>
          )}
          {fav && (
            <Row title="Add it every month" sub={`On the ${Math.min(28, Number(day.slice(8)))}th — for rent, subscriptions`}>
              <Switch on={monthly} onChange={setMonthly} label="Repeat every month" />
            </Row>
          )}
        </div>
      )}

      {/* Category: for a new expense, tapping one saves it */}
      <div className="mt-3 flex items-baseline justify-between">
        <span className="text-[13px] font-medium text-muted">{income ? (editing ? 'From' : 'Tap where it came from to save') : editing ? 'Category' : 'Tap a category to save'}</span>
      </div>
      <div className="mt-1.5 grid grid-cols-4 gap-1.5">
        {(income ? INCOME_CATS : shown).map((c) => (
          <motion.button
            key={c.id}
            whileTap={{ scale: 0.92 }}
            onClick={() => pickCategory(c)}
            aria-pressed={category === c.id}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 ${category === c.id ? 'border-plan bg-plan/15' : 'border-transparent bg-surface-2'}`}
          >
            <span className="text-[22px] leading-none" aria-hidden>
              {c.emoji}
            </span>
            <span className="line-clamp-1 text-[11.5px] font-medium text-muted">{c.name.split(/[ /&]/)[0]}</span>
          </motion.button>
        ))}
        {!income && !allCats && ordered.length > 7 && (
          <button onClick={() => setAllCats(true)} className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl bg-surface-2 text-[12px] font-semibold text-plan">
            <span className="text-[18px]">⋯</span>
            {ordered.length - 7} more
          </button>
        )}
        {!income && allCats && <NewCategoryTile onCreated={(c) => pickCategory(c)} />}
      </div>

      {/* Calculator keypad */}
      {keypad && (
        <div className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Keypad">
          {['1', '2', '3', '⌫', '4', '5', '6', '+', '7', '8', '9', '-', '.', '0', '00', '='].map((k) => (
            <motion.button
              key={k}
              whileTap={{ scale: 0.94 }}
              onClick={() => (k === '00' ? (press('0'), press('0')) : press(k))}
              aria-label={k === '⌫' ? 'Delete' : k === '-' ? 'Minus' : k}
              className={`min-h-12 rounded-xl text-[20px] font-semibold tabular ${/[0-9.]/.test(k) ? 'bg-surface-2' : 'bg-surface-3 text-muted'}`}
            >
              {k === '-' ? '−' : k}
            </motion.button>
          ))}
        </div>
      )}

      {editing && (
        <>
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={() => save()}
            disabled={!(value > 0) || !category}
            className="mt-4 w-full rounded-2xl bg-plan py-4 text-[16px] font-semibold text-white disabled:opacity-30"
          >
            Save {value > 0 ? inr(value) : ''}
          </motion.button>
          <button
            onClick={() => {
              if (!confirm) return setConfirm(true);
              void removeReceipt(editing.receipt);
              removeExpense(editing.id);
              close();
            }}
            className={`mt-1 w-full py-3 text-[14px] font-medium ${confirm ? 'text-miss' : 'text-faint'}`}
          >
            {confirm ? 'Tap again to delete' : 'Delete expense'}
          </button>
        </>
      )}
    </Sheet>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-[14px] font-medium">{title}</div>
        <div className="text-[12px] text-faint">{sub}</div>
      </div>
      {children}
    </div>
  );
}

/** Small preview of the receipt; tap to see it full screen. */
function ReceiptThumb({ path, onReplace, onRemove }: { path: string; onReplace: () => void; onRemove: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let live = true;
    setUrl(null);
    void receiptUrl(path).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [path]);
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface p-2 pr-3">
      <button onClick={() => url && setBig(true)} className="size-14 shrink-0 overflow-hidden rounded-lg bg-surface-3" aria-label="View receipt">
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-[20px]">📎</span>}
      </button>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium">Receipt</div>
        <div className="flex gap-3 text-[13px] font-medium">
          <button onClick={onReplace} className="min-h-9 text-plan">
            Replace
          </button>
          <button onClick={onRemove} className="min-h-9 text-faint">
            Remove
          </button>
        </div>
      </div>
      {big &&
        url &&
        createPortal(
          <button onClick={() => setBig(false)} className="fixed inset-0 z-[90] grid place-items-center bg-black/90 p-4" aria-label="Close receipt">
            <img src={url} alt="Receipt" className="max-h-full max-w-full rounded-xl object-contain" />
          </button>,
          document.body,
        )}
    </div>
  );
}
