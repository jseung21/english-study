"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Editorial, EditorialTopic } from "@/lib/types";

/** 사설 정보·본문·논제 문구 수정 (관리자 전용) */
export default function EditorialEdit({ editorial, topics, onClose, onSaved }: { editorial: Editorial; topics: EditorialTopic[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    title: editorial.title,
    source: editorial.source ?? "",
    published_on: editorial.published_on ?? "",
    body: editorial.body,
  });
  const [list, setList] = useState(topics.map((t) => ({ id: t.id, no: t.no, question: t.question, hint: t.hint ?? "" })));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim() || list.some((t) => !t.question.trim())) return setErr("제목, 본문, 논제는 비워 둘 수 없어요.");
    setSaving(true);
    setErr(null);
    const sb = supabase();
    const results = await Promise.all([
      sb
        .from("editorials")
        .update({ title: form.title.trim(), source: form.source.trim() || null, published_on: form.published_on || null, body: form.body.trim() })
        .eq("id", editorial.id),
      ...list.map((t) => sb.from("editorial_topics").update({ question: t.question.trim(), hint: t.hint.trim() || null }).eq("id", t.id)),
    ]);
    setSaving(false);
    const failed = results.find((r) => r.error);
    if (failed?.error) return setErr("저장 실패: " + failed.error.message);
    onSaved();
  }

  const setTopic = (id: string, patch: { question?: string; hint?: string }) => setList((l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  return (
    <div className="fixed inset-0 z-50 bg-black/40 overflow-y-auto p-4" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="card mx-auto my-4 max-w-2xl p-5 space-y-4" role="dialog" aria-label="사설 수정">
        <h2 className="section-title">사설 수정</h2>
        <label className="block">
          <span className="label">제목</span>
          <input className="input" value={form.title} maxLength={300} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">신문사</span>
            <input className="input" value={form.source} maxLength={60} onChange={(e) => setForm({ ...form, source: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">실린 날</span>
            <input type="date" className="input" value={form.published_on} onChange={(e) => setForm({ ...form, published_on: e.target.value })} />
          </label>
        </div>
        <label className="block">
          <span className="label">본문</span>
          <textarea className="input min-h-56 leading-relaxed" value={form.body} maxLength={30000} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </label>
        {list.map((t) => (
          <fieldset key={t.id} className="space-y-2">
            <legend className="label">논제 {t.no}</legend>
            <textarea className="input min-h-16" aria-label={`논제 ${t.no}`} value={t.question} maxLength={500} onChange={(e) => setTopic(t.id, { question: e.target.value })} />
            <textarea className="input min-h-16 text-slate-600" aria-label={`논제 ${t.no} 생각해 볼 점`} placeholder="생각해 볼 점 (선택)" value={t.hint} maxLength={800} onChange={(e) => setTopic(t.id, { hint: e.target.value })} />
          </fieldset>
        ))}
        {err && (
          <p className="text-sm text-rose-600" role="alert">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            취소
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </form>
    </div>
  );
}
