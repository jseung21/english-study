"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const sb = supabase();
    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        setMsg({
          type: "err",
          text: /confirm/i.test(error.message)
            ? "이메일 인증이 아직 완료되지 않았습니다. 받은 메일의 링크를 눌러 주세요."
            : "로그인 실패: 이메일 또는 비밀번호를 확인해 주세요.",
        });
      }
    } else {
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
      });
      if (error) {
        setMsg({
          type: "err",
          text: /database error/i.test(error.message)
            ? "가입 가능 인원(3명)이 모두 찼습니다."
            : "가입 실패: " + error.message,
        });
      } else if (!data.session) {
        setMsg({ type: "ok", text: "가입 완료! 받은 인증 메일의 링크를 누른 뒤 로그인해 주세요." });
        setMode("signin");
      }
    }
    setBusy(false);
  }

  return (
    <div className="min-h-dvh flex items-center justify-center px-4 bg-gradient-to-br from-emerald-50 via-white to-sky-50">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">🗣️📚✍️</div>
          <h1 className="text-2xl font-bold text-slate-800">우리집 영어 공부</h1>
          <p className="text-sm text-slate-500 mt-1">소리내어 말하기 · 영어책 읽기 · 영어 일기</p>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div className="flex rounded-lg bg-slate-100 p-1 text-sm">
            {(["signin", "signup"] as const).map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setMode(m)}
                className={`flex-1 rounded-md py-1.5 ${mode === m ? "bg-white shadow font-semibold" : "text-slate-500"}`}
              >
                {m === "signin" ? "로그인" : "처음 가입"}
              </button>
            ))}
          </div>
          {mode === "signup" && (
            <label className="block">
              <span className="label">이름 (화면에 표시)</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} required placeholder="예: 아빠, 은율" />
            </label>
          )}
          <label className="block">
            <span className="label">이메일</span>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="block">
            <span className="label">비밀번호</span>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
            />
          </label>
          {msg && (
            <p className={`text-sm ${msg.type === "ok" ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</p>
          )}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? "처리 중…" : mode === "signin" ? "로그인" : "가입하기"}
          </button>
          {mode === "signup" && <p className="text-xs text-slate-400 text-center">가족 3명까지만 가입할 수 있어요.</p>}
        </form>
      </div>
    </div>
  );
}
