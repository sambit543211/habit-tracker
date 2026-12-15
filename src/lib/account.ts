/**
 * No sign-up wall: the app works on this phone without an account.
 * An account is asked for only when it's needed (friends, sync, reminders),
 * and whatever was logged before carries over on the first sign-in.
 */
import { CLOUD_ENABLED } from '../config';
import { useSync } from '../sync';
import { useStore, useUI } from '../store';
import { circleApi, INVITE_MESSAGES } from './circle';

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

// ---------- Invite links: /?join=<user id>&from=<first name> ----------

const JOIN_KEY = 'sky-join';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface JoinInvite {
  id: string;
  from: string;
}

/** The link a friend opens to join you. */
export const inviteLink = (myId: string, myName: string) =>
  `${location.origin}/?join=${myId}&from=${encodeURIComponent(myName.slice(0, 30))}`;

/** Read an invite from the address (once, at start), keep it until it's used, and tidy the address. */
export function captureJoinLink() {
  try {
    const q = new URLSearchParams(location.search);
    const id = q.get('join');
    if (!id) return;
    q.delete('join');
    const from = (q.get('from') ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 30) || 'A friend';
    q.delete('from');
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    if (UUID.test(id)) localStorage.setItem(JOIN_KEY, JSON.stringify({ id, from } satisfies JoinInvite));
  } catch {
    /* storage unavailable */
  }
}

export function pendingJoin(): JoinInvite | null {
  try {
    const v = JSON.parse(localStorage.getItem(JOIN_KEY) ?? 'null') as JoinInvite | null;
    return v && UUID.test(v.id) ? v : null;
  } catch {
    return null;
  }
}

export function dropJoin() {
  try {
    localStorage.removeItem(JOIN_KEY);
  } catch {
    /* ignore */
  }
}

/** Ask the friend who shared the link to be in a circle together. */
export function joinFromInvite(j: JoinInvite) {
  if (hasAccount()) return void sendJoinRequest();
  useUI.getState().openAuth({
    mode: 'signup',
    reason: `Make a free account to keep habits with ${j.from}. Everything you have logged so far comes with you.`,
    then: 'circle',
  });
}

let sending = false;
async function sendJoinRequest() {
  const j = pendingJoin();
  if (!j || sending || !hasAccount()) return;
  sending = true;
  try {
    const r = await circleApi.invite(null, j.id);
    dropJoin();
    if (r === 'self') return;
    openCircle();
    useUI
      .getState()
      .showToast(
        r === 'invited' || r === 'already_invited' || r === 'already_member'
          ? `Request sent to ${j.from}. You'll be in a circle once they accept.`
          : (INVITE_MESSAGES[r] ?? r),
        { tone: r === 'invited' || r === 'already_invited' || r === 'already_member' ? 'habit' : 'miss' },
      );
  } catch {
    /* offline — the invite stays saved and is tried again next time */
  } finally {
    sending = false;
  }
}
