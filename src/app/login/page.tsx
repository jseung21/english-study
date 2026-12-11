import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-2xl font-bold text-indigo-700">우리집 영어 공부</h1>
        <p className="mb-6 mt-1 text-sm text-stone-500">
          5000번 소리내어 말하기 · 영어책 읽기 · 영어 일기
        </p>
        <LoginForm />
        <p className="mt-6 text-xs text-stone-400">
          계정은 관리자가 Supabase 에서 만들어 드립니다.
        </p>
      </div>
    </main>
  );
}
