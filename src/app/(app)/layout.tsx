import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { NavLinks } from "@/components/NavLinks";
import { signOut } from "@/app/login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  return (
    <div className="min-h-screen pb-20 sm:pb-8">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="font-bold text-indigo-700">
            우리집 영어 공부
          </Link>
          <NavLinks variant="top" />
          <div className="flex items-center gap-2 text-sm">
            <Link href="/settings" className="text-stone-600 hover:underline">
              {user.displayName}
            </Link>
            <form action={signOut}>
              <button className="text-stone-400 hover:text-stone-700" type="submit">
                로그아웃
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
      <NavLinks variant="bottom" />
    </div>
  );
}
