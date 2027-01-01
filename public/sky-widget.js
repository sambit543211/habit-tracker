// Sky — Home Screen widget for Scriptable (iPhone).
// Shows today's habits and plans from your Sky account. Read-only: tap it to open Sky.
// One script for every size: Home Screen (small, medium, large) and Lock Screen (circle, rectangle, one line by the date).
// Lock Screen circle: leave Parameter empty for today's score, or type habits or plans for that ring.
// Your Sky key is kept in this phone's Keychain (Scriptable's secure storage), never in this script.
// Run it once in Scriptable to paste your key; run it again to see a preview or change the key.

const API = 'https://ybzfvipjezwoyfjnqxmg.supabase.co/functions/v1/widget-today';
const APP = 'https://habit-tracker-inky-pi.vercel.app/';
const KEY = 'sky-widget-key';
const CACHE = 'sky-widget-cache.json';

const C = {
  bg: Color.dynamic(new Color('#F6F5F2'), new Color('#0A0A0C')),
  card: Color.dynamic(new Color('#FFFFFF'), new Color('#16161B')),
  ink: Color.dynamic(new Color('#111114'), new Color('#F5F5F7')),
  muted: Color.dynamic(new Color('#64646D'), new Color('#9A9AA4')),
  faint: Color.dynamic(new Color('#9A9AA4'), new Color('#5E5E68')),
  habit: Color.dynamic(new Color('#0E9F6E'), new Color('#3DDC97')),
  plan: Color.dynamic(new Color('#6E5BFF'), new Color('#8B7CFF')),
  miss: Color.dynamic(new Color('#D93C42'), new Color('#FF5C6C')),
  part: Color.dynamic(new Color('#E36A0F'), new Color('#FB923C')),
  water: Color.dynamic(new Color('#0284C7'), new Color('#38BDF8')),
  gold: Color.dynamic(new Color('#B45309'), new Color('#FFB547')),
};

// ---------- data ----------
async function getKey() {
  if (Keychain.contains(KEY)) return Keychain.get(KEY);
  if (!config.runsInApp) return null;
  return askKey();
}
async function askKey() {
  const a = new Alert();
  a.title = 'Your Sky key';
  a.message = 'In Sky: Me → Settings → Set up Siri → copy your key, then paste it here.';
  a.addSecureTextField('Paste your key', '');
  a.addAction('Save');
  a.addCancelAction('Cancel');
  if ((await a.present()) === -1) return null;
  const k = a.textFieldValue(0).trim();
  if (k.length < 20) return null;
  Keychain.set(KEY, k);
  return k;
}

async function load(key) {
  const fm = FileManager.local();
  const cachePath = fm.joinPath(fm.cacheDirectory(), CACHE);
  try {
    const r = new Request(API);
    r.headers = { 'x-sky-key': key };
    r.timeoutInterval = 15;
    const data = await r.loadJSON();
    if (r.response.statusCode === 401) return { error: 'key' };
    if (r.response.statusCode !== 200 || !data || !Array.isArray(data.habits)) throw new Error('bad reply');
    fm.writeString(cachePath, JSON.stringify({ at: Date.now(), data }));
    return { data };
  } catch (e) {
    // Offline or Sky busy: show the last day we got, if it's still today's.
    if (fm.fileExists(cachePath)) {
      const c = JSON.parse(fm.readString(cachePath));
      if (Date.now() - c.at < 12 * 3600e3) return { data: c.data, stale: c.at };
    }
    return { error: 'offline' };
  }
}

// ---------- drawing ----------
const font = (size, weight) =>
  weight === 'bold' ? Font.boldSystemFont(size) : weight === 'semibold' ? Font.semiboldSystemFont(size) : weight === 'medium' ? Font.mediumSystemFont(size) : Font.systemFont(size);

function text(stack, s, size, color, weight, lines = 1) {
  const t = stack.addText(String(s));
  t.font = font(size, weight);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.8;
  return t;
}
function icon(stack, name, color, size) {
  const sym = SFSymbol.named(name);
  sym.applyFont(Font.systemFont(size));
  const img = stack.addImage(sym.image);
  img.imageSize = new Size(size, size);
  img.tintColor = color;
  return img;
}
const fmtTime = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`;
};
const L = (ml) => String(+(ml / 1000).toFixed(1));

function habitRow(parent, h, size) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.spacing = 5;
  const partial = h.state === 'done' && h.share < 1;
  const [sym, col] =
    h.state === 'done'
      ? [partial ? 'circle.lefthalf.filled' : 'checkmark.circle.fill', partial ? C.part : C.habit]
      : h.state === 'missed'
        ? ['xmark.circle.fill', C.miss]
        : h.state === 'skipped'
          ? ['moon.zzz', C.faint]
          : h.water
            ? ['drop', C.water]
            : ['circle', C.faint];
  icon(row, sym, col, size + 1);
  text(row, h.name, size, h.state === 'open' ? C.ink : C.muted, h.state === 'open' ? 'medium' : 'regular');
  row.addSpacer();
  if (h.water && h.state !== 'done') text(row, `${L(h.water.ml)}/${L(h.water.target)}L`, size - 2, C.water, 'medium');
  else if (h.week) text(row, `${h.week.done}/${h.week.target} wk`, size - 2, h.week.done >= h.week.target ? C.habit : C.muted, 'medium');
}

function planRow(parent, p, size) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.spacing = 5;
  const [sym, col] = p.state === 'done' ? ['checkmark.circle.fill', C.plan] : p.state === 'missed' ? ['xmark.circle.fill', C.miss] : ['circle', C.faint];
  icon(row, sym, col, size + 1);
  if (p.must && p.state === 'open') icon(row, 'star.fill', C.gold, size - 3);
  text(row, p.title, size, p.state === 'open' ? C.ink : C.muted, p.state === 'open' ? 'medium' : 'regular');
  row.addSpacer();
  if (p.start) text(row, fmtTime(p.start), size - 2, p.state === 'open' ? C.plan : C.faint, 'medium');
}

function column(parent, title, color, done, total, items, max, draw, size, url) {
  const col = parent.addStack();
  col.layoutVertically();
  col.spacing = size >= 13 ? 6 : 4;
  col.url = url;
  const head = col.addStack();
  head.layoutHorizontally();
  head.centerAlignContent();
  head.spacing = 4;
  const bar = head.addStack();
  bar.size = new Size(3, 12);
  bar.backgroundColor = color;
  bar.cornerRadius = 1.5;
  text(head, title, size + 1, C.ink, 'semibold');
  text(head, `${done}/${total}`, size - 1, C.muted, 'medium');
  if (!items.length) text(col, title === 'Habits' ? 'No habits yet' : 'Nothing planned', size - 1, C.faint);
  // Open ones first, so what's left is always in view.
  const order = (x) => (x.state === 'open' ? 0 : 1);
  const shown = [...items].sort((a, b) => order(a) - order(b)).slice(0, max);
  for (const it of shown) draw(col, it, size);
  if (items.length > max) text(col, `+${items.length - max} more`, size - 2, C.faint, 'medium');
  col.addSpacer();
}

function scoreColor(s) {
  return s === null ? C.muted : s >= 80 ? C.habit : s >= 50 ? C.part : C.ink;
}

// ---------- Lock Screen ----------
// iOS tints Lock Screen widgets itself, so these draw in plain white and let the system colour them.
function ringImage(value, size, width) {
  const dc = new DrawContext();
  dc.size = new Size(size, size);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const r = (size - width) / 2;
  const c = size / 2;
  const arc = (from, to) => {
    const p = new Path();
    const steps = Math.max(2, Math.ceil((to - from) * 90));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + 2 * Math.PI * (from + ((to - from) * i) / steps);
      pts.push(new Point(c + r * Math.cos(a), c + r * Math.sin(a)));
    }
    p.addLines(pts);
    return p;
  };
  dc.setLineWidth(width);
  dc.setStrokeColor(new Color('#ffffff', 0.25));
  dc.addPath(arc(0, 1));
  dc.strokePath();
  const v = Math.max(0, Math.min(1, value ?? 0));
  if (v > 0) {
    dc.setStrokeColor(Color.white());
    dc.addPath(arc(0, v));
    dc.strokePath();
  }
  return dc.getImage();
}

function buildLock(family, res) {
  const w = new ListWidget();
  w.url = APP;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60e3);
  const white = Color.white();
  if (res.error) {
    if (family === 'accessoryInline') text(w, res.error === 'key' ? 'Sky · key not valid' : 'Sky · open Scriptable', 12, white, 'medium');
    else {
      if (family === 'accessoryCircular') w.addAccessoryWidgetBackground = true;
      text(w, 'Sky', 13, white, 'bold');
      text(w, res.error === 'key' ? 'Key not valid' : 'Run in Scriptable', 10, white, 'regular', 2);
    }
    return w;
  }
  const d = res.data;
  const c = d.counts;
  const habitsLeft = c.habitsTotal - c.habitsDone;
  const plansLeft = c.plansTotal - c.plansDone;
  const left = habitsLeft + plansLeft;
  const pct = d.score === null ? '–' : `${d.score}%`;
  const next = d.plans.filter((p) => p.day === 'today' && p.state === 'open').sort((a, b) => (a.start ?? '99') < (b.start ?? '99') ? -1 : 1)[0];

  if (family === 'accessoryInline') {
    // One line above the clock: "☀︎ Sky 62% · 3 to go"
    text(w, `Sky ${pct} · ${left > 0 ? `${left} to go` : 'all done'}`, 12, white, 'medium');
    return w;
  }

  if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    const mode = (args.widgetParameter ?? '').trim().toLowerCase();
    const [value, label, sub] =
      mode.startsWith('habit')
        ? [c.habitsTotal ? c.habitsDone / c.habitsTotal : 0, `${c.habitsDone}/${c.habitsTotal}`, 'habits']
        : mode.startsWith('plan')
          ? [c.plansTotal ? c.plansDone / c.plansTotal : 0, `${c.plansDone}/${c.plansTotal}`, 'plans']
          : [d.score === null ? 0 : d.score / 100, pct, 'today'];
    w.setPadding(0, 0, 0, 0);
    const z = w.addStack();
    z.size = new Size(58, 58);
    z.backgroundImage = ringImage(value, 58, 5);
    z.layoutVertically();
    z.centerAlignContent();
    const top = z.addStack();
    top.layoutHorizontally();
    top.addSpacer();
    text(top, label, label.length > 4 ? 12 : 14, white, 'bold').centerAlignText();
    top.addSpacer();
    const bot = z.addStack();
    bot.layoutHorizontally();
    bot.addSpacer();
    text(bot, sub, 8, new Color('#ffffff', 0.75), 'medium').centerAlignText();
    bot.addSpacer();
    return w;
  }

  // Rectangle: score, what's left, next plan.
  w.setPadding(2, 4, 2, 4);
  const head = w.addStack();
  head.layoutHorizontally();
  head.centerAlignContent();
  head.spacing = 4;
  const ring = head.addImage(ringImage(d.score === null ? 0 : d.score / 100, 16, 3));
  ring.imageSize = new Size(16, 16);
  text(head, `Sky ${pct}`, 14, white, 'bold');
  w.addSpacer(2);
  text(w, left > 0 ? `${habitsLeft} habit${habitsLeft === 1 ? '' : 's'} · ${plansLeft} plan${plansLeft === 1 ? '' : 's'} left` : 'All done today 🎉', 11.5, white, 'medium');
  if (next) text(w, `${next.start ? fmtTime(next.start) + ' · ' : 'Next · '}${next.title}`, 11.5, new Color('#ffffff', 0.8), 'regular');
  else {
    const h = d.habits.find((x) => x.state === 'open');
    if (h) text(w, `Next · ${h.name}`, 11.5, new Color('#ffffff', 0.8), 'regular');
  }
  return w;
}

function build(family, res) {
  if (String(family).startsWith('accessory')) return buildLock(family, res);
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.url = APP;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60e3);

  if (res.error) {
    w.addSpacer();
    text(w, 'Sky', 17, C.ink, 'bold');
    text(w, res.error === 'key' ? 'Key not valid. Open Scriptable, run Sky and paste your key again.' : res.error === 'nokey' ? 'Open Scriptable and run Sky once to add your key.' : "Can't reach Sky right now.", 13, C.muted, 'regular', 4);
    w.addSpacer();
    return w;
  }

  const d = res.data;
  const habits = d.habits.filter((h) => !h.week || h.state !== 'open' || h.week.done < h.week.target);
  const today = d.plans.filter((p) => p.day === 'today');
  const nextDay = d.plans.filter((p) => p.day === 'next');
  const c = d.counts;
  const left = c.habitsTotal - c.habitsDone + (c.plansTotal - c.plansDone);

  if (family === 'small') {
    const top = w.addStack();
    top.layoutHorizontally();
    text(top, 'Today', 13, C.muted, 'semibold');
    top.addSpacer();
    text(w, d.score === null ? '–' : `${d.score}%`, 34, scoreColor(d.score), 'bold');
    text(w, left > 0 ? `${left} to go` : 'All done 🎉', 13, C.muted, 'medium');
    w.addSpacer();
    const nextPlan = today.find((p) => p.state === 'open' && p.start) ?? today.find((p) => p.state === 'open');
    const nextHabit = habits.find((h) => h.state === 'open');
    if (nextPlan) planRow(w, nextPlan, 12);
    if (nextHabit) habitRow(w, nextHabit, 12);
    return w;
  }

  // Medium / large: header, then Habits | Plans side by side, like Today in Sky.
  const head = w.addStack();
  head.layoutHorizontally();
  head.bottomAlignContent();
  text(head, 'Today', family === 'medium' ? 15 : 17, C.ink, 'bold');
  head.addSpacer(6);
  text(head, d.score === null ? '' : `${d.score}%`, family === 'medium' ? 15 : 17, scoreColor(d.score), 'bold');
  head.addSpacer();
  if (res.stale) text(head, 'offline', 11, C.faint, 'medium');
  else text(head, left > 0 ? `${left} to go` : 'All done', 12, C.muted, 'medium');
  w.addSpacer(family === 'medium' ? 8 : 12);

  const body = w.addStack();
  body.layoutHorizontally();
  body.spacing = 12;
  const size = family === 'medium' ? 12 : 14;
  const max = family === 'medium' ? 4 : family === 'large' ? 9 : 16;
  column(body, 'Habits', C.habit, c.habitsDone, c.habitsTotal, habits, max, habitRow, size, APP + '?go=today');
  column(body, 'Plans', C.plan, c.plansDone, c.plansTotal, today, max, planRow, size, APP + '?go=plan');

  // After midnight: the new day's plans, so what you just added shows.
  if (family !== 'medium' && nextDay.length) {
    w.addSpacer(8);
    text(w, `Next · ${nextDay.length} plan${nextDay.length > 1 ? 's' : ''}`, 12, C.plan, 'semibold');
  }
  return w;
}

// ---------- run ----------
const key = await getKey();
const res = key ? await load(key) : { error: 'nokey' };
const family = config.widgetFamily ?? 'medium';
const widget = build(family, res);

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  const a = new Alert();
  a.title = 'Sky widget';
  a.message = res.error === 'key' ? "That key didn't work." : res.error ? 'Add your key to continue.' : 'Ready. Home Screen: hold an empty spot → Edit → Add Widget → Scriptable. Lock Screen: hold the Lock Screen → Customize → Lock Screen → tap the widget area → Scriptable.';
  a.addAction('Preview medium');
  a.addAction('Preview large');
  a.addAction('Preview Lock Screen');
  a.addAction('Change key');
  a.addCancelAction('Done');
  const pick = await a.present();
  if (pick === 0) await build('medium', res).presentMedium();
  if (pick === 1) await build('large', res).presentLarge();
  if (pick === 2) await build('accessoryRectangular', res).presentAccessoryRectangular();
  if (pick === 3) await askKey();
}
Script.complete();
