"use client";

import { useState } from "react";
import { useAuth, useMe } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { diffDays, todaySeoul } from "@/lib/date";

const AVATARS = ["🙂", "😎", "🦁", "🐯", "🐰", "🐻", "🦊", "🐼", "🐧", "🦄", "🌸", "⚽", "🎸", "🚀"];

export default function SettingsPage() {
  const me = useMe();
  const { refreshProfile, signOut, session } = useAuth();
  const [f, setF] = useState({
    display_name: me.display_name,
    avatar: me.avatar,
    speak_start_date: me.speak_start_date,
    speak_repeat_target: me.speak_repeat_target,
    daily_reading_minutes: me.daily_reading_minutes,
  });
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase()
      .from("profiles")
      .update({
        display_name: f.display_name.trim() || "학습자",
        avatar: f.avatar,
        speak_start_date: f.speak_start_date,
        speak_repeat_target: Number(f.speak_repeat_target),
        daily_reading_minutes: Number(f.daily_reading_minutes),
      })
      .eq("id", me.userId);
    setBusy(false);
    if (error) return alert(error.message);
    await refreshProfile();
    alert("저장했어요.");
  }

  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().auth.updateUser({ password: pw });
    if (error) return alert(error.message);
    setPw("");
    alert("비밀번호를 변경했어요.");
  }

  const day = Math.min(90, Math.max(1, diffDays(todaySeoul(), f.speak_start_date) + 1));

  return (
    <div className="space-y-5 max-w-xl">
      <h1 className="text-2xl font-bold">⚙️ 내 설정</h1>
      <form onSubmit={save} className="card p-5 space-y-4">
        <label className="block">
          <span className="label">이름</span>
          <input className="input" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} />
        </label>
        <div>
          <span className="label">아바타</span>
          <div className="flex flex-wrap gap-1">
            {AVATARS.map((a) => (
              <button type="button" key={a} onClick={() => setF({ ...f, avatar: a })} className={`text-2xl rounded-lg p-1 ${f.avatar === a ? "bg-emerald-100 ring-2 ring-emerald-400" : ""}`}>
                {a}
              </button>
            ))}
          </div>
        </div>
        {me.role !== "admin" && (
          <>
        <hr className="border-slate-100" />
        <label className="block">
          <span className="label">5000번 말하기 시작일 (오늘 = Day {day})</span>
          <input className="input" type="date" value={f.speak_start_date} onChange={(e) => setF({ ...f, speak_start_date: e.target.value })} />
          <span className="text-xs text-slate-400">시작일 기준으로 오늘 추천 일차를 계산해요. 쉬었다면 시작일을 뒤로 옮기세요.</span>
        </label>
        <label className="block">
          <span className="label">문장당 반복 목표 (교재 권장: 5회)</span>
          <input className="input" type="number" min={1} max={50} value={f.speak_repeat_target} onChange={(e) => setF({ ...f, speak_repeat_target: Number(e.target.value) })} />
        </label>
        <label className="block">
          <span className="label">하루 독서 목표 (분)</span>
          <input className="input" type="number" min={0} max={600} value={f.daily_reading_minutes} onChange={(e) => setF({ ...f, daily_reading_minutes: Number(e.target.value) })} />
        </label>
          </>
        )}
        <button className="btn-primary" disabled={busy}>
          저장
        </button>
      </form>

      <form onSubmit={changePw} className="card p-5 space-y-3">
        <div className="text-sm text-slate-500">로그인 계정: {session?.user.email}</div>
        <label className="block">
          <span className="label">새 비밀번호</span>
          <input className="input" type="password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        </label>
        <button className="btn" disabled={pw.length < 6}>
          비밀번호 변경
        </button>
      </form>

      <button className="btn w-full text-rose-600" onClick={signOut}>
        로그아웃
      </button>
    </div>
  );
}
