-- Sky · round 16: up to 3 reminder times per habit (remind_at stays the first). Safe to re-run.
alter table public.habits add column if not exists remind_more text[];  -- extra "HH:MM" times, e.g. {'14:00','19:00'}
