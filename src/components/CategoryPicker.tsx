import { motion } from 'framer-motion';
import { Sheet } from './Sheet';
import type { MoneyCategory } from '../types';

/** Every category as a grid of big tap targets — no scrolling sideways, nothing hidden. */
export function CategoryPicker({
  open,
  title,
  categories,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  categories: MoneyCategory[];
  onPick: (c: MoneyCategory) => void;
  onClose: () => void;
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
      </div>
    </Sheet>
  );
}
