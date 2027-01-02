import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { useUI } from '../store';
import { haptic } from '../lib/feedback';
import { MOODS } from '../lib/habitLook';
import { useStore } from '../store';

/**
 * Toasts. With Undo: bottom, by your thumb (lowers the fear of mis-taps).
 * Just information ("New badge"): a small pill at the top, so it never covers the rows you're tapping.
 */
export function Toast() {
  const toast = useUI((s) => s.toast);
  const hide = useUI((s) => s.hideToast);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(hide, toast.mood ? 5000 : toast.undo || toast.action ? 4000 : 2600);
    return () => clearTimeout(t);
  }, [toast, hide]);

  const top = !!toast && !toast.undo && !toast.action;
  const setFeeling = useStore((s) => s.setFeeling);
  const { showToast, openNote } = useUI.getState();
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 z-[65] flex justify-center px-4 ${
        top ? 'top-[max(env(safe-area-inset-top),10px)]' : 'bottom-[calc(max(env(safe-area-inset-bottom),12px)+74px)]'
      }`}
    >
      <AnimatePresence>
        {toast && top && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            onClick={hide}
            className="pointer-events-auto flex max-w-[92%] items-center gap-2 rounded-full bg-text px-3.5 py-2 text-bg shadow-xl"
          >
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: `var(--${toast.tone ?? 'habit'})` }} />
            <span className="truncate text-[13px] font-medium">{toast.message}</span>
          </motion.div>
        )}
        {toast && !top && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className="pointer-events-auto relative flex w-full max-w-md items-center gap-3 overflow-hidden rounded-2xl bg-text py-2.5 pr-2 pl-4 text-bg shadow-2xl"
          >
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ background: `var(--${toast.tone ?? 'habit'})` }}
            />
            {toast.mood ? (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">
                  {toast.message} <span className="font-normal opacity-60">· how was it?</span>
                </span>
                <span className="-ml-1.5 flex" role="group" aria-label="How was it?">
                  {MOODS.map((f, i) => (
                    <button
                      key={f}
                      aria-label={`Felt ${['awful', 'bad', 'okay', 'good', 'great'][i]}`}
                      onClick={() => {
                        haptic(6);
                        const m = toast.mood!;
                        setFeeling(m.day, m.id, { mood: i + 1 });
                        showToast(`Felt ${f} — saved`, { tone: 'habit', action: { label: 'Add note', run: () => openNote(m) } });
                      }}
                      className="grid size-10 place-items-center rounded-full text-[22px] active:scale-90 active:bg-bg/10"
                    >
                      {f}
                    </button>
                  ))}
                </span>
              </span>
            ) : (
              <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-snug font-medium">{toast.message}</span>
            )}
            {toast.action && (
              <button
                onClick={() => {
                  haptic(8);
                  toast.action?.run();
                  hide();
                }}
                className="min-h-11 shrink-0 rounded-xl bg-habit px-4 text-[14px] font-bold text-black/80"
              >
                {toast.action.label}
              </button>
            )}
            {toast.undo && (
              <button
                onClick={() => {
                  haptic(8);
                  toast.undo?.();
                  hide();
                }}
                className="min-h-11 shrink-0 rounded-xl bg-plan px-4 text-[14px] font-bold text-white"
              >
                Undo
              </button>
            )}
            <motion.span
              className="absolute bottom-0 left-0 h-[2px] bg-plan/60"
              initial={{ width: '100%' }}
              animate={{ width: '0%' }}
              transition={{ duration: toast.mood ? 5 : 4, ease: 'linear' }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
