-- 도서관 책 난이도 (별 1~5, 관리자가 설정 / 수정 권한은 기존 admin update 정책을 따름)
alter table public.library_books
  add column if not exists difficulty smallint check (difficulty between 1 and 5);
comment on column public.library_books.difficulty is '난이도 별점 1(아주 쉬움)~5(아주 어려움)';
