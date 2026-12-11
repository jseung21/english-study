"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { parseEpub, slugify, type ParsedEpub } from "@/lib/epub";

const MAX_MB = 50;

export default function EpubUpload({ userId, onDone, onClose }: { userId: string; onDone: (id: string) => void; onClose: () => void }) {
  const [step, setStep] = useState<"pick" | "parsing" | "review" | "uploading">("pick");
  const [err, setErr] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedEpub | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", author: "", level: "", description: "" });
  const [progress, setProgress] = useState("");

  useEffect(() => () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr(null);
    if (!/\.epub$/i.test(file.name)) return setErr(".epub 파일만 올릴 수 있어요.");
    if (file.size > MAX_MB * 1024 * 1024) return setErr(`${MAX_MB}MB 이하 파일만 올릴 수 있어요.`);
    setStep("parsing");
    try {
      const p = await parseEpub(file);
      setParsed(p);
      setForm({ title: p.meta.title, author: p.meta.author, level: "", description: "" });
      if (p.cover) setCoverPreview(URL.createObjectURL(p.cover));
      setStep("review");
    } catch (e) {
      setErr((e as Error).message);
      setStep("pick");
    }
  }

  async function upload() {
    if (!parsed || !form.title.trim()) return;
    setStep("uploading");
    setErr(null);
    const sb = supabase();
    const id = slugify(form.title);
    const folder = `${userId}/${id}`;
    const content = { id, ...parsed.content, title: form.title.trim(), author: form.author.trim() };
    try {
      setProgress("본문 올리는 중…");
      const { error: e1 } = await sb.storage
        .from("ebooks")
        .upload(`${folder}/book.json`, new Blob([JSON.stringify(content)], { type: "application/json" }), { contentType: "application/json" });
      if (e1) throw e1;
      let coverPath: string | null = null;
      if (parsed.cover) {
        setProgress("표지 올리는 중…");
        const { error: e2 } = await sb.storage.from("ebooks").upload(`${folder}/cover.jpg`, parsed.cover, { contentType: "image/jpeg" });
        if (!e2) coverPath = `${folder}/cover.jpg`;
      }
      setProgress("도서관에 등록하는 중…");
      const { error: e3 } = await sb.from("library_books").insert({
        id,
        title: form.title.trim(),
        author: form.author.trim() || null,
        level: form.level.trim() || null,
        description: form.description.trim() || null,
        total_pages: content.totalPages,
        word_count: content.words,
        chapter_count: content.toc.length,
        content_path: `${folder}/book.json`,
        cover_path: coverPath,
        uploaded_by: userId,
      });
      if (e3) {
        await sb.storage.from("ebooks").remove([`${folder}/book.json`, `${folder}/cover.jpg`]);
        throw e3;
      }
      onDone(id);
    } catch (e) {
      setErr("업로드 실패: " + ((e as Error).message ?? "알 수 없는 오류"));
      setStep("review");
    }
  }

  const c = parsed?.content;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={step === "uploading" ? undefined : onClose}>
      <div className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center">
          <h2 className="text-lg font-bold">📤 EPUB 전자책 올리기</h2>
          {step !== "uploading" && (
            <button className="ml-auto text-xl" onClick={onClose}>
              ✕
            </button>
          )}
        </div>

        {(step === "pick" || step === "parsing") && (
          <>
            <label
              className={`block rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer ${step === "parsing" ? "border-sky-300 bg-sky-50" : "border-slate-300 hover:border-sky-400 hover:bg-sky-50/50"}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pick(e.dataTransfer.files[0]);
              }}
            >
              <input type="file" accept=".epub,application/epub+zip" className="hidden" disabled={step === "parsing"} onChange={(e) => pick(e.target.files?.[0])} />
              <div className="text-4xl mb-2">{step === "parsing" ? "⏳" : "📚"}</div>
              <div className="font-semibold">{step === "parsing" ? "책을 변환하는 중…" : "EPUB 파일을 선택하거나 끌어다 놓으세요"}</div>
              <div className="text-xs text-slate-500 mt-1">DRM이 없는 .epub · 최대 {MAX_MB}MB</div>
            </label>
            <ul className="text-xs text-slate-500 space-y-1 list-disc pl-4">
              <li>변환은 이 기기의 브라우저 안에서 이루어지고, 결과는 우리 가족만 볼 수 있는 비공개 저장소에 저장돼요.</li>
              <li>영어 원서용이에요. 장 제목과 문단을 뽑아 약 250단어 단위로 쪽을 나눠요.</li>
              <li>본인이 소유하거나 공개 배포가 허용된(예: Project Gutenberg) 책만 올려 주세요.</li>
            </ul>
          </>
        )}

        {(step === "review" || step === "uploading") && c && (
          <>
            <div className="flex gap-4">
              {coverPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={coverPreview} alt="" className="w-24 h-32 object-cover rounded-lg shadow shrink-0" />
              ) : (
                <div className="w-24 h-32 rounded-lg bg-slate-100 flex items-center justify-center text-3xl shrink-0">📕</div>
              )}
              <div className="text-sm space-y-1">
                <div>
                  <b>{c.toc.length}</b>개 장 · <b>{c.totalPages}</b>쪽 · 약 <b>{c.words.toLocaleString()}</b>단어
                </div>
                <div className="text-xs text-slate-500">언어: {parsed?.meta.language || "알 수 없음"}</div>
                <details className="text-xs text-slate-600">
                  <summary className="cursor-pointer text-sky-700">목차 미리보기</summary>
                  <ol className="mt-1 max-h-32 overflow-y-auto list-decimal pl-5">
                    {c.toc.map((t, i) => (
                      <li key={i}>
                        {t.title} <span className="text-slate-400">({t.page}쪽)</span>
                      </li>
                    ))}
                  </ol>
                </details>
              </div>
            </div>
            <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3 line-clamp-4 font-serif">{c.pages[Math.min(1, c.pages.length - 1)].p[0]}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">제목 *</span>
                <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </label>
              <label>
                <span className="label">저자</span>
                <input className="input" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
              </label>
              <label>
                <span className="label">레벨 (선택)</span>
                <input className="input" placeholder="예: AR 4.5, 초등 고학년" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} />
              </label>
              <label className="sm:col-span-2">
                <span className="label">소개 (선택)</span>
                <textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                className="btn"
                disabled={step === "uploading"}
                onClick={() => {
                  setParsed(null);
                  setStep("pick");
                }}
              >
                다른 파일
              </button>
              <button className="btn-primary" onClick={upload} disabled={step === "uploading" || !form.title.trim()}>
                {step === "uploading" ? progress : "도서관에 추가"}
              </button>
            </div>
          </>
        )}

        {err && <p className="text-sm text-rose-600">{err}</p>}
      </div>
    </div>
  );
}
