-- Sky · round 15: the bank's daily balance SMS, used to catch payments the SMS automation missed. Safe to re-run.
create table if not exists public.bank_balances (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  account text not null,           -- last digits of the account ("3072")
  day date not null,               -- the day the balance is "as on"
  balance numeric(14,2) not null,
  created_at timestamptz not null default now(),
  primary key (user_id, account, day)
);
alter table public.bank_balances enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bank_balances' and policyname = 'own rows') then
    create policy "own rows" on public.bank_balances for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
end $$;
grant select, insert, update, delete on public.bank_balances to authenticated;
