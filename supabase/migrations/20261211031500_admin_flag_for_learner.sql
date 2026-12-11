-- 학습자이면서 관리자인 계정을 위한 별도 권한 플래그 (학습자 역할은 유지)
alter table public.profiles add column is_admin boolean not null default false;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and (is_admin or role = 'admin'));
$$;
revoke execute on function public.is_admin() from anon, public;
grant execute on function public.is_admin() to authenticated;

-- 관리자 권한 부여 예시 (is_admin 은 앱에서 본인이 바꿀 수 없음)
-- update public.profiles p set is_admin = true from auth.users u where u.id = p.id and lower(u.email) = 'someone@example.com';
