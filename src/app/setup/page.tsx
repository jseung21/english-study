export default function SetupPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <div className="card space-y-3">
        <h1 className="text-xl font-bold">설정이 필요합니다</h1>
        <p className="text-stone-600">
          Supabase 연결 정보가 아직 없습니다. Vercel 프로젝트의 Settings → Environment Variables 에
          아래 두 값을 넣고 다시 배포(Redeploy)하세요.
        </p>
        <ul className="list-disc space-y-1 pl-5 font-mono text-sm">
          <li>NEXT_PUBLIC_SUPABASE_URL</li>
          <li>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</li>
        </ul>
        <p className="text-sm text-stone-500">자세한 방법은 저장소의 README.md 를 보세요.</p>
      </div>
    </main>
  );
}
