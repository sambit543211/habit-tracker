import { lazy, Suspense, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore, useUI } from './store';
import { useToday, isEvening } from './lib/useToday';
import { addDays, toKey } from './lib/date';
import { Today } from './screens/Today';
const Quick = lazy(() => import('./screens/Quick').then((m) => ({ default: m.Quick })));
const PlanTomorrow = lazy(() => import('./screens/PlanTomorrow').then((m) => ({ default: m.PlanTomorrow })));
const Insights = lazy(() => import('./screens/Insights').then((m) => ({ default: m.Insights })));
import { Onboarding } from './screens/Onboarding';
import { TabBar } from './components/TabBar';
import { ReasonSheet } from './components/ReasonSheet';
import { WaterSheet } from './components/WaterSheet';
import { PartsSheet } from './components/PartsSheet';
import { HabitPage, NoteSheet } from './components/HabitPage';
import { HabitEditor } from './components/HabitEditor';
import { PlanEditor } from './components/PlanEditor';
import { WeeklyReviewSheet } from './components/WeeklyReviewSheet';
import { Celebrations } from './components/Celebrations';
const Profile = lazy(() => import('./screens/Profile').then((m) => ({ default: m.Profile })));
const Quit = lazy(() => import('./screens/Quit').then((m) => ({ default: m.Quit })));
const Circle = lazy(() => import('./screens/Circle').then((m) => ({ default: m.Circle })));
const MoneyDaily = lazy(() => import('./screens/Money').then((m) => ({ default: m.MoneyDaily })));
const MoneyStats = lazy(() => import('./screens/Money').then((m) => ({ default: m.MoneyStats })));
const MoneyBudget = lazy(() => import('./screens/Money').then((m) => ({ default: m.MoneyBudget })));
import { ModeSwitch } from './components/ModeSwitch';
import { Brief } from './screens/Brief';
import { ExpenseSheet } from './components/ExpenseSheet';
import { NamePrompt } from './screens/NamePrompt';
import { Toast } from './components/Toast';
import { CloseDaySheet } from './components/CloseDaySheet';
import { useAppBadge } from './lib/useAppBadge';
import { Login } from './screens/Login';
import { Ring } from './components/Ring';
import { useSync } from './sync';
import { CLOUD_ENABLED } from './config';
import { afterSignIn, captureJoinLink } from './lib/account';

// An invite link (?join=…) is read before anything else tidies the address.
captureJoinLink();

export default function App() {
  const onboarded = useStore((s) => s.onboarded);
  const tab = useUI((s) => s.tab);
  const mode = useUI((s) => s.mode);
  // The brief loads once and then stays, so hopping to Habits/Money and back keeps your place.
  const [briefOpened, setBriefOpened] = useState(mode === 'brief');
  useEffect(() => {
    if (mode === 'brief') setBriefOpened(true);
  }, [mode]);
  // Warm the brief up quietly once the app has settled, so tapping Brief is quick — without slowing the start.
  useEffect(() => {
    const t = setTimeout(() => setBriefOpened(true), 4000);
    return () => clearTimeout(t);
  }, []);
  // #quick → the one-screen Quick page (save it to the Home Screen as a second icon).
  const [quick, setQuick] = useState(() => location.hash === '#quick');
  useEffect(() => {
    const on = () => setQuick(location.hash === '#quick');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // Deep links (?go=…) from notifications and shortcuts: open the exact screen, then tidy the address.
  useEffect(() => {
    const go = new URLSearchParams(location.search).get('go');
    if (!go) return;
    history.replaceState(null, '', location.pathname + location.hash);
    openDeepLink(go);
  }, []);
  const { today, hour } = useToday();
  // Money follows the calendar (like your bank): a payment at 1 am is the new day's, unlike habits,
  // whose day runs until 2 am. Recomputed whenever the hour changes.
  const calendarToday = toKey(new Date());
  const tomorrowEmpty = useStore((s) => !s.plans.some((p) => p.day === addDays(today, 1)));

  useAppBadge(today);
  // New day (or app opened after one): unfinished plans roll onto today.
  const ready = useSync((s) => s.ready);
  const planCount = useStore((s) => s.plans.length);
  useEffect(() => {
    if (!ready) return;
    const n = useStore.getState().rollOverPlans(today);
    useStore.getState().makeRepeats([today, addDays(today, 1)]);
    if (n) useUI.getState().showToast(`${n} unfinished plan${n > 1 ? 's' : ''} moved to today`, { tone: 'plan' });
  }, [today, ready, planCount]);
  const hasName = useStore((s) => !!s.profile.name);
  const session = useSync((s) => s.session);
  const synced = useSync((s) => !!s.lastSynced || s.status === 'offline' || s.status === 'error');
  const auth = useUI((s) => s.auth);
  const openAuth = useUI((s) => s.openAuth);
  // Signed in (and this device's data merged with the account): finish what sign-in was opened for.
  useEffect(() => {
    if (CLOUD_ENABLED && session && synced && hasName) afterSignIn();
  }, [session, synced, hasName]);

  // No sign-up wall: the app works on this phone, and an account is asked for only when it's needed.
  if (CLOUD_ENABLED && !ready) return <Splash />;
  if (CLOUD_ENABLED && !session && auth)
    return <Login reason={auth.reason} initialMode={auth.mode} onClose={() => openAuth(null)} />;
  if (CLOUD_ENABLED && session && auth && !synced) return <Splash />;
  if (CLOUD_ENABLED && session && !hasName) return <NamePrompt />;
  if (!onboarded) return <Onboarding />;

  if (quick)
    return (
      <>
        <Suspense fallback={<Splash />}>
          <Quick today={today} />
        </Suspense>
        <PlanEditor />
        <ReasonSheet />
        <WaterSheet />
        <PartsSheet />
        <HabitPage />
        <NoteSheet />
        <Toast />
      </>
    );

  // Brief sits first in both trees, so React keeps the same page loaded when you switch away and back.
  if (mode === 'brief')
    return (
      <>
        <Brief visible />
        <Toast />
      </>
    );

  return (
    <>
      {briefOpened ? <Brief visible={false} /> : null}
      <div className="status-cover" aria-hidden />
      {/* The screens scroll in here, below the status bar: nothing passes under the Dynamic Island, so iOS has nothing to blur there. */}
      <div id="app-scroll" className="app-scroll">
      <main className="mx-auto min-h-full w-full max-w-md px-4 pt-2.5 pb-28">
        <ModeSwitch />
        {/* New tab fades in straight away; waiting for the old one to fade out made every tap feel slow. */}
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <Suspense fallback={<div className="min-h-[60dvh]" />}>
              {tab === 'today' && <Today today={today} hour={hour} />}
              {tab === 'plan' && <PlanTomorrow today={today} hour={hour} />}
              {tab === 'insights' && <Insights today={today} />}
              {tab === 'profile' && <Profile today={today} />}
              {tab === 'quit' && <Quit today={today} />}
              {tab === 'circle' && <Circle today={today} />}
              {tab === 'money' && <MoneyDaily today={calendarToday} />}
              {tab === 'mstats' && <MoneyStats today={calendarToday} />}
              {tab === 'budget' && <MoneyBudget today={calendarToday} />}
            </Suspense>
          </motion.div>
      </main>
      </div>
      <TabBar planBadge={isEvening(hour) && tomorrowEmpty} />
      <HabitEditor />
      <PlanEditor />
      <WeeklyReviewSheet today={today} />
      <CloseDaySheet today={today} />
      <Celebrations today={today} />
      <ReasonSheet />
      <WaterSheet />
      <PartsSheet />
        <HabitPage />
        <NoteSheet />
      <ExpenseSheet today={calendarToday} />
      <Toast />
    </>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}>
        <Ring value={0.7} color="var(--habit)" size={56} stroke={6} />
      </motion.div>
    </div>
  );
}

/** ?go=today|plan|insights|circle|quit|craving|money|expense|sort|mstats|budget|brief */
function openDeepLink(go: string) {
  const ui = useUI.getState();
  if (go === 'brief') return ui.setMode('brief');
  const money = ['money', 'expense', 'sort', 'mstats', 'budget'].includes(go);
  ui.setMode(money ? 'money' : 'habits');
  const tab = ({ today: 'today', plan: 'plan', insights: 'insights', circle: 'circle', quit: 'quit', craving: 'quit', money: 'money', expense: 'money', sort: 'money', mstats: 'mstats', budget: 'budget' } as const)[go as 'today'];
  if (tab) ui.setTab(tab);
  if (go === 'craving') ui.setCraving(true);
  if (go === 'expense') ui.openExpense('new');
}
