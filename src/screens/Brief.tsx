import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ModeSwitch } from '../components/ModeSwitch';
import { SunIcon } from '../components/icons';
import { BRIEF_URL } from '../config';

/**
 * Brief: your Morning Edition (news, markets, stocks, marketing…), live inside Sky.
 * It loads the real site, so anything new shipped there shows up here with no change to Sky.
 * Stays loaded once opened, so switching to Habits/Money and back keeps your place.
 */
export function Brief({ visible }: { visible: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  const [attempt, setAttempt] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const on = () => setOffline(!navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  // Back online after failing to load → try again by itself.
  useEffect(() => {
    if (!offline && !loaded) setAttempt((n) => n + 1);
  }, [offline]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`fixed inset-0 z-30 flex flex-col bg-bg ${visible ? '' : 'hidden'}`} aria-hidden={!visible}>
      <div className="safe-top mx-auto w-full max-w-md px-4">{visible && <ModeSwitch />}</div>
      {/* Runs to the bottom edge: Morning Edition keeps clear of the home bar itself. */}
      <div className="relative min-h-0 flex-1">
        {!offline || loaded ? (
          <iframe
            key={attempt}
            ref={frame}
            src={BRIEF_URL}
            title="Morning Edition"
            onLoad={() => setLoaded(true)}
            allow="clipboard-write; web-share; fullscreen"
            className={`size-full border-0 transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        ) : null}
        {!loaded && (
          <div className="absolute inset-0 grid place-items-center px-8 text-center">
            {offline ? (
              <div>
                <p className="text-[15px] font-semibold">You're offline</p>
                <p className="mt-1 text-[13.5px] text-muted">Your brief opens as soon as you're back online.</p>
              </div>
            ) : (
              <motion.div className="text-gold" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2.4, ease: 'linear' }} aria-label="Loading your brief">
                <SunIcon size={34} strokeWidth={2} />
              </motion.div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
