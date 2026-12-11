-- EPUB 업로드(도서관 책 추가)는 관리자만 가능
drop policy if exists "members add library" on public.library_books;
create policy "admin add library" on public.library_books for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and (select public.is_admin()));

drop policy if exists "ebooks upload own folder" on storage.objects;
create policy "ebooks upload admin only" on storage.objects for insert to authenticated
  with check (bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_admin()));
