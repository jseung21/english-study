-- 업로드 전자책: Storage(비공개) 에 book.json / cover.jpg 저장
alter table public.library_books
  add column uploaded_by uuid references public.profiles(id) on delete set null,
  add column content_path text,
  add column cover_path text,
  add column chapter_count int,
  alter column content_url drop not null;
alter table public.library_books add constraint library_books_content_chk check (content_url is not null or content_path is not null);

create policy "members add library" on public.library_books for insert to authenticated
  with check (uploaded_by = (select auth.uid()));
create policy "owner or admin update library" on public.library_books for update to authenticated
  using (uploaded_by = (select auth.uid()) or (select public.is_admin()))
  with check (uploaded_by = (select auth.uid()) or (select public.is_admin()));
create policy "owner or admin delete library" on public.library_books for delete to authenticated
  using (uploaded_by = (select auth.uid()) or (select public.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ebooks', 'ebooks', false, 52428800, array['application/json','image/jpeg','image/png'])
on conflict (id) do nothing;

-- 경로 규칙: <업로더 uid>/<book id>/book.json|cover.jpg
create policy "ebooks read for members" on storage.objects for select to authenticated
  using (bucket_id = 'ebooks');
create policy "ebooks upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ebooks delete own or admin" on storage.objects for delete to authenticated
  using (bucket_id = 'ebooks' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
