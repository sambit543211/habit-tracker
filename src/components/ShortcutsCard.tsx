import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSync } from '../sync';
import { useUI } from '../store';
import { APP_NAME } from '../config';
import { SIRI_EXAMPLES, SiriGuide } from './SiriGuide';
import { SmsGuide } from './SmsGuide';
import { isIOS } from '../lib/push';

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Me → Settings: the Quick page (second Home Screen icon) and "Hey Siri" via Apple Shortcuts. */
export function ShortcutsCard() {
  const session = useSync((s) => s.session);
  const showToast = useUI((s) => s.showToast);
  // The key itself stays on this phone (the server only keeps a fingerprint of it), so you can copy it again anytime.
  const [key, setKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem('sky-siri-key');
    } catch {
      return null;
    }
  });
  // Is there a key on the account already (maybe made on another phone)? Then making one replaces it.
  const [hasKey, setHasKey] = useState(false);
  useEffect(() => {
    if (!supabase || !session) return;
    void supabase
      .from('profiles')
      .select('shortcut_key_hash')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => setHasKey(!!data?.shortcut_key_hash));
  }, [session]);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [smsGuide, setSmsGuide] = useState(false);
  const apple = isIOS() || /Mac/.test(navigator.userAgent);
  const quickUrl = `${location.origin}${location.pathname}#quick`;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${what} copied`, { tone: 'plan' });
    } catch {
      showToast("Couldn't copy — select and copy it instead", { tone: 'miss' });
    }
  };

  const makeKey = async () => {
    if (!supabase || !session) return;
    setBusy(true);
    const k = b64url(crypto.getRandomValues(new Uint8Array(24)));
    const { error } = await supabase.from('profiles').update({ shortcut_key_hash: await sha256(k) }).eq('user_id', session.user.id);
    setBusy(false);
    if (error) return showToast("Couldn't create the key — try again", { tone: 'miss' });
    try {
      localStorage.setItem('sky-siri-key', k);
    } catch {
      /* private mode: still shown while the guide is open */
    }
    setKey(k);
    setHasKey(true);
  };

  return (
    <section className="card px-4 py-4">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">Quick access</h2>

      <div className="mt-3">
        <div className="text-[15px] font-semibold">⚡ Quick page</div>
        <p className="mt-0.5 text-[12.5px] text-muted">One screen to tick habits, add water and add a plan in 2 seconds. Save it as a second icon:</p>
        <ol className="mt-1.5 list-decimal pl-5 text-[12.5px] text-muted">
          <li>Copy the link and open it in Safari</li>
          <li>Share → Add to Home Screen → name it “{APP_NAME} Quick”</li>
        </ol>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <a href="#quick" className="grid min-h-11 place-items-center rounded-2xl bg-surface-2 text-[14px] font-semibold">
            Open it
          </a>
          <button onClick={() => void copy(quickUrl, 'Link')} className="min-h-11 rounded-2xl bg-surface-2 text-[14px] font-semibold">
            Copy link
          </button>
        </div>
      </div>

      {!apple ? (
        <p className="mt-4 border-t border-line pt-3 text-[12.5px] text-muted">
          🎙 Voice entry with Siri and auto-logging bank SMS use Apple Shortcuts, so they work on iPhone and iPad only. On this phone, use 📋 Paste SMS on Spends.
        </p>
      ) : (
      <>
      <div className="mt-4 border-t border-line pt-3">
        <div className="text-[15px] font-semibold">🎙 Hey Siri, {APP_NAME}</div>
        <p className="mt-0.5 text-[12.5px] text-muted">Talk normally — Siri adds it to {APP_NAME} and reads back what it did:</p>
        <ul className="mt-2 flex flex-col gap-1 text-[12.5px]">
          {SIRI_EXAMPLES.slice(0, 4).map(([e, say, does]) => (
            <li key={say} className="flex gap-2">
              <span aria-hidden>{e}</span>
              <span className="text-text">“{say}”</span>
              <span className="ml-auto shrink-0 text-faint">{does}</span>
            </li>
          ))}
        </ul>
        {!session ? (
          <p className="mt-2 text-[12.5px] text-faint">Sign in to set up Siri.</p>
        ) : (
          <button onClick={() => setGuide(true)} className="mt-3 min-h-11 w-full rounded-2xl bg-plan text-[14px] font-semibold text-white">
            Set up Siri — step by step
          </button>
        )}
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <div className="text-[15px] font-semibold">📩 Auto-log bank SMS</div>
        <p className="mt-0.5 text-[12.5px] text-muted">Every “Rs … debited” text from your bank lands in Money — no typing. New shops ask you once what they were.</p>
        <button onClick={() => setSmsGuide(true)} className="mt-2 min-h-11 w-full rounded-2xl bg-surface-2 text-[14px] font-semibold">
          Show the steps
        </button>
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <div className="text-[15px] font-semibold">📱 Home Screen and Lock Screen widgets</div>
        <p className="mt-0.5 text-[12.5px] text-muted">Today's score, habits and plans, synced with {APP_NAME}. One script does every size. Tap a widget to open {APP_NAME}.</p>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-[13px] text-muted">
          <li>
            Get <a href="https://apps.apple.com/app/scriptable/id1405459188" className="font-semibold text-plan">Scriptable</a> (free) from the App Store.
          </li>
          <li>Tap <b className="text-text">Copy script</b> below. In Scriptable tap <b className="text-text">+</b>, paste, and rename it <b className="text-text">{APP_NAME}</b> (tap the title at the top).</li>
          <li>Tap <b className="text-text">Copy my key</b>, then ▶ in Scriptable and paste the key when asked. It stays in your phone's Keychain.</li>
          <li>
            Home Screen: hold an empty spot → <b className="text-text">Edit</b> → <b className="text-text">Add Widget</b> → Scriptable → pick a size → <b className="text-text">Add</b>. Tap the new widget → Script: <b className="text-text">{APP_NAME}</b>.
          </li>
          <li>
            Lock Screen: hold the Lock Screen → <b className="text-text">Customize</b> → <b className="text-text">Lock Screen</b> → tap the box under the clock → Scriptable → add the circle or rectangle. Tap it → Script: <b className="text-text">{APP_NAME}</b>. For the circle, Parameter can be empty (score), <b className="text-text">habits</b> or <b className="text-text">plans</b>.
          </li>
        </ol>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            onClick={() =>
              void fetch('/sky-widget.js')
                .then((r) => (r.ok ? r.text() : Promise.reject()))
                .then((t) => copy(t, 'Widget script'))
                .catch(() => showToast("Couldn't load the script — try again", { tone: 'miss' }))
            }
            className="min-h-11 rounded-2xl bg-plan text-[14px] font-semibold text-white"
          >
            Copy script
          </button>
          <button
            onClick={() => (key ? void copy(key, 'Key') : setGuide(true))}
            className="min-h-11 rounded-2xl bg-surface-2 text-[14px] font-semibold"
          >
            {key ? 'Copy my key' : 'Get my key'}
          </button>
        </div>
      </div>
      </>
      )}
      <SmsGuide open={smsGuide} onClose={() => setSmsGuide(false)} />
      <SiriGuide open={guide} onClose={() => setGuide(false)} siriKey={key} hasKey={hasKey} onMakeKey={() => void makeKey()} busy={busy} />
    </section>
  );
}
