"use client";

import { useActionState, useEffect, useRef } from "react";
import type { Book } from "@/lib/types";
import { kstToday } from "@/lib/date";
import { addBook, addReadingLog, updateBook, type FormState } from "./actions";

export function AddBookForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addBook, {});
  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-semibold">책 추가</h2>
      <input name="title" placeholder="책 제목 (예: Charlotte's Web)" className="input" required />
      <div className="grid grid-cols-2 gap-2">
        <input name="author" placeholder="지은이" className="input" />
        <input name="total_pages" type="number" min={1} placeholder="전체 쪽수" className="input" />
      </div>
      <select name="status" defaultValue="reading" className="input">
        <option value="reading">읽는 중</option>
        <option value="want">읽고 싶은 책</option>
        <option value="done">다 읽음</option>
      </select>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>추가</button>
    </form>
  );
}

export function EditBookForm({ book }: { book: Book }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateBook.bind(null, book.id), {});
  return (
    <form action={action} className="space-y-3">
      <input name="title" defaultValue={book.title} className="input" required />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">지은이</label>
          <input name="author" defaultValue={book.author} className="input" />
        </div>
        <div>
          <label className="label">상태</label>
          <select name="status" defaultValue={book.status} className="input">
            <option value="reading">읽는 중</option>
            <option value="want">읽고 싶은 책</option>
            <option value="done">다 읽음</option>
          </select>
        </div>
        <div>
          <label className="label">현재 쪽</label>
          <input name="current_page" type="number" min={0} defaultValue={book.current_page} className="input" />
        </div>
        <div>
          <label className="label">전체 쪽수</label>
          <input name="total_pages" type="number" min={1} defaultValue={book.total_pages ?? ""} className="input" />
        </div>
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-600">저장했습니다.</p>}
      <button className="btn-ghost" disabled={pending}>책 정보 저장</button>
    </form>
  );
}

export function AddLogForm({ book }: { book: Book }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addReadingLog.bind(null, book.id), {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="card space-y-3">
      <h2 className="font-semibold">오늘 읽은 기록</h2>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="label">어디까지 (쪽)</label>
          <input name="end_page" type="number" min={0} placeholder={`${book.current_page}`} className="input" />
        </div>
        <div>
          <label className="label">읽은 쪽수</label>
          <input name="pages_read" type="number" min={0} placeholder="자동" className="input" />
        </div>
        <div>
          <label className="label">시간 (분)</label>
          <input name="minutes" type="number" min={0} className="input" />
        </div>
      </div>
      <div>
        <label className="label">날짜</label>
        <input name="log_date" type="date" defaultValue={kstToday()} className="input" />
      </div>
      <div>
        <label className="label">새로 알게 된 단어·표현</label>
        <textarea name="words" rows={2} placeholder="예: delighted - 아주 기쁜" className="input" />
      </div>
      <div>
        <label className="label">메모 / 느낀 점 (영어로 써 보면 더 좋아요)</label>
        <textarea name="memo" rows={3} className="input" />
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-600">기록했습니다! 👏</p>}
      <button className="btn-primary" disabled={pending}>기록하기</button>
    </form>
  );
}
