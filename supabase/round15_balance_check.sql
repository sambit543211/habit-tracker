-- Sky · round 15: the balance-check table was added and then removed (incoming money such as rent made it unreliable).
-- Applied as a cleanup. Safe to re-run.
drop table if exists public.bank_balances;
