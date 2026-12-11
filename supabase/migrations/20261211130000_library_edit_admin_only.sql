-- 도서관 책 정보 수정은 관리자만
drop policy if exists "owner or admin update library" on public.library_books;
create policy "admin update library" on public.library_books for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 제목·저자·레벨이 바뀌면 가족 책장(books)에 담긴 같은 책에도 반영
create or replace function public.sync_library_book_to_shelves()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.title, new.author, new.level) is distinct from (old.title, old.author, old.level) then
    update public.books
       set title = new.title, author = new.author, level = new.level
     where library_book_id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.sync_library_book_to_shelves() from public, anon, authenticated;

drop trigger if exists library_books_sync_shelves on public.library_books;
create trigger library_books_sync_shelves after update on public.library_books
  for each row execute function public.sync_library_book_to_shelves();
