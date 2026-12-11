-- 회차(일차)별 말하기 테스트 결과
create table public.speak_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  day int not null references public.speak_days(day) on delete cascade,
  total int not null check (total > 0),
  passed int not null check (passed >= 0),
  threshold int not null default 80,
  details jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.speak_tests(user_id, day, created_at desc);
alter table public.speak_tests enable row level security;
create policy "own select" on public.speak_tests for select to authenticated using ((select auth.uid()) = user_id);
create policy "own insert" on public.speak_tests for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own delete" on public.speak_tests for delete to authenticated using ((select auth.uid()) = user_id);
create policy "admin read all" on public.speak_tests for select to authenticated using ((select public.is_admin()));
