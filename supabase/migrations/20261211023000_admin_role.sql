-- 역할: member(학습자, 최대 3명) / admin(관리자, 학습자 수에 포함되지 않음)
alter table public.profiles add column role text not null default 'member' check (role in ('member','admin'));

-- 관리자로 가입할 이메일 목록 (가입 시 이 목록에 있으면 admin). 관리자 이메일은 SQL 로 직접 추가:
--   insert into public.admin_emails(email) values ('admin@example.com');
create table public.admin_emails (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.admin_emails enable row level security;
revoke all on public.admin_emails from anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role text := 'member';
begin
  if exists (select 1 from public.admin_emails a where a.email = lower(new.email)) then
    v_role := 'admin';
  elsif (select count(*) from public.profiles where role = 'member') >= 3 then
    raise exception '가입 가능한 사용자 수(3명)를 초과했습니다.';
  end if;
  insert into public.profiles (id, display_name, role, avatar)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'display_name',''), split_part(new.email,'@',1)),
          v_role,
          case when v_role = 'admin' then '🛡️' else '🙂' end);
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;

-- 본인이 role 을 바꾸지 못하도록 수정 가능한 컬럼 제한
revoke update on public.profiles from authenticated, anon;
grant update (display_name, avatar, speak_start_date, speak_repeat_target, daily_reading_minutes) on public.profiles to authenticated;

-- 관리자: 모든 학습자 데이터 읽기 전용
do $$
declare t text;
begin
  foreach t in array array['speak_progress','speak_daily','books','reading_logs','vocab','diary_entries'] loop
    execute format('create policy "admin read all" on public.%I for select to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;

-- 가족 현황은 학습자만 (함수 본문은 init 과 동일 + p.role = 'member' 조건)
