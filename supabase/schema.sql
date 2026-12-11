-- =====================================================================
-- 영어 공부 웹 - Supabase 스키마
-- Supabase 대시보드 → SQL Editor → New query 에 전체를 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록 작성되어 있습니다.
-- =====================================================================

-- 한국 시간 기준 "오늘" 날짜
create or replace function public.kst_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- ---------------------------------------------------------------------
-- 1. 사용자 프로필
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  daily_goal int not null default 10 check (daily_goal between 1 and 200),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists "profiles: 본인 조회" on public.profiles;
create policy "profiles: 본인 조회" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists "profiles: 본인 수정" on public.profiles;
create policy "profiles: 본인 수정" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "profiles: 본인 생성" on public.profiles;
create policy "profiles: 본인 생성" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));

-- 새 사용자가 만들어지면 프로필을 자동 생성
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 이미 만들어진 사용자에게도 프로필 생성
insert into public.profiles (id, display_name)
select u.id, coalesce(nullif(u.raw_user_meta_data ->> 'display_name', ''), split_part(u.email, '@', 1))
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. 5000번 소리내어 말했다 (공용 콘텐츠 + 개인별 진도)
-- ---------------------------------------------------------------------
create table if not exists public.speaking_days (
  day int primary key check (day between 1 and 999),
  title text not null default '',
  is_review boolean not null default false
);

create table if not exists public.speaking_sentences (
  id bigint generated always as identity primary key,
  day int not null references public.speaking_days (day) on delete cascade,
  num int not null,
  english text not null,
  korean text not null default '',
  note text not null default '',
  unique (day, num)
);
create index if not exists speaking_sentences_day_idx on public.speaking_sentences (day, num);

alter table public.speaking_days enable row level security;
alter table public.speaking_sentences enable row level security;

drop policy if exists "days: 로그인 사용자 조회" on public.speaking_days;
create policy "days: 로그인 사용자 조회" on public.speaking_days
  for select to authenticated using (true);
drop policy if exists "sentences: 로그인 사용자 조회" on public.speaking_sentences;
create policy "sentences: 로그인 사용자 조회" on public.speaking_sentences
  for select to authenticated using (true);
-- 문장 오타(OCR) 수정은 로그인한 가족 누구나 가능
drop policy if exists "sentences: 로그인 사용자 수정" on public.speaking_sentences;
create policy "sentences: 로그인 사용자 수정" on public.speaking_sentences
  for update to authenticated using (true) with check (true);

-- 문장별 개인 반복 횟수
create table if not exists public.speaking_progress (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  sentence_id bigint not null references public.speaking_sentences (id) on delete cascade,
  reps int not null default 0 check (reps >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, sentence_id)
);

-- 날짜별 개인 말하기 횟수 (연속 학습일 계산용)
create table if not exists public.speaking_daily (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  reps int not null default 0 check (reps >= 0),
  primary key (user_id, day)
);

alter table public.speaking_progress enable row level security;
alter table public.speaking_daily enable row level security;

drop policy if exists "progress: 본인 것만" on public.speaking_progress;
create policy "progress: 본인 것만" on public.speaking_progress
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "daily: 본인 것만" on public.speaking_daily;
create policy "daily: 본인 것만" on public.speaking_daily
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 반복 횟수를 더하거나 빼는 함수 (RLS 가 그대로 적용되는 security invoker)
create or replace function public.add_speaking_reps(p_sentence_id bigint, p_delta int)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_old int;
  v_new int;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if p_delta not between -50 and 50 then
    raise exception 'invalid delta';
  end if;

  select reps into v_old from public.speaking_progress
   where user_id = v_uid and sentence_id = p_sentence_id;
  v_old := coalesce(v_old, 0);
  v_new := greatest(v_old + p_delta, 0);

  insert into public.speaking_progress (user_id, sentence_id, reps, updated_at)
  values (v_uid, p_sentence_id, v_new, now())
  on conflict (user_id, sentence_id) do update set reps = excluded.reps, updated_at = now();

  insert into public.speaking_daily (user_id, day, reps)
  values (v_uid, public.kst_today(), greatest(v_new - v_old, 0))
  on conflict (user_id, day) do update
    set reps = greatest(public.speaking_daily.reps + (v_new - v_old), 0);

  return v_new;
end $$;

-- 일차별 요약 (전체 문장 수 / 5번 이상 말한 문장 수 / 총 반복 횟수)
create or replace function public.speaking_summary()
returns table (day int, title text, is_review boolean, total int, done int, reps int)
language sql stable security invoker set search_path = '' as $$
  select d.day, d.title, d.is_review,
         count(s.id)::int,
         (count(p.sentence_id) filter (where p.reps >= 5))::int,
         coalesce(sum(p.reps), 0)::int
    from public.speaking_days d
    left join public.speaking_sentences s on s.day = d.day
    left join public.speaking_progress p
      on p.sentence_id = s.id and p.user_id = (select auth.uid())
   group by d.day, d.title, d.is_review
   order by d.day
$$;

-- ---------------------------------------------------------------------
-- 3. 영어책 읽기
-- ---------------------------------------------------------------------
create table if not exists public.books (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  author text not null default '',
  total_pages int check (total_pages is null or total_pages > 0),
  current_page int not null default 0 check (current_page >= 0),
  status text not null default 'reading' check (status in ('want', 'reading', 'done')),
  started_on date default public.kst_today(),
  finished_on date,
  created_at timestamptz not null default now()
);
create index if not exists books_user_idx on public.books (user_id, created_at desc);

create table if not exists public.reading_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  book_id bigint not null references public.books (id) on delete cascade,
  log_date date not null default public.kst_today(),
  end_page int check (end_page is null or end_page >= 0),
  pages_read int not null default 0 check (pages_read >= 0),
  minutes int not null default 0 check (minutes >= 0),
  memo text not null default '',
  words text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists reading_logs_user_idx on public.reading_logs (user_id, log_date desc);
create index if not exists reading_logs_book_idx on public.reading_logs (book_id, log_date desc);

alter table public.books enable row level security;
alter table public.reading_logs enable row level security;

drop policy if exists "books: 본인 것만" on public.books;
create policy "books: 본인 것만" on public.books
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "reading_logs: 본인 것만" on public.reading_logs;
create policy "reading_logs: 본인 것만" on public.reading_logs
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 4. 영어 일기
-- ---------------------------------------------------------------------
create table if not exists public.diary_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  entry_date date not null default public.kst_today(),
  title text not null default '',
  content text not null default '',
  mood text not null default '',
  note_ko text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists diary_user_idx on public.diary_entries (user_id, entry_date desc);

alter table public.diary_entries enable row level security;
drop policy if exists "diary: 본인 것만" on public.diary_entries;
create policy "diary: 본인 것만" on public.diary_entries
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
