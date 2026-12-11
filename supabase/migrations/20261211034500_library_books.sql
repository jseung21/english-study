-- 앱에서 바로 읽을 수 있는 전자책 목록 (본문은 /public/ebooks/<id>/book.json)
create table public.library_books (
  id text primary key,
  title text not null,
  author text,
  level text,
  description text,
  total_pages int not null,
  word_count int,
  cover_url text,
  content_url text not null,
  created_at timestamptz not null default now()
);
alter table public.library_books enable row level security;
create policy "members read library" on public.library_books for select to authenticated using (true);

alter table public.books add column library_book_id text references public.library_books(id) on delete set null;
create index on public.books(library_book_id);

insert into public.library_books (id, title, author, level, description, total_pages, word_count, cover_url, content_url)
values ('wizard-of-oz', 'The Wonderful Wizard of Oz', 'L. Frank Baum', '원서 무삭제판',
        '캔자스의 소녀 도로시가 회오리바람에 실려 마법의 나라 오즈에 떨어진 뒤, 허수아비·양철 나무꾼·겁쟁이 사자와 함께 에메랄드 시의 마법사를 찾아가는 이야기 (1900, 퍼블릭 도메인).',
        153, 39425, '/ebooks/wizard-of-oz/cover.jpg', '/ebooks/wizard-of-oz/book.json');
