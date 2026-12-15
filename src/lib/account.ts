/**
 * No sign-up wall: the app works on this phone without an account.
 * An account is asked for only when it's needed (friends, sync, reminders),
 * and whatever was logged before carries over on the first sign-in.
 */
import { CLOUD_ENABLED } from '../config';
import { useSync } from '../sync';
import { useStore, useUI } from '../store';
import { circleApi, useCircle } from './circle';
import { dayKeyAt } from './date';

export const hasAccount = () => !CLOUD_ENABLED || !!useSync.getState().session;

const openCircle = () => {
  const ui = useUI.getState();
  if (ui.mode !== 'habits') ui.setMode('habits');
  useStore.getState().setProfile({ circle: true });
  ui.setTab('circle');
};

/** Turn Circle on. Without an account, ask for one first and open Circle right after. */
export function startCircle() {
  if (hasAccount()) return openCircle();
  useUI.getState().openAuth({
    mode: 'signup',
    reason: 'Make a free account so friends can find you. Everything you have logged so far comes with you.',
    then: 'circle',
  });
}

/** Called once signed in, synced and named: finish whatever the sign-in screen was opened for. */
export function afterSignIn() {
  const ui = useUI.getState();
  const ask = ui.auth;
  if (ask) ui.openAuth(null);
  if (ask?.then === 'circle') openCircle();
  void sendJoinRequest();
}

// ---------- Invite links: /?c=<token> joins one circle (like a WhatsApp group link) ----------

const JOIN_KEY = 'sky-join';
const TOKEN = /^[0-9a-f]{32}$/;

export interface JoinInvite {
  token: string;
  /** Filled in from the server: who shared it and the circle's name */
  from?: string;
  circle?: string;
}

/** The link a friend opens to join this circle. */
export const inviteLink = (token: string) => `${location.origin}/?c=${token}`;

const save = (j: JoinInvite | null) => {
  try {
    if (j) localStorage.setItem(JOIN_KEY, JSON.stringify(j));
    else localStorage.removeItem(JOIN_KEY);
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event('sky-join'));
};

/** Read an invite from the address (once, at start), keep it until it's used, and tidy the address. */
export function captureJoinLink() {
  try {
    const q = new URLSearchParams(location.search);
    const token = q.get('c');
    if (!token) return;
    q.delete('c');
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    if (!TOKEN.test(token)) return;
    save({ token });
    // Who invited you and to which circle (shown before you have an account).
    void circleApi.linkInfo(token).then(
      (info) => {
        if (pendingJoin()?.token !== token) return;
        if (info.status !== 'ok') {
          save(null);
          useUI.getState().showToast(LINK_MESSAGES[info.status] ?? 'That invite link no longer works', { tone: 'miss' });
          return;
        }
        save({ token, from: info.from, circle: info.circle });
      },
      () => {},
    );
  } catch {
    /* storage unavailable */
  }
}

export function pendingJoin(): JoinInvite | null {
  try {
    const v = JSON.parse(localStorage.getItem(JOIN_KEY) ?? 'null') as JoinInvite | null;
    return v && TOKEN.test(v.token) ? v : null;
  } catch {
    return null;
  }
}

export const dropJoin = () => save(null);

const LINK_MESSAGES: Record<string, string> = {
  expired: 'That invite link has expired. Ask your friend for a new one.',
  invalid: 'That invite link no longer works. Ask your friend for a new one.',
  full: 'That circle is full (6 people).',
  too_many: "You're already in 5 circles.",
};

/** Join the circle behind the link; without an account, make one first. */
export function joinFromInvite(j: JoinInvite) {
  if (hasAccount()) return void sendJoinRequest();
  useUI.getState().openAuth({
    mode: 'signup',
    reason: `Make a free account to join ${j.from ?? 'your friend'}${j.circle ? ` in “${j.circle}”` : ''}. Everything you have logged so far comes with you.`,
    then: 'circle',
  });
}

let sending = false;
async function sendJoinRequest() {
  const j = pendingJoin();
  if (!j || sending || !hasAccount()) return;
  sending = true;
  try {
    const r = await circleApi.joinLink(j.token);
    dropJoin();
    const ok = r === 'joined' || r === 'already_member';
    if (ok) openCircle();
    useUI
      .getState()
      .showToast(ok ? `🎉 You're in${j.circle ? ` “${j.circle}”` : ' the circle'}` : (LINK_MESSAGES[r] ?? r), { tone: ok ? 'habit' : 'miss' });
    if (ok) void useCircle.getState().refresh(dayKeyAt(new Date()));
  } catch {
    /* offline — the invite stays saved and is tried again next time */
  } finally {
    sending = false;
  }
}
