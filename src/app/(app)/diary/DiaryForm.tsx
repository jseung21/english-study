"use client";

import { useActionState, useState } from "react";
import type { DiaryEntry } from "@/lib/types";
import { countWords, kstToday } from "@/lib/date";
import { saveDiary, type DiaryState } from "./actions";

const MOODS = ["😀", "🙂", "😐", "😢", "😡", "😴", "🥳"];
const PROMPTS = [
  "What did you do today?",
  "What made you smile today?",
  "What did you eat today? How was it?",
  "Who did you talk to today?",
  "What are you looking forward to tomorrow?",
  "What was the hardest thing today?",
  "What did you learn today?",
];

export function DiaryForm({ entry }: { entry?: DiaryEntry }) {
  const [state, action, pending] = useActionState<DiaryState, FormData>(
    saveDiary.bind(null, entry?.id ?? null),
    {},
  );
  const [content, setContent] = useState(entry?.content ?? "");
  const [mood, setMood] = useState(entry?.mood ?? "");
  const [prompt, setPrompt] = useState(() => PROMPTS[new Date().getDate() % PROMPTS.length]);
  const words = countWords(content);

  return (
    <form action={action} className="space-y-4">
      <div className="card space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">날짜</label>
            <input name="entry_date" type="date" defaultValue={entry?.entry_date ?? kstToday()} className="input" />
          </div>
          <div>
            <label className="label">기분</label>
            <input type="hidden" name="mood" value={mood} />
            <div className="flex flex-wrap gap-1">
              {MOODS.map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setMood(mood === m ? "" : m)}
                  className={`rounded-lg px-1.5 py-1 text-xl ${mood === m ? "bg-indigo-100 ring-2 ring-indigo-400" : "hover:bg-stone-100"}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
        <input name="title" defaultValue={entry?.title} placeholder="Title (선택)" className="input" />
        {!entry && (
          <button
            type="button"
            onClick={() => setPrompt(PROMPTS[(PROMPTS.indexOf(prompt) + 1) % PROMPTS.length])}
            className="w-full rounded-lg bg-amber-50 px-3 py-2 text-left text-sm text-amber-800"
          >
            💡 오늘의 질문: <b>{prompt}</b> <span className="text-amber-600">(눌러서 바꾸기)</span>
          </button>
        )}
        <div>
          <textarea
            name="content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={12}
            placeholder="Today I ..."
            className="input text-lg leading-relaxed"
            spellCheck
            lang="en"
          />
          <p className="mt-1 text-right text-sm text-stone-500">{words} words</p>
        </div>
        <div>
          <label className="label">한국어 메모 · 영어로 몰랐던 표현</label>
          <textarea
            name="note_ko"
            defaultValue={entry?.note_ko}
            rows={3}
            placeholder="예: '뿌듯했다'를 영어로 어떻게 말하지?"
            className="input text-sm"
          />
        </div>
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-600">저장했습니다.</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>
        {pending ? "저장 중…" : "저장"}
      </button>
    </form>
  );
}
