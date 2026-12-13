"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { makeCover } from "@/lib/epub";
import type { LibraryBook } from "@/lib/types";
import { DifficultyPicker } from "@/components/Difficulty";

/** 도서관 책 정보 수정 (관리자 전용) */
export default function LibraryEdit({
  lib,
  coverUrl,
  uploaderName,
  userId,
  onClose,
  onSaved,
}: {
  lib: LibraryBook;
  coverUrl?: string;
  uploaderName: string;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    title: lib.title,
    author: lib.author ?? "",
    level: lib.level ?? "",
    description: lib.description ?? "",
  });
  const [difficulty, setDifficulty] = useState<number | null>(lib.difficulty ?? null);
  const [newCover, setNewCover] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function pickCover(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setErr("이미지 파일만 표지로 쓸 수 있어요.");
    const b = await makeCover(f);
    if (!b) return setErr("이미지를 읽지 못했어요.");
    setErr(null);
    setNewCover(b);
    setPreview(URL.createObjectURL(b));
  }

  const changed =
    !!newCover ||
    form.title.trim() !== lib.title ||
    form.author.trim() !== (lib.author ?? "") ||
    form.level.trim() !== (lib.level ?? "") ||
    form.description.trim() !== (lib.description ?? "") ||
    difficulty !== (lib.difficulty ?? null);

  async function save() {
    if (!form.title.trim()) return setErr("제목을 입력해 주세요.");
    setSaving(true);
    setErr(null);
    const sb = supabase();
    try {
      const patch: Partial<LibraryBook> = {
        title: form.title.trim(),
        author: form.author.trim() || null,
        level: form.level.trim() || null,
        description: form.description.trim() || null,
        difficulty,
      };
      let uploaded: string | null = null;
      if (newCover) {
        uploaded = `${userId}/${lib.id}/cover-${Date.now()}.jpg`;
        const { error } = await sb.storage.from("ebooks").upload(uploaded, newCover, { contentType: "image/jpeg" });
        if (error) throw new Error("표지 올리기 실패: " + error.message);
        patch.cover_path = uploaded;
      }
      const { error } = await sb.from("library_books").update(patch).eq("id", lib.id);
      if (error) {
        if (uploaded) await sb.storage.from("ebooks").remove([uploaded]);
        throw new Error("저장 실패: " + error.message);
      }
      if (uploaded && lib.cover_path) await sb.storage.from("ebooks").remove([lib.cover_path]); // 예전 표지 정리
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
      setSaving(false);
    }
  }

  const shownCover = preview ?? coverUrl;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-5 py-4 border-b border-slate-200">
          <h3 className="font-bold">✏️ 책 정보 수정</h3>
          <span className="ml-2 chip">관리자</span>
          <button className="ml-auto text-xl px-1" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex gap-4">
            <div className="shrink-0 space-y-2 text-center">
              {shownCover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shownCover} alt="" className="w-24 h-32 object-cover rounded-lg shadow" />
              ) : (
                <div className="w-24 h-32 rounded-lg bg-gradient-to-br from-sky-100 to-indigo-100 flex items-center justify-center p-2 text-xs font-semibold text-indigo-900">
                  {form.title}
                </div>
              )}
              <label className="btn btn-sm cursor-pointer w-24 justify-center">
                표지 바꾸기
                <input type="file" accept="image/*" className="hidden" onChange={(e) => pickCover(e.target.files?.[0])} />
              </label>
              {newCover && (
                <button
                  className="block w-24 text-[11px] text-slate-500 underline"
                  onClick={() => {
                    setNewCover(null);
                    setPreview(null);
                  }}
                >
                  원래 표지로
                </button>
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-3">
              <div>
                <label className="label">제목</label>
                <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <label className="label">저자</label>
                <input className="input" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
              </div>
              <div>
                <label className="label">레벨 (선택)</label>
                <input className="input" placeholder="예: AR 4.5, 초등 고학년" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} />
              </div>
            </div>
          </div>

          <div>
            <label className="label">난이도 (별 5개 기준)</label>
            <DifficultyPicker value={difficulty} onChange={setDifficulty} />
          </div>

          <div>
            <label className="label">소개 (선택)</label>
            <textarea
              className="input min-h-24"
              placeholder="줄거리나 추천 이유를 적어 두면 가족이 책을 고를 때 도움이 돼요."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 grid grid-cols-2 gap-y-1">
            <span>쪽수: {lib.total_pages}쪽</span>
            <span>단어 수: {lib.word_count ? `약 ${lib.word_count.toLocaleString()}` : "-"}</span>
            <span>장(챕터): {lib.chapter_count ?? "-"}</span>
            <span>올린 사람: {uploaderName}</span>
          </div>
          <p className="text-[11px] text-slate-400">제목·저자·레벨을 바꾸면 이 책을 책장에 담은 가족의 책장에도 함께 바뀌어요.</p>

          {err && <p className="text-sm text-rose-600">{err}</p>}
        </div>

        <div className="flex gap-2 px-5 py-4 border-t border-slate-200 bg-slate-50 sm:rounded-b-2xl">
          <button className="btn flex-1" onClick={onClose} disabled={saving}>
            취소
          </button>
          <button className="btn-primary flex-1" onClick={save} disabled={saving || !changed}>
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}
