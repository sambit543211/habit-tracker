import { motion } from 'framer-motion';
import { useState } from 'react';
import { Sheet } from './Sheet';
import { useStore } from '../store';
import { moneyOf } from '../lib/money';
import type { MoneyCategory } from '../types';

/** A sensible emoji for a new category from its name ("Pet food" → 🐶). */
export function emojiFor(name: string) {
  const n = name.toLowerCase();
  const map: [RegExp, string][] = [
    [/pet|dog|cat/, '🐶'], [/baby|kid|child|school/, '🧒'], [/car|fuel/, '🚗'], [/bike|scooter/, '🏍️'], [/office|work|business/, '💼'],
    [/travel|flight|trip/, '✈️'], [/coffee|tea|chai/, '☕'], [/food|meal|snack/, '🍲'], [/health|doctor|medic/, '🩺'], [/phone|mobile/, '📱'],
    [/game|play/, '🎮'], [/book|study|course/, '📚'], [/gift|donat/, '🎁'], [/home|house|maid/, '🏠'], [/mom|mother|family|parent|dad/, '💝'],
    [/gym|fit|sport/, '🏋️'], [/cloth|fashion/, '👕'], [/beauty|makeup|salon/, '💄'], [/smok|cigar/, '🚬'], [/party|friend/, '🎉'], [/loan|emi|bank/, '🏦'],
  ];
  return map.find(([re]) => re.test(n))?.[1] ?? '🏷️';
}

/** "+ New" tile: name it right where you're picking, and it's created and chosen in one go. */
export function NewCategoryTile({ onCreated, tall = false }: { onCreated: (c: MoneyCategory) => void; tall?: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const create = () => {
    const n = name.trim();
    if (!n) return;
    const st = useStore.getState();
    const money = moneyOf(st.profile.money);
    const existing = money.categories.find((c) => c.name.toLowerCase() === n.toLowerCase());
    const c = existing ?? { id: `c-${crypto.randomUUID().slice(0, 8)}`, name: n.charAt(0).toUpperCase() + n.slice(1), emoji: emojiFor(n) };
    if (!existing) st.setMoney({ categories: [...money.categories.filter((x) => x.id !== 'other'), c, ...money.categories.filter((x) => x.id === 'other')] });
    setName('');
    setOpen(false);
    onCreated(c);
  };
  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className={`flex ${tall ? 'min-h-[72px]' : 'min-h-[64px]'} flex-col items-center justify-center gap-0.5 rounded-2xl border border-dashed border-line-strong/60 text-[12px] font-semibold text-plan`}
      >
        <span className="text-[20px] leading-none">＋</span>
        New
      </button>
    );
  return (
    <div className="col-span-4 flex items-center gap-2 rounded-2xl bg-surface-2 p-1.5 pl-3">
      <span className="text-[20px]" aria-hidden>
        {emojiFor(name)}
      </span>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value.slice(0, 30))}
        onKeyDown={(e) => e.key === 'Enter' && create()}
        enterKeyHint="done"
        placeholder="New category, e.g. Pets"
        aria-label="New category name"
        className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-faint"
      />
      <button onClick={create} disabled={!name.trim()} className="min-h-10 rounded-xl bg-plan px-4 text-[14px] font-semibold text-white disabled:opacity-30">
        Add
      </button>
    </div>
  );
}

/** Every category as a grid of big tap targets — no scrolling sideways, nothing hidden. */
export function CategoryPicker({
  open,
  title,
  categories,
  onPick,
  onClose,
  onSkip,
}: {
  open: boolean;
  title: string;
  categories: MoneyCategory[];
  onPick: (c: MoneyCategory) => void;
  onClose: () => void;
  /** "Don't count" (own-account transfer, money lent…) */
  onSkip?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} z={60}>
      <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What was it?</h2>
      <p className="mt-0.5 truncate text-[14px] text-muted">{title}</p>
      <div className="mt-4 grid grid-cols-4 gap-1.5">
        {categories.map((c) => (
          <motion.button
            key={c.id}
            whileTap={{ scale: 0.92 }}
            onClick={() => onPick(c)}
            className="flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2 px-1"
          >
            <span className="text-[24px] leading-none" aria-hidden>
              {c.emoji}
            </span>
            <span className="line-clamp-2 text-center text-[11.5px] leading-tight font-medium text-muted">{c.name}</span>
          </motion.button>
        ))}
        <NewCategoryTile tall onCreated={onPick} />
      </div>
      <p className="mt-2 text-[12px] text-faint">Sky remembers this payee and suggests it next time.</p>
      {onSkip && (
        <button onClick={onSkip} className="mt-2 min-h-11 w-full rounded-2xl bg-surface-2 text-[14px] font-medium text-muted">
          Don't count it (transfer, money lent…)
        </button>
      )}
    </Sheet>
  );
}
