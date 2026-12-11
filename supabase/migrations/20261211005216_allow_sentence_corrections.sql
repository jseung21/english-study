-- 가족 구성원이 OCR 오탈자를 바로잡을 수 있도록 문장 텍스트(en/ko/note)만 수정 허용
revoke update on public.speak_sentences from authenticated, anon;
grant update (en, ko, note) on public.speak_sentences to authenticated;
create policy "members fix sentences" on public.speak_sentences for update to authenticated using (true) with check (true);
-- anon 은 어떤 테이블에도 쓰기 불가
revoke insert, update, delete on all tables in schema public from anon;
