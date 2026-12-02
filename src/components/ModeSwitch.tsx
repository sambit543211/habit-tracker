import { useRef } from 'react';
import { motion } from 'framer-motion';
import { useUI } from '../store';
import type { Mode } from '../store';
import { haptic } from '../lib/feedback';
import { CheckIcon, SunIcon, WalletIcon } from './icons';

/** Each space has its own colour, so the filled tab always says where you are. */
const MODES: { id: Mode; label: string; Icon: typeof SunIcon; bg: string; fg: string }[] = [
  { id: 'habits', label: 'Habits', Icon: CheckIcon, bg: 'var(--habit)', fg: 'var(--on-habit)' },
  { id: 'money', label: 'Money', Icon: WalletIcon, bg: 'var(--plan)', fg: 'var(--on-accent)' },
  { id: 'brief', label: 'Brief', Icon: SunIcon, bg: 'var(--gold)', fg: '#1c1200' },
];

/** Habits · Money · Brief, at the top of every main screen. */
export function ModeSwitch() {
  const mode = useUI((s) => s.mode);
  const setMode = useUI((s) => s.setMode);
  const taps = useRef<number[]>([]);
  return (
    <div className="pb-2">
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface-2 p-1" role="tablist" aria-label="Habits, Money or Brief">
        {MODES.map(({ id, label, Icon, bg, fg }) => {
          const on = mode === id;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              onClick={() => {
                // Hidden check: tap the open Brief tab 3 times quickly to see the screen sizes the phone reports.
                if (on && id === 'brief') {
                  const now = Date.now();
                  taps.current = taps.current.filter((t) => now - t < 1200).concat(now);
                  if (taps.current.length >= 3) {
                    taps.current = [];
                    window.dispatchEvent(new Event('sky:brief-sizes'));
                  }
                }
                if (on) return;
                haptic(8);
                setMode(id);
                window.scrollTo({ top: 0 });
              }}
              className={`relative flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-[14px] font-semibold transition-colors ${on ? '' : 'text-muted active:bg-surface-3'}`}
              style={on ? { color: fg } : undefined}
            >
              {on && (
                <motion.span
                  layoutId="mode-pill"
                  className="absolute inset-0 rounded-xl"
                  style={{ background: bg, boxShadow: `0 4px 14px color-mix(in srgb, ${bg} 35%, transparent)` }}
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                />
              )}
              <Icon size={17} strokeWidth={on ? 2.6 : 2} className="relative" />
              <span className="relative">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
