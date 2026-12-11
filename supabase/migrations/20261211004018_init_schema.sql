-- ===== Profiles (max 3 users) =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '학습자',
  avatar text not null default '🙂',
  speak_start_date date not null default (now() at time zone 'Asia/Seoul')::date,
  speak_repeat_target int not null default 5 check (speak_repeat_target between 1 and 50),
  daily_reading_minutes int not null default 20 check (daily_reading_minutes between 0 and 600),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.profiles) >= 3 then
    raise exception '가입 가능한 사용자 수(3명)를 초과했습니다.';
  end if;
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'display_name',''), split_part(new.email,'@',1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== 1. 5000번 소리내어 말하기 =====
create table public.speak_days (
  day int primary key,
  title text not null,
  explanation text,
  vocab text
);

create table public.speak_sentences (
  id serial primary key,
  day int not null references public.speak_days(day) on delete cascade,
  no int not null,
  en text not null,
  ko text,
  note text,
  unique (day, no)
);
create index on public.speak_sentences(day);

create table public.speak_progress (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  sentence_id int not null references public.speak_sentences(id) on delete cascade,
  read_count int not null default 0,
  starred boolean not null default false,
  last_read_at timestamptz,
  primary key (user_id, sentence_id)
);
create index on public.speak_progress(sentence_id);

create table public.speak_daily (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  log_date date not null,
  reads int not null default 0,
  primary key (user_id, log_date)
);

create or replace function public.speak_increment(p_sentence int, p_delta int default 1)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.speak_progress (user_id, sentence_id, read_count, last_read_at)
  values (auth.uid(), p_sentence, greatest(p_delta,0), now())
  on conflict (user_id, sentence_id)
  do update set read_count = greatest(public.speak_progress.read_count + p_delta, 0),
                last_read_at = now()
  returning read_count into v_count;

  if p_delta > 0 then
    insert into public.speak_daily (user_id, log_date, reads)
    values (auth.uid(), v_today, p_delta)
    on conflict (user_id, log_date) do update set reads = public.speak_daily.reads + p_delta;
  end if;
  return v_count;
end;
$$;

-- ===== 2. 영어책 읽기 =====
create table public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  title text not null,
  author text,
  level text,
  total_pages int check (total_pages is null or total_pages > 0),
  current_page int not null default 0,
  status text not null default 'reading' check (status in ('wish','reading','done')),
  started_on date,
  finished_on date,
  rating int check (rating is null or rating between 1 and 5),
  review text,
  created_at timestamptz not null default now()
);
create index on public.books(user_id);

create table public.reading_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  log_date date not null default (now() at time zone 'Asia/Seoul')::date,
  page_from int,
  page_to int,
  minutes int not null default 0 check (minutes >= 0),
  memo text,
  created_at timestamptz not null default now()
);
create index on public.reading_logs(user_id, log_date);
create index on public.reading_logs(book_id);

create table public.vocab (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  word text not null,
  meaning text,
  example text,
  source text not null default 'book' check (source in ('book','speak','diary','etc')),
  book_id uuid references public.books(id) on delete set null,
  mastered boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.vocab(user_id);
create index on public.vocab(book_id);

-- ===== 3. 영어 일기 =====
create table public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  entry_date date not null default (now() at time zone 'Asia/Seoul')::date,
  title text,
  content text not null default '',
  mood text,
  word_count int not null default 0,
  feedback jsonb,
  feedback_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entry_date)
);

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.speak_days enable row level security;
alter table public.speak_sentences enable row level security;
alter table public.speak_progress enable row level security;
alter table public.speak_daily enable row level security;
alter table public.books enable row level security;
alter table public.reading_logs enable row level security;
alter table public.vocab enable row level security;
alter table public.diary_entries enable row level security;

create policy "profiles readable by members" on public.profiles for select to authenticated using (true);
create policy "update own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "members read days" on public.speak_days for select to authenticated using (true);
create policy "members read sentences" on public.speak_sentences for select to authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['speak_progress','speak_daily','books','reading_logs','vocab','diary_entries'] loop
    execute format('create policy "own select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "own insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- ===== 가족 요약 (숫자만 공개) =====
create or replace function public.family_summary()
returns table (
  user_id uuid, display_name text, avatar text,
  total_reads bigint, today_reads int, sentences_done bigint,
  diary_count bigint, books_done bigint, reading_minutes_7d bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.avatar,
    coalesce((select sum(d.reads) from public.speak_daily d where d.user_id = p.id),0),
    coalesce((select d.reads from public.speak_daily d where d.user_id = p.id and d.log_date = (now() at time zone 'Asia/Seoul')::date),0),
    (select count(*) from public.speak_progress sp where sp.user_id = p.id and sp.read_count >= p.speak_repeat_target),
    (select count(*) from public.diary_entries e where e.user_id = p.id and length(e.content) > 0),
    (select count(*) from public.books b where b.user_id = p.id and b.status = 'done'),
    coalesce((select sum(r.minutes) from public.reading_logs r where r.user_id = p.id and r.log_date > (now() at time zone 'Asia/Seoul')::date - 7),0)
  from public.profiles p
  where auth.uid() is not null
  order by p.created_at;
$$;

revoke execute on function public.family_summary() from anon, public;
grant execute on function public.family_summary() to authenticated;
revoke execute on function public.speak_increment(int,int) from anon, public;
grant execute on function public.speak_increment(int,int) to authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
