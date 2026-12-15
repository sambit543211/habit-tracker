import { useState } from 'react';
import { signOut, useSync } from '../sync';
import { useUI } from '../store';
import { CLOUD_ENABLED } from '../config';

/** Account + sync status, shown at the bottom of the Habits tab. */
export function AccountCard() {
  const { session, status, pending } = useSync();
  const [confirm, setConfirm] = useState(false);
  if (!session) {
    if (!CLOUD_ENABLED) return null;
    // Using the app without an account: say where the data lives and what an account adds.
    return (
      <section className="card mt-2 px-4 py-4">
        <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">Account</h2>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted">
          Your data is saved on this phone only. A free account backs it up, keeps it in sync on your other devices, turns on reminders and lets you add friends.
        </p>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => useUI.getState().openAuth({ mode: 'signup', reason: 'Everything you have logged so far comes with you.' })}
            className="min-h-11 flex-1 rounded-2xl bg-text text-[14.5px] font-semibold text-bg"
          >
            Create account
          </button>
          <button
            onClick={() => useUI.getState().openAuth({ mode: 'signin' })}
            className="min-h-11 flex-1 rounded-2xl border border-line bg-surface-2 text-[14.5px] font-semibold"
          >
            Sign in
          </button>
        </div>
      </section>
    );
  }

  const label =
    status === 'syncing'
      ? 'Syncing…'
      : status === 'offline'
        ? `Offline · ${pending} change${pending === 1 ? '' : 's'} waiting`
        : status === 'error' || pending
          ? `Couldn't sync yet · will retry`
          : 'All changes synced';
  const dot = status === 'idle' && !pending ? 'var(--habit)' : status === 'syncing' ? 'var(--plan)' : 'var(--gold)';

  return (
    <section className="card mt-2 px-4 py-4">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">Account</h2>
      <div className="mt-2 truncate text-[15px] font-medium">{session.user.email}</div>
      <div className="mt-1 flex items-center gap-2 text-[13px] text-muted">
        <span className="size-2 rounded-full" style={{ background: dot }} />
        {label}
      </div>
      <button
        onClick={() => {
          if (!confirm) return setConfirm(true);
          void signOut();
        }}
        className={`mt-3 text-[14px] font-medium ${confirm ? 'text-miss' : 'text-faint'}`}
      >
        {confirm ? 'Tap again to sign out' : 'Sign out'}
      </button>
    </section>
  );
}
