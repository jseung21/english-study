-- 소리내어 말하기: 회차 학습완료 (그 회차 전체 문항 테스트를 100% 통과하면 완료)
create table if not exists public.speak_day_done (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day int not null references public.speak_days(day) on delete cascade,
  test_id uuid references public.speak_tests(id) on delete set null,
  completed_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.speak_day_done enable row level security;
create policy "own select" on public.speak_day_done for select to authenticated using ((select auth.uid()) = user_id);
create policy "own insert" on public.speak_day_done for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own delete" on public.speak_day_done for delete to authenticated using ((select auth.uid()) = user_id);
create policy "admin read all" on public.speak_day_done for select to authenticated using ((select public.is_admin()));

-- 테스트 문항 수 (앱의 buildItems 와 같은 규칙: 영/한 줄 수가 같으면 줄마다 1문항, 아니면 1문항)
create or replace function public.speak_day_item_count(p_day int)
returns int language sql stable set search_path = '' as $$
  select coalesce(sum(case when e.n = k.n then e.n else 1 end), 0)::int
  from public.speak_sentences s
  cross join lateral (select count(*) n from unnest(string_to_array(s.en, E'\n')) x where btrim(x) <> '') e
  cross join lateral (select count(*) n from unnest(string_to_array(coalesce(s.ko, ''), E'\n')) x where btrim(x) <> '') k
  where s.day = p_day and s.ko is not null and e.n > 0 and k.n > 0
$$;

-- 기존 기록 반영: 전체 문항을 모두 통과한 테스트가 있으면 학습완료로
insert into public.speak_day_done (user_id, day, test_id, completed_at)
select distinct on (t.user_id, t.day) t.user_id, t.day, t.id, t.created_at
from public.speak_tests t
where t.passed = t.total and t.total = public.speak_day_item_count(t.day)
order by t.user_id, t.day, t.created_at
on conflict do nothing;
