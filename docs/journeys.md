# Sky — user journeys (Habits, Plans, Money)

Every everyday activity, walked end to end in an iPhone 13 simulator (dark mode, seeded data), as a person would do it.
Each journey starts from a fresh app. It passes only if it finishes, leaves no sheet open and leaves the page scrollable
(the "hang" check). Brief is left out on purpose.

Run it: `node scripts/journeys.cjs <screenshot-dir> [name-filter]` against `vite preview --port 4174` (a `VITE_LOCAL_ONLY=1` build).
The result this round: **31 of 31 pass, 0 page errors.**

## Habits

| # | What you want | What you do | Taps | Notes |
|---|---|---|---|---|
| H1 | Tick a habit | Tap its row | 1 | The toast asks "how was it?" with 5 faces (optional) |
| H2 | Undo a mistake | Tap **Undo** on the toast | 2 | |
| H3 | Untick later | Tap the row again | 2 | |
| H4 | Do one part of a combo (Gym of Workout) | Row → tap **Gym** → **Done** | 3 | Each part saves when tapped; Done only closes |
| H5 | Do every part | Row → Gym → Stretch | 3 | Ticking all parts finishes it |
| H6 | Log water | **+200** on the row, once per glass | 1 each | |
| H7 | Log a bottle | Row → **+500** | 2–3 | |
| H8 | Skip with a reason | ✕ → pick a reason | 2 | |
| H9 | Mood + note | Tick → face → **Add note** → type → Save | 4 | |
| H10 | Forgot yesterday | Tap yesterday in the week strip → tick → **Back to today** | 3–5 | **Fastest way to backfill** |
| H11 | Forgot yesterday's combo (from Insights) | Insights → habit → yesterday → parts popup → Done → Done | 6 | **Was broken: fixed** |
| H12 | Forgot a day last week | Tap the habit's icon → the day on its calendar → Done | 3 | Best for older days |
| H13 | Change a habit's icon | Icon → ✎ → pick → Done | 4 | |
| H14 | New habit 3× a week | + → name → **3×** → **Add habit** | 3 | Button is now always on screen |
| H15 | Rename a habit | Icon → Edit habit → type → Save | 3 | |
| H16 | Remove a habit | Icon → Edit → Remove → tap again | 4 | History is kept |

**Which way to log a missed day:** for yesterday, use the **week strip on Today** (it's where you already are).
For older days, **tap the habit's icon** and use its calendar. Insights leads to the same calendar.

## Plans

| # | What you want | What you do | Taps | Notes |
|---|---|---|---|---|
| P1 | Plan with a time | + → "Call bank at 5pm" → Add | 2 | Time comes from the words |
| P2 | Tick a plan | Tap its circle | 1 | Tapping the **name** opens the editor (time, date, repeat) |
| P3 | Plan for tomorrow | Plan tab → type "Dentist tomorrow 10am" → return | 1 + typing | **Was wrong: it saved to today. Fixed** |
| P4 | Couldn't do it → move | ✕ → **Move to tomorrow** | 2 | |

## Money

| # | What you want | What you do | Taps | Notes |
|---|---|---|---|---|
| M1 | Log ₹250 food | + → 2 5 0 → **Eating** | 5 | The category tap saves it |
| M2 | With a note, yesterday | + → amount → More → note → Yesterday → category | 6 | |
| M3 | Sort a bank SMS | **Choose ▾** → category | 2 | |
| M4 | Log salary | + → **Income** → amount → **Salary** | 7 | |
| M5 | Fix an amount | Tap the spend → tap amount → ⌫ → digit → Save | 5 | **Keypad was hidden under details when editing: fixed** |
| M6 | Delete a spend | Tap it → Delete expense → tap again | 3 | |
| M7 | See a day | Calendar → tap the day | 2 | |
| M8 | Find a spend | 🔍 → type | 1 + typing | |
| M9 | Stats | Stats tab | 1 | |
| M10 | Monthly budget | Budget → **Set** → number → return | 2 + typing | |
| M11 | Back to habits | Habits at the top | 1 | Page scrolls (no stuck lock) |

## What was broken, and the fix

1. **Parts popup didn't show from a habit's page.** Both sheets sat on the same layer, so the popup opened *behind* the page
   and only appeared after you closed it. Now the sheet opened last is always on top.
2. **The screen "hung".** With two sheets open, closing them could leave the page's scroll locked, so nothing moved.
   The lock is now counted: the page unlocks only when the last sheet closes.
3. **Habit page opened on the wrong month** (the one you last browsed to). It now opens on the month you came from.
   The week report opens the habit on the week you were looking at.
4. **New/Edit habit: Add habit button was below the fold.** It's now pinned to the bottom of the sheet.
5. **Plan tab ignored "tomorrow"** in the quick box. A day word you type now wins over the day on screen.
6. **Editing a spend hid the keypad.** The details now start folded, as when adding.
7. **Insights showed two grids of the same week.** The 7/14/30-day grid moved behind "More insights".
8. **Bottom bar sat high.** Lowered 10 px (the toast follows it).
9. Small: "1 days" → "1 day"; a new habit's year grid shows only the weeks since it started.
