-- 책 화면 자유 펜(손글씨·그림) 기록: 내 책장의 책(books) 한 쪽마다 한 줄
create table if not exists public.reader_ink (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  page int not null check (page >= 1),
  font smallint not null,          -- 그릴 때의 글자 크기
  width smallint not null,         -- 그릴 때의 본문 폭(px)
  strokes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (book_id, page)
);
create index if not exists reader_ink_user_idx on public.reader_ink (user_id);

alter table public.reader_ink enable row level security;
create policy "own select ink" on public.reader_ink for select to authenticated using ((select auth.uid()) = user_id);
create policy "own insert ink" on public.reader_ink for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.books b where b.id = book_id and b.user_id = (select auth.uid())));
create policy "own update ink" on public.reader_ink for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own delete ink" on public.reader_ink for delete to authenticated using ((select auth.uid()) = user_id);
create policy "admin read ink" on public.reader_ink for select to authenticated using ((select public.is_admin()));
