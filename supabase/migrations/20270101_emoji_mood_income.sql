-- Habit icon, how a tick felt (mood + note), and money that came in.
alter table public.habits add column if not exists emoji text check (emoji is null or char_length(emoji) <= 16);
alter table public.habit_logs add column if not exists mood smallint check (mood is null or mood between 1 and 5);
alter table public.habit_logs add column if not exists note text check (note is null or char_length(note) <= 500);
alter table public.expenses add column if not exists kind text check (kind is null or kind = 'income');
