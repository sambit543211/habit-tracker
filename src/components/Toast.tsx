import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { useUI } from '../store';
import { haptic } from '../lib/feedback';

/**
 * Toasts. With Undo: bottom, by your thumb (lowers the fear of mis-taps).
 * Just information ("New badge"): a small pill at the top, so it never covers the rows you're tapping.
 */
export function Toast() {
  const toast = useUI((s) => s.toast);
  const hide = useUI((s) => s.hideToast);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(hide, toast.undo ? 4000 : 2600);
    return () => clearTimeout(t);
  }, [toast, hide]);

  const top = !!toast && !toast.undo;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 z-[65] flex justify-center px-4 ${
        top ? 'top-[max(env(safe-area-inset-top),10px)]' : 'bottom-[calc(max(env(safe-area-inset-bottom),12px)+84px)]'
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
            <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-snug font-medium">{toast.message}</span>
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
              transition={{ duration: 4, ease: 'linear' }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
