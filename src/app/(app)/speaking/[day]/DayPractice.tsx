"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import type { Sentence } from "@/lib/types";
import { TARGET_REPS } from "@/lib/speaking";
import { ProgressBar } from "@/components/ProgressBar";
import { addReps, updateSentence } from "../actions";

type Mode = "both" | "english" | "korean";

const MODE_LABELS: Record<Mode, string> = {
  both: "영어+한글",
  english: "영어만",
  korean: "한글 보고 영어로",
};

export function DayPractice({
  sentences,
  initialReps,
}: {
  sentences: Sentence[];
  initialReps: Record<number, number>;
}) {
  const [reps, setReps] = useState(initialReps);
  const [mode, setMode] = useState<Mode>("both");
  const [rate, setRate] = useState(0.9);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("speaking-mode") as Mode | null;
    const savedRate = Number(localStorage.getItem("speaking-rate"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장값 복원
    if (saved && saved in MODE_LABELS) setMode(saved);
    if (savedRate) setRate(savedRate);
  }, []);

  const changeMode = (m: Mode) => {
    setMode(m);
    localStorage.setItem("speaking-mode", m);
  };
  const changeRate = (r: number) => {
    setRate(r);
    localStorage.setItem("speaking-rate", String(r));
  };

  const onChange = useCallback((id: number, delta: number) => {
    setError(null);
    setReps((prev) => ({ ...prev, [id]: Math.max(0, (prev[id] ?? 0) + delta) }));
    addReps(id, delta).then((res) => {
      if (res.error || res.reps === undefined) {
        setError(res.error ?? "저장하지 못했습니다.");
        setReps((prev) => ({ ...prev, [id]: Math.max(0, (prev[id] ?? 0) - delta) }));
      } else {
        setReps((prev) => ({ ...prev, [id]: res.reps! }));
      }
    });
  }, []);

  const done = sentences.filter((s) => (reps[s.id] ?? 0) >= TARGET_REPS).length;

  return (
    <div className="space-y-4">
      <div className="card sticky top-[57px] z-[5] space-y-3 py-3">
        <div className="flex items-center justify-between text-sm">
          <span>
            완료 <b className="text-indigo-700">{done}</b> / {sentences.length} 문장
          </span>
          <label className="flex items-center gap-1 text-stone-500">
            듣기 속도
            <select
              value={rate}
              onChange={(e) => changeRate(Number(e.target.value))}
              className="rounded-lg border border-stone-300 bg-white px-1 py-0.5"
            >
              <option value={0.7}>느리게</option>
              <option value={0.9}>보통</option>
              <option value={1.1}>빠르게</option>
            </select>
          </label>
        </div>
        <ProgressBar value={done} max={sentences.length} />
        <div className="flex gap-1 rounded-xl bg-stone-100 p-1 text-sm">
          {(Object.keys(MODE_LABELS) as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => changeMode(m)}
              className={`flex-1 rounded-lg px-2 py-1.5 ${mode === m ? "bg-white font-semibold shadow-sm" : "text-stone-500"}`}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      <ol className="space-y-3">
        {sentences.map((s) => (
          <SentenceCard
            key={s.id}
            sentence={s}
            reps={reps[s.id] ?? 0}
            mode={mode}
            rate={rate}
            onChange={onChange}
          />
        ))}
      </ol>
    </div>
  );
}

function speak(text: string, rate: number) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    alert("이 브라우저는 음성 듣기를 지원하지 않습니다.");
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\n/g, " "));
  u.lang = "en-US";
  u.rate = rate;
  const voice = window.speechSynthesis
    .getVoices()
    .find((v) => v.lang === "en-US" && /Samantha|Google US English|Jenny|Aria/i.test(v.name));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

function SentenceCard({
  sentence,
  reps,
  mode,
  rate,
  onChange,
}: {
  sentence: Sentence;
  reps: number;
  mode: Mode;
  rate: number;
  onChange: (id: number, delta: number) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [english, setEnglish] = useState(sentence.english);
  const [korean, setKorean] = useState(sentence.korean);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const complete = reps >= TARGET_REPS;

  const showEnglish = mode !== "korean" || revealed;
  const showKorean = mode !== "english";

  const save = () =>
    startSaving(async () => {
      const res = await updateSentence(sentence.id, english, korean);
      if (res.error) setSaveError(res.error);
      else {
        setSaveError(null);
        setEditing(false);
      }
    });

  return (
    <li className={`card space-y-3 ${complete ? "border-green-200 bg-green-50/40" : ""}`}>
      <div className="flex items-start gap-3">
        <span className="mt-1 w-8 shrink-0 text-sm font-semibold text-indigo-500">
          {String(sentence.num).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          {editing ? (
            <div className="space-y-2">
              <textarea value={english} onChange={(e) => setEnglish(e.target.value)} rows={2} className="input font-medium" />
              <textarea value={korean} onChange={(e) => setKorean(e.target.value)} rows={2} className="input text-sm" />
              {saveError && <p className="text-sm text-red-600">{saveError}</p>}
              <div className="flex gap-2">
                <button className="btn-primary" onClick={save} disabled={saving}>저장</button>
                <button
                  className="btn-ghost"
                  onClick={() => {
                    setEnglish(sentence.english);
                    setKorean(sentence.korean);
                    setEditing(false);
                  }}
                >
                  취소
                </button>
              </div>
            </div>
          ) : (
            <>
              {showEnglish ? (
                <p className="whitespace-pre-line text-lg font-medium leading-snug">{english}</p>
              ) : (
                <button
                  onClick={() => setRevealed(true)}
                  className="w-full rounded-lg border border-dashed border-stone-300 py-2 text-sm text-stone-400"
                >
                  영어로 말해 본 뒤 눌러서 확인
                </button>
              )}
              {showKorean && korean && (
                <p className={`whitespace-pre-line text-stone-500 ${mode === "korean" ? "text-base" : "text-sm"}`}>{korean}</p>
              )}
              {sentence.note && <p className="text-xs text-stone-400">💡 {sentence.note}</p>}
            </>
          )}
        </div>
        {!editing && (
          <button onClick={() => setEditing(true)} className="text-stone-300 hover:text-stone-500" title="문장 고치기">
            ✏️
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button onClick={() => speak(english, rate)} className="btn-ghost px-3" title="원어민 발음 듣기">
          🔊
        </button>
        <div className="flex flex-1 items-center gap-1" aria-label={`${reps}번 말함`}>
          {Array.from({ length: TARGET_REPS }, (_, i) => (
            <span key={i} className={`h-3 flex-1 rounded-full ${i < reps ? "bg-indigo-500" : "bg-stone-200"}`} />
          ))}
          <span className="ml-1 w-10 text-right text-sm tabular-nums text-stone-500">{reps}번</span>
        </div>
        <button
          onClick={() => onChange(sentence.id, -1)}
          disabled={reps === 0}
          className="btn-ghost px-3"
          title="하나 빼기"
        >
          −
        </button>
        <button onClick={() => onChange(sentence.id, 1)} className="btn-primary px-4" title="한 번 말했어요">
          {complete ? "+1" : "말했어요 +1"}
        </button>
      </div>
    </li>
  );
}
