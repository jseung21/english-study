"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useMe } from "@/lib/auth";
import { addDays, formatKo, todaySeoul, wordCount } from "@/lib/date";
import { speak } from "@/lib/speech";
import type { DiaryEntry, DiaryFeedback } from "@/lib/types";
import { normalizeFeedback } from "@/lib/normalizeFeedback";

const MOODS = ["😊", "😐", "😢", "😡", "😴", "🥳", "🤒", "😍"];

const PROMPTS = [
  "What did you eat today, and how did it taste?",
  "Describe one thing that made you smile today.",
  "What was the most difficult thing you did today?",
  "Who did you talk to today? What did you talk about?",
  "What are you looking forward to this week?",
  "If you could go anywhere tomorrow, where would you go and why?",
  "What did you learn today?",
  "Describe the weather today and how it made you feel.",
  "What is something you want to get better at?",
  "Write about a book, movie, or song you enjoyed recently.",
  "What would you do if you had a free day tomorrow?",
  "What is one thing you are grateful for today?",
  "Describe your morning routine.",
  "What did you do after school or work today?",
  "Write about a mistake you made and what you learned from it.",
];

export default function DiaryPage() {
  const uid = useMe().userId;
  const today = todaySeoul();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState<Record<string, Pick<DiaryEntry, "entry_date" | "word_count" | "mood" | "feedback_at">>>({});
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [form, setForm] = useState({ title: "", content: "", mood: "" });
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [prompt, setPrompt] = useState<string | null>(null);

  const loadMonth = useCallback(async () => {
    const start = month + "-01";
    const end = addDays(addDays(start, 31).slice(0, 7) + "-01", 0);
    const { data } = await supabase()
      .from("diary_entries")
      .select("entry_date,word_count,mood,feedback_at")
      .eq("user_id", uid)
      .gte("entry_date", start)
      .lt("entry_date", end);
    const m: typeof entries = {};
    (data ?? []).forEach((e) => (m[e.entry_date] = e));
    setEntries(m);
  }, [month, uid]);

  useEffect(() => {
    loadMonth();
  }, [loadMonth]);

  useEffect(() => {
    supabase()
      .from("diary_entries")
      .select("*")
      .eq("user_id", uid)
      .eq("entry_date", date)
      .maybeSingle()
      .then(({ data }) => {
        const e = data as DiaryEntry | null;
        setEntry(e);
        setForm({ title: e?.title ?? "", content: e?.content ?? "", mood: e?.mood ?? "" });
        setDirty(false);
      });
  }, [date, uid]);

  const wc = useMemo(() => wordCount(form.content), [form.content]);

  async function save(): Promise<DiaryEntry | null> {
    setSaving(true);
    const { data, error } = await supabase()
      .from("diary_entries")
      .upsert(
        {
          entry_date: date,
          title: form.title.trim() || null,
          content: form.content,
          mood: form.mood || null,
          word_count: wc,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,entry_date" },
      )
      .select("*")
      .single();
    setSaving(false);
    if (error) {
      alert("저장 실패: " + error.message);
      return null;
    }
    setEntry(data as DiaryEntry);
    setDirty(false);
    loadMonth();
    return data as DiaryEntry;
  }

  async function askAI() {
    if (wc < 3) return alert("영어로 조금 더 써 주세요 (3단어 이상).");
    const saved = dirty || !entry ? await save() : entry;
    if (!saved) return;
    setAiBusy(true);
    try {
      const { data: s } = await supabase().auth.getSession();
      const res = await fetch("/api/diary-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token}` },
        body: JSON.stringify({ entryId: saved.id }),
      });
      // 서버가 강제로 끊기면 JSON 이 아닌 응답이 올 수 있다
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.feedback) throw new Error(json?.error ?? "AI 첨삭을 받지 못했어요. 일기는 저장되어 있으니 잠시 후 다시 시도해 주세요.");
      setEntry((e) => (e ? { ...e, feedback: json.feedback, feedback_at: new Date().toISOString() } : e));
      loadMonth();
    } catch (e) {
      alert((e as Error).message);
    }
    setAiBusy(false);
  }

  async function saveExpression(x: DiaryFeedback["expressions"][number]) {
    await supabase().from("vocab").insert({ word: x.expression, meaning: x.meaning, example: x.example, source: "diary" });
    alert(`'${x.expression}'을(를) 단어장에 담았어요.`);
  }

  async function remove() {
    if (!entry || !confirm("이 날의 일기를 삭제할까요?")) return;
    await supabase().from("diary_entries").delete().eq("id", entry.id);
    setEntry(null);
    setForm({ title: "", content: "", mood: "" });
    loadMonth();
  }

  // 달력
  const first = new Date(month + "-01T00:00:00Z");
  const startDow = first.getUTCDay();
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(startDow).fill(null)];
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const monthCount = Object.values(entries).filter((e) => e.word_count > 0).length;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">✍️ 영어 일기</h1>
      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <section className="card p-4 h-fit">
          <div className="flex items-center justify-between mb-3">
            <button className="btn btn-sm" onClick={() => shiftMonth(-1)}>
              ◀
            </button>
            <div className="font-semibold">
              {first.getUTCFullYear()}년 {first.getUTCMonth() + 1}월 <span className="text-xs text-slate-500">({monthCount}편)</span>
            </div>
            <button className="btn btn-sm" onClick={() => shiftMonth(1)}>
              ▶
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
              <div key={d} className="text-slate-400 py-1">
                {d}
              </div>
            ))}
            {cells.map((c, i) =>
              c ? (
                <button
                  key={c}
                  disabled={c > today}
                  onClick={() => setDate(c)}
                  className={`aspect-square rounded-lg flex flex-col items-center justify-center text-sm ${c === date ? "bg-amber-500 text-white" : entries[c]?.word_count ? "bg-amber-100 text-amber-900" : "hover:bg-slate-100"} ${c === today && c !== date ? "ring-1 ring-amber-500" : ""} disabled:opacity-30`}
                >
                  <span>{Number(c.slice(8))}</span>
                  <span className="text-[10px] leading-none h-3">{entries[c]?.mood ?? (entries[c]?.feedback_at ? "✓" : "")}</span>
                </button>
              ) : (
                <div key={"e" + i} />
              ),
            )}
          </div>
        </section>

        <section className="space-y-4">
          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="font-semibold">{formatKo(date)}</div>
              <div className="flex gap-1 ml-auto">
                {MOODS.map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      setForm({ ...form, mood: form.mood === m ? "" : m });
                      setDirty(true);
                    }}
                    className={`text-xl rounded-md px-0.5 ${form.mood === m ? "bg-amber-100 ring-1 ring-amber-400" : "opacity-50 hover:opacity-100"}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <input
              className="input text-base font-semibold"
              placeholder="Title (선택)"
              value={form.title}
              onChange={(e) => {
                setForm({ ...form, title: e.target.value });
                setDirty(true);
              }}
            />
            <div className="flex items-center gap-2 text-sm">
              <button className="text-amber-700" onClick={() => setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)])}>
                💡 뭘 쓸지 모르겠다면?
              </button>
              {prompt && <span className="text-slate-600 italic">{prompt}</span>}
            </div>
            <textarea
              className="input min-h-64 text-base leading-relaxed"
              placeholder="Today I ..."
              spellCheck
              lang="en"
              value={form.content}
              onChange={(e) => {
                setForm({ ...form, content: e.target.value });
                setDirty(true);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-500">{wc} words</span>
              {entry && (
                <button className="text-xs text-rose-400 ml-2" onClick={remove}>
                  삭제
                </button>
              )}
              <button className="btn ml-auto" onClick={save} disabled={saving || !dirty}>
                {saving ? "저장 중…" : dirty ? "저장" : "저장됨"}
              </button>
              <button className="btn-primary bg-amber-500 hover:bg-amber-600" onClick={askAI} disabled={aiBusy}>
                {aiBusy ? "첨삭 중… 잠시만요" : "🤖 AI 첨삭 받기"}
              </button>
            </div>
          </div>

          {entry?.feedback && <FeedbackView fb={entry.feedback} original={entry.content} onSave={saveExpression} />}
        </section>
      </div>
    </div>
  );
}

function FeedbackView({ fb: rawFb, original, onSave }: { fb: DiaryFeedback; original: string; onSave: (x: DiaryFeedback["expressions"][number]) => void }) {
  // 예전에 저장된 형식이 어긋난 결과도 안전하게 표시
  const fb = useMemo(() => normalizeFeedback(rawFb, original ?? ""), [rawFb, original]);
  return (
    <div className="card p-5 space-y-5">
      <div className="flex items-center gap-3">
        <h2 className="section-title">AI 첨삭 결과</h2>
        <span className={`ml-auto text-2xl font-bold ${fb.score >= 80 ? "text-emerald-600" : fb.score >= 60 ? "text-amber-600" : "text-rose-600"}`}>{fb.score}점</span>
      </div>
      <p className="text-sm text-slate-700 bg-amber-50 rounded-lg p-3 whitespace-pre-line">{fb.overall}</p>

      <div>
        <div className="flex items-center gap-2 mb-1">
          <h3 className="font-semibold text-sm">고쳐 쓴 일기</h3>
          <button className="btn btn-sm" onClick={() => speak(fb.corrected, 0.9)}>
            🔊 읽어 주기
          </button>
        </div>
        <DiffText a={original ?? ""} b={fb.corrected} />
      </div>

      {fb.corrections.length > 0 && (
        <div>
          <h3 className="font-semibold text-sm mb-2">고친 부분 ({fb.corrections.length})</h3>
          <ul className="space-y-2">
            {fb.corrections.map((c, i) => (
              <li key={i} className="text-sm rounded-lg border border-slate-200 p-3">
                <div>
                  <span className="line-through text-rose-500">{c.original}</span> → <span className="font-semibold text-emerald-700">{c.corrected}</span>
                </div>
                <div className="text-slate-600 mt-1">{c.reason}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {fb.expressions.length > 0 && (
        <div>
          <h3 className="font-semibold text-sm mb-2">이렇게 말해 보세요</h3>
          <ul className="space-y-2">
            {fb.expressions.map((x, i) => (
              <li key={i} className="text-sm rounded-lg bg-slate-50 p-3 flex gap-2">
                <div className="flex-1">
                  <b>{x.expression}</b> <span className="text-slate-600">{x.meaning}</span>
                  <div className="text-slate-500 italic">{x.example}</div>
                </div>
                <button className="btn btn-sm h-fit" onClick={() => speak(x.example || x.expression)}>
                  🔊
                </button>
                <button className="btn btn-sm h-fit" onClick={() => onSave(x)}>
                  + 단어장
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 단어 단위 차이 표시 (LCS) */
function DiffText({ a, b }: { a: string; b: string }) {
  const parts = useMemo(() => {
    const A = a.split(/(\s+)/).filter((x) => x.length);
    const B = b.split(/(\s+)/).filter((x) => x.length);
    if (A.length * B.length > 400000) return [{ t: b, k: "same" as const }];
    const n = A.length,
      m = B.length;
    const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out: { t: string; k: "same" | "add" | "del" }[] = [];
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) {
        out.push({ t: B[j], k: "same" });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        if (A[i].trim()) out.push({ t: A[i], k: "del" });
        i++;
      } else {
        out.push({ t: B[j], k: B[j].trim() ? "add" : "same" });
        j++;
      }
    }
    while (i < n) {
      if (A[i].trim()) out.push({ t: A[i], k: "del" });
      i++;
    }
    while (j < m) out.push({ t: B[j++], k: "add" });
    return out;
  }, [a, b]);
  return (
    <p className="text-base leading-relaxed whitespace-pre-wrap rounded-lg border border-slate-200 p-3">
      {parts.map((p, i) =>
        p.k === "same" ? (
          <span key={i}>{p.t}</span>
        ) : p.k === "add" ? (
          <span key={i} className="bg-emerald-100 text-emerald-800 rounded px-0.5">
            {p.t}
          </span>
        ) : (
          <span key={i} className="line-through text-rose-400 text-sm mx-0.5">
            {p.t}
          </span>
        ),
      )}
    </p>
  );
}
