import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ModeSwitch } from '../components/ModeSwitch';
import { SunIcon } from '../components/icons';
import { BRIEF_URL } from '../config';
import { useUI } from '../store';

/**
 * Brief: your Morning Edition (news, markets, stocks, marketing…), live inside Sky.
 * It loads the real site, so anything new shipped there shows up here with no change to Sky.
 * Stays loaded once opened, so switching to Habits/Money and back keeps your place.
 */
/**
 * Full screen height. Newer iPhones stop a panel pinned to the bottom edge (bottom: 0) short of
 * the real bottom in a Home Screen app, which left a strip under the brief. So the panel is
 * sized from the top instead: the largest viewport height, or, in the Home Screen app, the
 * screen's own height, whichever is taller.
 */
const standalone =
  typeof window !== 'undefined' &&
  ((navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches);
const FULL_HEIGHT = standalone ? `max(100lvh, ${window.screen.height}px)` : '100lvh';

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

  // Tell the page how much room our switch takes and how much the home bar needs. The phone
  // measures a page shown inside Sky as if it filled the screen, so it fills the screen (under
  // the switch) and uses these exact numbers, instead of guessing.
  const header = useRef<HTMLDivElement>(null);
  const homeBar = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  // The phone only draws a page shown inside Sky down to the visible viewport, while Sky itself
  // can draw to the very bottom. So the brief gets exactly the visible height, and Sky paints the
  // rest (behind the home bar) in the brief's own bar colour: the bar reads as one piece.
  const visibleH = () => Math.round(Math.min(window.innerHeight, window.visualViewport?.height ?? Infinity));
  const [frameH, setFrameH] = useState(visibleH);
  const [barColor, setBarColor] = useState<string | null>(null);
  const send = () => {
    const h = visibleH();
    setFrameH(h);
    const full = layer.current?.getBoundingClientRect().height ?? h;
    const strip = Math.max(0, full - h);
    const top = header.current?.getBoundingClientRect().bottom ?? 0;
    const home = homeBar.current?.getBoundingClientRect().height ?? 0;
    // Room the brief's own bottom bar still needs above the home bar (none if Sky's strip covers it).
    const bottom = Math.max(0, home - strip);
    if (top > 0) frame.current?.contentWindow?.postMessage({ type: 'sky:frame', top, bottom }, new URL(BRIEF_URL).origin);
  };
  useEffect(() => {
    if (!visible) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'sky:ready') {
        if (typeof e.data.bar === 'string' && /^(rgba?|#|color)/.test(e.data.bar)) setBarColor(e.data.bar.slice(0, 60));
        send();
      }
    };
    window.addEventListener('message', onMessage);
    const sizes = () => {
      const full = Math.round(layer.current?.getBoundingClientRect().height ?? 0);
      const f = frame.current?.getBoundingClientRect();
      useUI.getState().showToast(
        `📐 S${window.screen.height} W${window.innerHeight} V${Math.round(window.visualViewport?.height ?? 0)} P${full} B${Math.round(f?.height ?? 0)} H${Math.round(homeBar.current?.getBoundingClientRect().height ?? 0)}`,
      );
    };
    window.addEventListener('sky:brief-sizes', sizes);
    window.addEventListener('resize', send);
    window.visualViewport?.addEventListener('resize', send);
    const ro = header.current ? new ResizeObserver(send) : null;
    if (header.current) ro?.observe(header.current);
    send();
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('sky:brief-sizes', sizes);
      window.removeEventListener('resize', send);
      window.visualViewport?.removeEventListener('resize', send);
      ro?.disconnect();
    };
  }, [visible, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={layer} className={`fixed inset-x-0 top-0 z-30 bg-bg ${visible ? '' : 'hidden'}`} style={{ height: FULL_HEIGHT }} aria-hidden={!visible}>
      <div ref={homeBar} className="pointer-events-none invisible absolute bottom-0 h-[env(safe-area-inset-bottom)] w-px" aria-hidden />
      {/* Behind the home bar: the brief's bar colour, so its section chips sit on one continuous bar */}
      <div className="absolute inset-x-0 bottom-0" style={{ top: frameH, background: barColor ?? 'var(--surface)' }} aria-hidden />
      <div className="absolute inset-x-0 top-0" style={{ height: frameH }}>
        {!offline || loaded ? (
          <iframe
            key={attempt}
            ref={frame}
            src={BRIEF_URL}
            title="Morning Edition"
            onLoad={() => {
              setLoaded(true);
              send();
            }}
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
      <div ref={header} className="safe-top absolute inset-x-0 top-0 z-10 bg-bg">
        <div className="mx-auto w-full max-w-md px-4">{visible && <ModeSwitch />}</div>
      </div>
    </div>
  );
}
