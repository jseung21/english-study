"use client";

import { useState } from "react";
import { callApi } from "@/lib/editorials";

type Step = "idle" | "fetching" | "topics";

/** 사설 등록 (관리자 전용): URL → 본문 저장 → 논제 3개 뽑기. 본문을 못 가져오면 직접 붙여넣는다 */
export default function EditorialAdd({ onClose, onDone, onSaved }: { onClose: () => void; onDone: (id: string) => void; onSaved: () => void }) {
  const [url, setUrl] = useState("");
  const [paste, setPaste] = useState(false);
  const [form, setForm] = useState({ title: "", source: "", body: "" });
  const [step, setStep] = useState<Step>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [dupId, setDupId] = useState<string | null>(null);
  const busy = step !== "idle";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    setDupId(null);
    setStep("fetching");
    const saved = await callApi<{ id: string; canPaste: boolean; title: string; source: string | null }>("/api/editorials", paste ? { url, ...form } : { url });
    if (!saved.ok || !saved.data.id) {
      setStep("idle");
      if (saved.status === 409 && saved.data.id) setDupId(saved.data.id);
      setErr(saved.data.error ?? "사설을 등록하지 못했어요.");
      if (saved.data.canPaste) {
        setPaste(true);
        setForm((f) => ({ ...f, title: f.title || saved.data.title || "", source: f.source || saved.data.source || "" }));
      }
      return;
    }
    onSaved();
    setStep("topics");
    // 논제를 못 뽑아도 사설은 저장되어 있다. 상세 화면에서 다시 뽑을 수 있다
    await callApi("/api/editorials/topics", { editorialId: saved.data.id });
    onDone(saved.data.id);
  }

  return (
    <form onSubmit={submit} className="card p-5 space-y-4">
      <div className="flex items-center">
        <h2 className="section-title">사설 등록</h2>
        <button type="button" className="btn btn-sm ml-auto" onClick={onClose} disabled={busy}>
          닫기
        </button>
      </div>

      <label className="block">
        <span className="label">사설 URL{paste && " (선택)"}</span>
        <input
          className="input"
          inputMode="url"
          placeholder="https://n.news.naver.com/mnews/article/…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={busy}
          required={!paste}
          autoFocus
        />
      </label>

      {err && (
        <p className="text-sm text-rose-600" role="alert">
          {err}{" "}
          {dupId && (
            <button type="button" className="underline font-semibold" onClick={() => onDone(dupId)}>
              그 사설 열기
            </button>
          )}
          {paste && !dupId && "아래에 본문을 직접 붙여넣으면 등록할 수 있어요."}
        </p>
      )}

      {paste && (
        <>
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <label className="block">
              <span className="label">제목</span>
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} disabled={busy} required />
            </label>
            <label className="block">
              <span className="label">신문사 (선택)</span>
              <input className="input" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} disabled={busy} />
            </label>
          </div>
          <label className="block">
            <span className="label">본문</span>
            <textarea className="input min-h-56 leading-relaxed" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} disabled={busy} required />
          </label>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy}>
          {step === "fetching" ? "사설을 저장하는 중…" : step === "topics" ? "논제 3가지를 뽑는 중…" : paste ? "붙여넣은 본문으로 등록" : "가져와서 등록"}
        </button>
        {!busy && (
          <button
            type="button"
            className="text-sm text-slate-500 underline"
            onClick={() => {
              setPaste(!paste);
              setErr(null);
            }}
          >
            {paste ? "URL로 가져오기" : "본문 직접 붙여넣기"}
          </button>
        )}
      </div>
    </form>
  );
}
