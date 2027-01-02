-- 사설 토론: 관리자가 등록한 사설 + 논제 3개 + 가족 각자의 의견
create table public.editorials (
  id uuid primary key default gen_random_uuid(),
  url text unique,
  title text not null check (btrim(title) <> ''),
  source text,                       -- 신문사
  published_on date,                 -- 사설이 실린 날
  body text not null check (char_length(body) between 1 and 30000),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.editorial_topics (
  id uuid primary key default gen_random_uuid(),
  editorial_id uuid not null references public.editorials(id) on delete cascade,
  no smallint not null check (no between 1 and 3),
  question text not null check (btrim(question) <> ''),
  hint text,                         -- 생각해 볼 점
  unique (editorial_id, no)
);

create table public.editorial_opinions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.editorial_topics(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 10 and 4000),
  questions jsonb,                   -- AI가 던진 '생각을 넓히는 질문' (문자열 배열)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, user_id)
);
create index editorial_opinions_user_idx on public.editorial_opinions (user_id);
create index editorials_created_by_idx on public.editorials (created_by);

alter table public.editorials enable row level security;
alter table public.editorial_topics enable row level security;
alter table public.editorial_opinions enable row level security;

-- 사설·논제: 로그인한 가족은 읽기, 등록·수정·삭제는 관리자만
create policy "members read editorials" on public.editorials for select to authenticated using (true);
create policy "admin add editorials" on public.editorials for insert to authenticated with check ((select public.is_admin()));
create policy "admin update editorials" on public.editorials for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin delete editorials" on public.editorials for delete to authenticated using ((select public.is_admin()));

create policy "members read topics" on public.editorial_topics for select to authenticated using (true);
create policy "admin add topics" on public.editorial_topics for insert to authenticated with check ((select public.is_admin()));
create policy "admin update topics" on public.editorial_topics for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin delete topics" on public.editorial_topics for delete to authenticated using ((select public.is_admin()));

-- 내가 이 논제에 의견을 냈는지 (정책 안에서 같은 표를 다시 읽으면 무한 반복이 되므로 함수로 분리)
create or replace function public.has_my_opinion(p_topic uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.editorial_opinions o
                 where o.topic_id = p_topic and o.user_id = (select auth.uid()));
$$;
revoke execute on function public.has_my_opinion(uuid) from anon, public;
grant execute on function public.has_my_opinion(uuid) to authenticated;

-- 의견: 본인 것은 항상, 다른 가족 것은 같은 논제에 내 의견을 낸 뒤에만 보인다 (학습자 겸 관리자도 동일).
-- 의견을 쓰지 않는 관리 전용 계정(role = 'admin')은 모두 볼 수 있다.
create policy "own or after mine" on public.editorial_opinions for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_my_opinion(topic_id)
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin')
  );
create policy "own insert" on public.editorial_opinions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own update" on public.editorial_opinions for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own delete" on public.editorial_opinions for delete to authenticated using ((select auth.uid()) = user_id);

-- 누가 의견을 냈는지만 알려 준다 (내용은 제외)
create or replace function public.editorial_submissions(p_editorial uuid default null)
returns table (editorial_id uuid, topic_id uuid, user_id uuid)
language sql stable security definer set search_path = '' as $$
  select t.editorial_id, o.topic_id, o.user_id
  from public.editorial_opinions o
  join public.editorial_topics t on t.id = o.topic_id
  where (select auth.uid()) is not null and (p_editorial is null or t.editorial_id = p_editorial);
$$;
revoke execute on function public.editorial_submissions(uuid) from anon, public;
grant execute on function public.editorial_submissions(uuid) to authenticated;

-- 임시 저장: 아직 올리지 않은 글. 본인만 볼 수 있고(관리자도 못 봄), 다른 가족의 의견을 여는 조건에 들어가지 않는다
create table public.editorial_drafts (
  topic_id uuid not null references public.editorial_topics(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  content text not null check (btrim(content) <> '' and char_length(content) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (topic_id, user_id)
);
create index editorial_drafts_user_idx on public.editorial_drafts (user_id);
alter table public.editorial_drafts enable row level security;
create policy "own select" on public.editorial_drafts for select to authenticated using ((select auth.uid()) = user_id);
create policy "own insert" on public.editorial_drafts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own update" on public.editorial_drafts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own delete" on public.editorial_drafts for delete to authenticated using ((select auth.uid()) = user_id);

-- 의견을 올리거나 고치면 같은 논제의 임시 글은 함께 지운다 (AI 질문만 저장할 때는 지우지 않음)
create or replace function public.clear_editorial_draft()
returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.editorial_drafts d where d.topic_id = new.topic_id and d.user_id = new.user_id;
  return new;
end $$;
revoke all on function public.clear_editorial_draft() from public, anon, authenticated;
create trigger editorial_opinions_clear_draft after insert or update of content on public.editorial_opinions
  for each row execute function public.clear_editorial_draft();

-- 누군가 의견을 올렸거나 쓰고 있는지 (논제를 다시 뽑거나 사설을 삭제하기 전에 확인). 누가 무엇을 썼는지는 알려 주지 않는다
create or replace function public.editorial_has_writing(p_editorial uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.editorial_topics t
                 where t.editorial_id = p_editorial
                   and (exists (select 1 from public.editorial_opinions o where o.topic_id = t.id)
                     or exists (select 1 from public.editorial_drafts d where d.topic_id = t.id)));
$$;
revoke execute on function public.editorial_has_writing(uuid) from anon, public;
grant execute on function public.editorial_has_writing(uuid) to authenticated;
