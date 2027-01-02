const { chromium, devices } = require('playwright');
const OUT = process.argv[2];
const seed = () => {
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return key(d); };
  const habits = [
    { id: 'w', name: 'Workout 60 min', createdDay: day(-20), parts: [{ id: 'a', name: 'Gym', weight: 70 }, { id: 'b', name: 'Stretch', weight: 30 }] },
    { id: 'd', name: 'Drink 3L water', createdDay: day(-20) },
    { id: 'r', name: 'Read 10 pages', createdDay: day(-20) },
    { id: 'g', name: 'Play Music/Guitar', createdDay: day(-20), perWeek: 3 },
  ];
  const logs = {}; for (let o = -20; o < -1; o++) logs[day(o)] = { r: { status: 'done', at: 1 } };
  const expenses = [{ id: 's1', day: day(0), amount: 340, payee: 'ZOMATO', mode: 'UPI', source: 'sms', at: Date.now() - 3600e3 }];
  localStorage.setItem('keep-habit-tracker', JSON.stringify({ state: { habits, logs, plans: [], amounts: {}, smokes: [], expenses, startDay: day(-20), onboarded: true, swipeHintSeen: true, levelSeen: 99, badgesSeen: ['first','week','honest','perfect-week','comeback','century'], questsSeen: [], profile: { name: 'Sambit', wake: '08:00', sleep: '00:30' }, reminders: { enabled: false, paused: [] } }, version: 1 }));
};
const results = [];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' });
  const p = await ctx.newPage(); p.setDefaultTimeout(3500);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:4174/'); await p.evaluate(seed); await p.evaluate(() => localStorage.setItem('sky-mode', 'habits')); await p.reload(); await p.waitForTimeout(1500);
  let taps = 0;
  const tap = async (loc) => { await loc.click(); taps++; await p.waitForTimeout(450); };
  const type = async (loc, t) => { await loc.fill(t); await p.waitForTimeout(150); };
  const healthy = async () => p.evaluate(() => {
    const sc = document.getElementById('app-scroll');
    return { dialogs: document.querySelectorAll('[role=dialog]').length, locked: sc ? sc.style.overflow === 'hidden' : document.body.style.position === 'fixed' };
  });
  const nav = (name) => p.getByRole('navigation', { name: 'Main' }).getByText(name, { exact: true });
  const mode = (name) => p.getByRole('tab', { name: new RegExp(name) }).first();
  async function journey(name, fn, m = 'habits') {
    if (process.argv[3] && !new RegExp(process.argv[3]).test(name)) return;
    await p.goto('http://localhost:4174/'); await p.evaluate(seed); await p.evaluate((m) => localStorage.setItem('sky-mode', m), m); await p.reload(); await p.waitForTimeout(1200);
    taps = 0; let ok = true, note = '';
    try { note = (await fn()) ?? ''; } catch (e) { ok = false; note = e.message.split('\n')[0]; }
    await p.waitForTimeout(300);
    const h = await healthy();
    if (h.dialogs || h.locked) { ok = false; note += ` | left ${h.dialogs} sheet(s) open, page locked=${h.locked}`; }
    await p.screenshot({ path: `${OUT}/${results.length + 1}.png` });
    results.push({ name, ok, taps, note });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${taps} taps | ${name}${note ? ' — ' + note : ''}`);
    // reset to Today between journeys
    for (let i = 0; i < 4 && (await p.getByRole('dialog').count()); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
    if (!name.startsWith('Money')) { await p.getByRole('button', { name: /Habits/ }).first().click().catch(() => {}); await p.waitForTimeout(300); await p.getByRole('navigation', { name: 'Main' }).getByText('Today', { exact: true }).click().catch(() => {}); await p.waitForTimeout(400); }
  }
  const yesterdayName = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString('en-US', { weekday: 'long' }); });
  const yLong = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' }); });


  const D = () => p.getByRole('dialog').last();
  const keys = async (str) => { for (const k of str) await tap(p.getByRole('dialog').getByRole('button', { name: k, exact: true })); };
  // ---------- HABITS ----------
  await journey('H1 Tick a simple habit', async () => { await tap(p.getByText('Read 10 pages', { exact: true }).first()); });
  await journey('H2 Undo a tick from the toast', async () => { await tap(p.getByText('Read 10 pages', { exact: true }).first()); await tap(p.getByRole('status').getByRole('button', { name: /Undo/ }).or(p.getByRole('button', { name: 'Undo', exact: true })).first()); });
  await journey('H3 Untick by tapping again', async () => { await tap(p.getByText('Read 10 pages', { exact: true }).first()); await p.waitForTimeout(5000); await tap(p.getByText('Read 10 pages', { exact: true }).first()); });
  await journey('H4 Combo habit: one part', async () => {
    await tap(p.getByText('Workout 60 min', { exact: true }).first());
    await tap(p.getByRole('dialog').getByRole('button', { name: /Gym/ }));
    await tap(p.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }));
  });
  await journey('H5 Combo habit: all parts finishes it', async () => {
    await tap(p.getByText('Workout 60 min', { exact: true }).first());
    await tap(p.getByRole('dialog').getByRole('button', { name: /Gym/ }));
    await tap(p.getByRole('dialog').getByRole('button', { name: /Stretch/ }));
    if (await p.getByRole('dialog').filter({ hasText: 'What did you do' }).count()) await tap(p.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }));
  });
  await journey('H6 Water +200 ×2', async () => { await tap(p.getByRole('button', { name: 'Add 200 ml' })); await tap(p.getByRole('button', { name: 'Add 200 ml' })); });
  await journey('H7 Water: custom amount sheet', async () => {
    await tap(p.getByText('Drink 3L water', { exact: true }).first());
    const d = p.getByRole('dialog'); if (!(await d.count())) throw new Error('no water sheet');
    await tap(d.getByRole('button', { name: /500/ }).first());
    if (await p.getByRole('dialog').count()) await tap(p.getByRole('dialog').getByRole('button', { name: /Done|Close/ }).first());
  });
  await journey('H8 Miss with a reason', async () => {
    await tap(p.getByRole('button', { name: "Didn't do Play Music/Guitar" }));
    await tap(D().getByRole('button').filter({ hasText: /tired|busy|No time|Forgot/i }).first());
    const save = D().getByRole('button', { name: /Save|Done/ }); if (await p.getByRole('dialog').count() && await save.count()) await tap(save.first());
  });
  await journey('H9 Mood + note after a tick', async () => {
    await tap(p.getByText('Read 10 pages', { exact: true }).first());
    await tap(p.getByRole('button', { name: 'Felt great' })); await tap(p.getByRole('button', { name: 'Add note' }));
    await type(p.getByRole('dialog').getByRole('textbox'), 'Felt strong'); await tap(p.getByRole('dialog').getByRole('button', { name: 'Save' }));
  });
  await journey('H10 Backfill yesterday (Today strip)', async () => {
    await tap(p.getByRole('tab', { name: new RegExp(yesterdayName) }));
    await tap(p.getByText('Drink 3L water', { exact: true }).first());
    if (await p.getByRole('dialog').count()) { await tap(D().getByRole('button', { name: /\+500/ }).first()); await tap(D().getByRole('button', { name: 'Close' })); }
    await tap(p.getByText(/Back to today/));
  });
  await journey('H11 Backfill combo yesterday (Insights → habit page)', async () => {
    await tap(nav('Insights'));
    await tap(p.getByRole('button', { name: /Workout 60 min/ }).first());
    const pg = p.getByRole('dialog').filter({ hasText: 'best streak' });
    await tap(pg.getByRole('button', { name: new RegExp(`^${yLong}: .*Tap to change`) }));
    const top = p.getByRole('dialog').filter({ hasText: 'What did you do' });
    if (!(await top.isVisible())) throw new Error('parts popup missing');
    await tap(top.getByRole('button', { name: /Stretch/ })); await tap(top.getByRole('button', { name: 'Done', exact: true }));
    await tap(pg.getByRole('button', { name: 'Done', exact: true }));
  });
  await journey('H12 Backfill from the habit page via the row emoji', async () => {
    await tap(p.getByRole('button', { name: 'Open Read 10 pages: calendar and history' }).first());
    const pg = p.getByRole('dialog').filter({ hasText: 'best streak' });
    await tap(pg.getByRole('button', { name: new RegExp(`^${yLong}: .*Tap to change`) }));
    await tap(pg.getByRole('button', { name: 'Done', exact: true }));
  });
  await journey('H13 Change a habit icon', async () => {
    await tap(p.getByRole('button', { name: 'Open Read 10 pages: calendar and history' }).first());
    const pg = p.getByRole('dialog').filter({ hasText: 'best streak' });
    await tap(pg.getByRole('button', { name: /icon/i }).first()); await tap(pg.getByRole('button', { name: '🎯' }).first());
    await tap(pg.getByRole('button', { name: 'Done', exact: true }));
  });
  await journey('H14 Add a habit 3× a week', async () => {
    await tap(p.getByRole('button', { name: 'Add a habit' }));
    await type(p.getByRole('dialog').getByRole('textbox').first(), 'Swim');
    await tap(p.getByRole('dialog').getByRole('radio', { name: '3 times a week' }));
    await tap(p.getByRole('dialog').getByRole('button', { name: 'Add habit', exact: true }));
    await p.getByText('Swim', { exact: true }).first().waitFor();
  });
  await journey('H15 Edit a habit name', async () => {
    await tap(p.getByRole('button', { name: 'Open Read 10 pages: calendar and history' }).first());
    await tap(p.getByRole('dialog').getByRole('button', { name: /Edit habit/ }));
    const d = p.getByRole('dialog').filter({ hasText: 'How often' });
    await type(d.getByRole('textbox').first(), 'Read 20 pages'); await tap(d.getByRole('button', { name: 'Save', exact: true }));
    await p.getByText('Read 20 pages', { exact: true }).first().waitFor();
  });
  await journey('H16 Remove a habit', async () => {
    await tap(p.getByRole('button', { name: 'Open Read 10 pages: calendar and history' }).first());
    await tap(p.getByRole('dialog').getByRole('button', { name: /Edit habit/ }));
    const d = p.getByRole('dialog').filter({ hasText: 'How often' });
    await tap(d.getByRole('button', { name: 'Remove habit' })); await tap(d.getByRole('button', { name: /Tap again/ }));
  });
  // ---------- PLANS ----------
  await journey('P1 Add a plan with a time', async () => {
    await tap(p.getByRole('button', { name: 'Add a plan for today' }));
    await type(p.getByPlaceholder('e.g. Call the bank'), 'Call bank at 5pm');
    await tap(p.getByRole('dialog').getByRole('button', { name: /^Add/ }).last());
    await p.getByText('Call bank', { exact: false }).first().waitFor();
  });
  await journey('P2 Tick a plan', async () => {
    await tap(p.getByRole('button', { name: 'Add a plan for today' }));
    await type(p.getByPlaceholder('e.g. Call the bank'), 'Buy milk'); await tap(p.getByRole('dialog').getByRole('button', { name: /^Add/ }).last());
    await tap(p.getByRole('listitem').filter({ hasText: 'Buy milk' }).getByRole('button').first());
  });
  await journey('P3 Plan for tomorrow from Plan tab', async () => {
    await tap(nav('Plan'));
    const q = p.getByPlaceholder(/Type a plan/); await tap(q); await type(q, 'Dentist tomorrow 10am'); await q.press('Enter'); taps++; await p.waitForTimeout(500);
    await tap(p.getByText('Tmrw', { exact: true }).first()); await p.getByText('Dentist', { exact: true }).first().waitFor();
  });
  await journey('P4 Miss a plan → move to tomorrow', async () => {
    await tap(p.getByRole('button', { name: 'Add a plan for today' }));
    await type(p.getByPlaceholder('e.g. Call the bank'), 'Gym bag'); await tap(p.getByRole('dialog').getByRole('button', { name: /^Add/ }).last());
    await tap(p.getByRole('button', { name: /Didn't do Gym bag/ }));
    await tap(D().getByRole('button', { name: /Move|Tomorrow/ }).first());
  });
  // ---------- MONEY ----------
  await journey('M1 Add ₹250 food', async () => {
    await tap(p.getByRole('button', { name: 'Add expense' })); await keys('250');
    await tap(p.getByRole('dialog').getByRole('button', { name: /Eating|Food/ }).first());
  }, 'money');
  await journey('M2 Add with a note + date yesterday', async () => {
    await tap(p.getByRole('button', { name: 'Add expense' })); await keys('99');
    await tap(p.getByRole('dialog').getByRole('button', { name: /More/ }).first()); await type(p.getByRole('dialog').getByLabel('Note'), 'Chai');
    await tap(p.getByRole('dialog').getByRole('button', { name: /Yesterday/ }).first());
    await tap(p.getByRole('dialog').getByRole('button', { name: /Eating|Food/ }).first());
  }, 'money');
  await journey('M3 Sort a bank SMS (Choose ▾)', async () => {
    await tap(p.getByRole('button', { name: /Choose/ }).first());
    await tap(D().getByRole('button', { name: /Eating/ }).first());
  }, 'money');
  await journey('M4 Log income ₹5000 salary', async () => {
    await tap(p.getByRole('button', { name: 'Add expense' }));
    await tap(p.getByRole('tab', { name: 'Income' })); await keys('5000');
    await tap(p.getByRole('dialog').getByRole('button', { name: /Salary/ }));
    await p.getByText(/Income/).first().waitFor();
  }, 'money');
  await journey('M5 Edit an expense amount', async () => {
    await tap(p.getByRole('button', { name: 'Add expense' })); await keys('250'); await tap(p.getByRole('dialog').getByRole('button', { name: /Eating|Food/ }).first());
    await p.waitForTimeout(4500);
    await tap(p.getByText('₹250').last());
    const d = p.getByRole('dialog'); await tap(d.getByRole('button', { name: /^Amount/ })); await tap(d.getByRole('button', { name: 'Delete', exact: true })); await keys('3');
    await tap(d.getByRole('button', { name: /^Save/ }));
  }, 'money');
  await journey('M6 Delete an expense', async () => {
    await tap(p.getByRole('button', { name: 'Add expense' })); await keys('77'); await tap(p.getByRole('dialog').getByRole('button', { name: /Eating|Food/ }).first());
    await p.waitForTimeout(4500);
    await tap(p.getByText('₹77').last());
    await tap(p.getByRole('dialog').getByRole('button', { name: 'Delete expense' })); await tap(p.getByRole('dialog').getByRole('button', { name: 'Tap again to delete' }));
  }, 'money');
  await journey('M7 Calendar view → tap a day', async () => {
    await tap(p.getByRole('button', { name: 'Add expense' })); await keys('340'); await tap(p.getByRole('dialog').getByRole('button', { name: /Eating/ }).first()); await tap(p.getByRole('tab', { name: 'calendar' })); await tap(p.getByRole('button', { name: /January 2:/ }).first());
  }, 'money');
  await journey('M8 Search spends', async () => {
    await tap(p.getByRole('button', { name: 'Search spends' })); await type(p.getByRole('searchbox', { name: 'Search spends' }).or(p.getByPlaceholder(/Search note/)).first(), 'zom');
    await p.getByText(/ZOMATO/i).first().waitFor();
  }, 'money');
  await journey('M9 Stats', async () => { await tap(nav('Stats')); }, 'money');
  await journey('M10 Set a monthly budget', async () => {
    await tap(nav('Budget'));
    await tap(p.getByRole('button', { name: 'Set' }).first()); const f = p.getByLabel('Monthly budget in rupees'); await type(f, '20000'); await f.press('Enter');
  }, 'money');
  await journey('M11 Switch to Habits, page scrolls', async () => {
    await tap(mode('Habits'));
    const moved = await p.evaluate(async () => { const sc = document.getElementById('app-scroll'); sc.scrollTo({ top: 400 }); await new Promise((r) => setTimeout(r, 200)); return sc.scrollTop; });
    if (moved < 50) throw new Error('page did not scroll');
  }, 'money');
  console.log('errors', errs);
  await b.close();
})();
